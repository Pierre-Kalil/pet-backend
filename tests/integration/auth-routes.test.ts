import { execFile } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { promisify } from 'node:util'

import { PrismaClient } from '@prisma/client'
import { afterEach, describe, expect, it } from 'vitest'

import { AccountService } from '../../src/application/account-service.js'
import { hashToken, SessionService } from '../../src/application/session-service.js'
import { PrismaAccountRepository } from '../../src/infra/persistence/account-repository.js'
import { PrismaSessionRepository } from '../../src/infra/persistence/session-repository.js'
import { ArgonPasswordHasher } from '../../src/infra/security/argon-password-hasher.js'
import { createHttpApp } from '../../src/interfaces/http/app.js'

const execFileAsync = promisify(execFile)
const temporaryDirectories: string[] = []

const createTestApp = async () => {
  const directory = await mkdtemp(resolve(tmpdir(), 'meupet-auth-'))
  temporaryDirectories.push(directory)
  const databaseUrl = `file:${resolve(directory, 'test.db')}`
  const prismaCli = resolve(process.cwd(), 'node_modules/prisma/build/index.js')
  await execFileAsync(process.execPath, [prismaCli, 'migrate', 'deploy', '--schema', 'prisma/schema.prisma'], {
    cwd: process.cwd(),
    env: { ...process.env, DATABASE_URL: databaseUrl },
  })
  const prisma = new PrismaClient({ datasources: { db: { url: databaseUrl } } })
  const service = new AccountService(new PrismaAccountRepository(prisma), new ArgonPasswordHasher(), new SessionService(new PrismaSessionRepository(prisma)))
  const app = await createHttpApp({ accountService: service })
  return { app, prisma }
}

afterEach(async () => {
  await Promise.all(temporaryDirectories.splice(0).map(async (directory) => rm(directory, { force: true, recursive: true })))
})

describe('authentication HTTP routes', () => {
  it('returns a standalone demo token without requiring refresh', async () => {
    const { app, prisma } = await createTestApp()
    try {
      const demo = await app.inject({ method: 'POST', url: '/api/v1/auth/demo' })
      const payload = demo.json() as { account: { id: string; isDemo: boolean }; token: string; tokenExpiresAt: string; accessToken?: string; refreshToken?: string }
      const authenticated = await app.inject({ method: 'GET', url: '/api/v1/auth/me', headers: { authorization: `Bearer ${payload.token}` } })
      const refreshAttempt = await app.inject({ method: 'POST', url: '/api/v1/auth/refresh', payload: { refreshToken: payload.token } })

      expect(demo.statusCode).toBe(201)
      expect(payload).toMatchObject({ account: { id: expect.any(String), isDemo: true }, token: expect.any(String), tokenExpiresAt: expect.any(String) })
      expect(payload.accessToken).toBeUndefined()
      expect(payload.refreshToken).toBeUndefined()
      expect(authenticated.statusCode).toBe(200)
      expect(refreshAttempt.statusCode).toBe(401)
      expect(await prisma.session.count({ where: { accountId: payload.account.id } })).toBe(1)
    } finally {
      await app.close()
      await prisma.$disconnect()
    }
  })

  it('registers, rotates the refresh token, and revokes the session', async () => {
    const { app, prisma } = await createTestApp()
    try {
      const registration = await app.inject({ method: 'POST', url: '/api/v1/auth/register', payload: { email: 'a@example.com', name: 'Conta A', password: 'correct-password' } })
      const accountA = registration.json() as { account: { id: string }; accessToken: string; refreshToken: string }
      const registrationB = await app.inject({ method: 'POST', url: '/api/v1/auth/register', payload: { email: 'b@example.com', name: 'Conta B', password: 'correct-password' } })
      const accountB = registrationB.json() as { account: { id: string }; accessToken: string }

      expect(registration.statusCode).toBe(201)
      expect(accountA.accessToken).not.toBe('')
      const session = await prisma.session.findFirstOrThrow({ where: { accountId: accountA.account.id } })
      expect(session.accessTokenHash).not.toBe(accountA.accessToken)
      expect(session.refreshTokenHash).not.toBe(accountA.refreshToken)

      const refreshed = await app.inject({ method: 'POST', url: '/api/v1/auth/refresh', payload: { refreshToken: accountA.refreshToken } })
      const renewed = refreshed.json<{ accessToken: string; refreshToken: string }>()

      const update = await app.inject({
        method: 'PATCH',
        url: '/api/v1/account',
        headers: { authorization: `Bearer ${renewed.accessToken}` },
        payload: { name: 'Conta A atualizada', telemetryConsent: true },
      })
      const accountBResponse = await app.inject({ method: 'GET', url: '/api/v1/account', headers: { authorization: `Bearer ${accountB.accessToken}` } })

      expect(update.statusCode).toBe(200)
      expect(update.json()).toMatchObject({ id: accountA.account.id, name: 'Conta A atualizada' })
      expect(accountBResponse.json()).toMatchObject({ id: accountB.account.id, name: 'Conta B', telemetryConsent: false })

      const consent = await app.inject({ method: 'PATCH', url: '/api/v1/account/consent', headers: { authorization: `Bearer ${renewed.accessToken}` }, payload: { telemetryConsent: true } })
      expect(consent.statusCode).toBe(200)

      const logout = await app.inject({ method: 'POST', url: '/api/v1/auth/logout', headers: { authorization: `Bearer ${renewed.accessToken}` } })
      const revoked = await app.inject({ method: 'GET', url: '/api/v1/auth/me', headers: { authorization: `Bearer ${renewed.accessToken}` } })
      const reused = await app.inject({ method: 'POST', url: '/api/v1/auth/refresh', payload: { refreshToken: accountA.refreshToken } })
      expect(refreshed.statusCode).toBe(200)
      expect(reused.statusCode).toBe(401)
      expect(logout.statusCode).toBe(200)
      expect(revoked.statusCode).toBe(401)
      expect(revoked.json()).toEqual({ code: 'AUTHENTICATION_ERROR', message: 'Sessão inválida ou expirada.' })
    } finally {
      await app.close()
      await prisma.$disconnect()
    }
  })

  it('rejects absent and malformed Bearer tokens with the standard error envelope', async () => {
    const { app, prisma } = await createTestApp()
    try {
      const absentToken = await app.inject({ method: 'GET', url: '/api/v1/account' })
      const malformedToken = await app.inject({ method: 'GET', url: '/api/v1/account', headers: { authorization: 'Token token' } })
      const account = await prisma.account.create({ data: { email: 'expired@example.com', name: 'Expirada', passwordHash: 'hash' } })
      await prisma.session.create({ data: { accountId: account.id, accessTokenHash: hashToken('expired-token'), accessTokenExpiresAt: new Date('2026-01-01T00:00:00.000Z'), refreshTokenHash: hashToken('expired-refresh-token'), refreshTokenExpiresAt: new Date('2026-01-01T00:00:00.000Z') } })
      const expiredToken = await app.inject({ method: 'GET', url: '/api/v1/account', headers: { authorization: 'Bearer expired-token' } })

      expect(absentToken.statusCode).toBe(401)
      expect(absentToken.json()).toEqual({ code: 'AUTHENTICATION_ERROR', message: 'Sessão inválida ou expirada.' })
      expect(malformedToken.statusCode).toBe(401)
      expect(malformedToken.json()).toEqual({ code: 'AUTHENTICATION_ERROR', message: 'Sessão inválida ou expirada.' })
      expect(expiredToken.statusCode).toBe(401)
    } finally {
      await app.close()
      await prisma.$disconnect()
    }
  })

  it('allows only one concurrent refresh rotation', async () => {
    const { app, prisma } = await createTestApp()
    try {
      const registration = await app.inject({ method: 'POST', url: '/api/v1/auth/register', payload: { email: 'concurrent@example.com', name: 'Conta concorrente', password: 'correct-password' } })
      const { refreshToken } = registration.json<{ refreshToken: string }>()

      const responses = await Promise.all([
        app.inject({ method: 'POST', url: '/api/v1/auth/refresh', payload: { refreshToken } }),
        app.inject({ method: 'POST', url: '/api/v1/auth/refresh', payload: { refreshToken } }),
      ])

      expect(responses.map(({ statusCode }) => statusCode).sort()).toEqual([200, 401])
    } finally {
      await app.close()
      await prisma.$disconnect()
    }
  })
})
