import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { promisify } from 'node:util'

import { PrismaClient } from '@prisma/client'
import { afterEach, describe, expect, it } from 'vitest'

import { createHttpApp } from '../../src/interfaces/http/app.js'

const execFileAsync = promisify(execFile)
const temporaryDirectories: string[] = []

const createTestApp = async () => {
  const directory = await mkdtemp(resolve(tmpdir(), 'meupet-task-5-'))
  temporaryDirectories.push(directory)
  const databaseUrl = `file:${resolve(directory, 'test.db')}`
  const prismaCli = resolve(process.cwd(), 'node_modules/prisma/build/index.js')
  await execFileAsync(process.execPath, [prismaCli, 'migrate', 'deploy', '--schema', 'prisma/schema.prisma'], { cwd: process.cwd(), env: { ...process.env, DATABASE_URL: databaseUrl } })
  const prisma = new PrismaClient({ datasources: { db: { url: databaseUrl } } })
  return { app: await createHttpApp({ mediaDirectory: resolve(directory, 'media'), prisma }), directory, prisma }
}

const register = async (app: Awaited<ReturnType<typeof createHttpApp>>, email: string): Promise<{ accountId: string; token: string }> => {
  const response = await app.inject({ method: 'POST', url: '/api/v1/auth/register', payload: { email, name: 'Tutor sintético', password: 'correct-password' } })
  const body = response.json<{ account: { id: string }; accessToken: string }>()
  return { accountId: body.account.id, token: body.accessToken }
}

afterEach(async () => {
  await Promise.all(temporaryDirectories.splice(0).map(async (directory) => rm(directory, { force: true, recursive: true })))
})

describe('demo data, consented telemetry, and account deletion', () => {
  it('resets only the authenticated demo account and creates the minimum synthetic scenario', async () => {
    const { app, prisma } = await createTestApp()
    try {
      const demo = (await app.inject({ method: 'POST', url: '/api/v1/auth/demo' })).json<{ account: { id: string }; token: string }>()
      const standard = await register(app, 'standard@example.com')
      await app.inject({ method: 'POST', url: '/api/v1/pets', headers: { authorization: `Bearer ${standard.token}` }, payload: { name: 'Pet comum', species: 'DOG' } })
      const reset = await app.inject({ method: 'POST', url: '/api/v1/demo/reset', headers: { authorization: `Bearer ${demo.token}` } })

      expect(reset.statusCode).toBe(200)
      expect(reset.json()).toMatchObject({ account: { id: demo.account.id, isDemo: true }, scenarioRevision: '1' })
      await expect(prisma.pet.count({ where: { accountId: demo.account.id } })).resolves.toBe(2)
      await expect(prisma.vaccineRecord.count({ where: { pet: { accountId: demo.account.id } } })).resolves.toBe(1)
      await expect(prisma.medicationRecord.count({ where: { pet: { accountId: demo.account.id } } })).resolves.toBe(1)
      await expect(prisma.weightRecord.count({ where: { pet: { accountId: demo.account.id } } })).resolves.toBe(1)
      await expect(prisma.reminder.count({ where: { accountId: demo.account.id } })).resolves.toBe(3)
      await expect(prisma.notificationHistory.count({ where: { reminder: { accountId: demo.account.id } } })).resolves.toBeGreaterThan(0)
      await expect(prisma.supportContact.count({ where: { accountId: demo.account.id } })).resolves.toBe(1)
      await expect(prisma.pet.count({ where: { accountId: standard.accountId } })).resolves.toBe(1)
      expect((await app.inject({ method: 'POST', url: '/api/v1/demo/reset', headers: { authorization: `Bearer ${standard.token}` } })).statusCode).toBe(403)
    } finally {
      await app.close()
      await prisma.$disconnect()
    }
  })

  it('persists only allowed telemetry after consent and deletes all account data and media', async () => {
    const { app, directory, prisma } = await createTestApp()
    try {
      const session = await register(app, 'telemetry@example.com')
      const headers = { authorization: `Bearer ${session.token}` }
      await app.inject({ method: 'POST', url: '/api/v1/account/onboarding/viewed', headers })
      await expect(prisma.telemetryEvent.count({ where: { accountId: session.accountId } })).resolves.toBe(0)

      await app.inject({ method: 'PATCH', url: '/api/v1/account/consent', headers, payload: { telemetryConsent: true } })
      await app.inject({ method: 'POST', url: '/api/v1/account/onboarding/viewed', headers })
      const pet = (await app.inject({ method: 'POST', url: '/api/v1/pets', headers, payload: { name: 'Luna', species: 'DOG' } })).json<{ id: string }>()
      await app.inject({ method: 'POST', url: '/api/v1/reminders', headers, payload: { petId: pet.id, sourceType: 'CUSTOM', subject: 'Conteúdo que não entra na telemetria', triggerAt: '2030-01-01T09:00:00.000Z', recurrence: 'ONCE' } })

      const events = await prisma.telemetryEvent.findMany({ where: { accountId: session.accountId } })
      expect(events.map(({ type }) => type).sort()).toEqual(['CONSENT_CHANGED', 'FIRST_PET_CREATED', 'FIRST_REMINDER_CREATED', 'ONBOARDING_VIEWED'])
      expect(events.every((event) => Object.keys(event).every((key) => ['id', 'accountId', 'type', 'operation', 'createdAt'].includes(key)))).toBe(true)
      expect((await app.inject({ method: 'GET', url: '/api/v1/telemetry/summary', headers })).json()).toMatchObject({ completedSteps: 3, totalSteps: 3, completionRate: 1 })

      await app.inject({ method: 'PATCH', url: '/api/v1/account/consent', headers, payload: { telemetryConsent: false } })
      await app.inject({ method: 'POST', url: '/api/v1/account/onboarding/viewed', headers })
      await expect(prisma.telemetryEvent.count({ where: { accountId: session.accountId } })).resolves.toBe(5)
      expect((await app.inject({ method: 'GET', url: '/api/v1/telemetry/summary', headers })).statusCode).toBe(403)

      await mkdir(resolve(directory, 'media', session.accountId), { recursive: true })
      await writeFile(resolve(directory, 'media', session.accountId, 'orphan.jpg'), 'synthetic')
      const rejected = await app.inject({ method: 'DELETE', url: '/api/v1/account', headers, payload: { confirmation: 'REMOVE' } })
      const deleted = await app.inject({ method: 'DELETE', url: '/api/v1/account', headers, payload: { confirmation: 'DELETE' } })

      expect(rejected.statusCode).toBe(422)
       expect(deleted.statusCode).toBe(200)
       expect(deleted.json()).toEqual({ message: 'Conta e dados associados excluídos.' })
      await expect(prisma.account.count({ where: { id: session.accountId } })).resolves.toBe(0)
      await expect(prisma.session.count({ where: { accountId: session.accountId } })).resolves.toBe(0)
      await expect(prisma.telemetryEvent.count({ where: { accountId: session.accountId } })).resolves.toBe(0)
      await expect(stat(resolve(directory, 'media', session.accountId))).rejects.toThrow()
      expect((await app.inject({ method: 'GET', url: '/api/v1/auth/me', headers })).statusCode).toBe(401)
    } finally {
      await app.close()
      await prisma.$disconnect()
    }
  })

  it('rejects telemetry without consent or fields outside the allowlist before persistence', async () => {
    const { app, prisma } = await createTestApp()
    try {
      const session = await register(app, 'event-validation@example.com')
      const headers = { authorization: `Bearer ${session.token}` }
      const event = { type: 'ONBOARDING_VIEWED', operation: 'ACCOUNT_ONBOARDING' }

      expect((await app.inject({ method: 'POST', url: '/api/v1/telemetry/events', headers, payload: event })).statusCode).toBe(403)
      await expect(prisma.telemetryEvent.count({ where: { accountId: session.accountId } })).resolves.toBe(0)

      await app.inject({ method: 'PATCH', url: '/api/v1/account/consent', headers, payload: { telemetryConsent: true } })
      expect((await app.inject({ method: 'POST', url: '/api/v1/telemetry/events', headers, payload: { ...event, message: 'free text is forbidden' } })).statusCode).toBe(422)
      await expect(prisma.telemetryEvent.count({ where: { accountId: session.accountId } })).resolves.toBe(1)

      expect((await app.inject({ method: 'POST', url: '/api/v1/telemetry/events', headers, payload: event })).statusCode).toBe(204)
      await expect(prisma.telemetryEvent.count({ where: { accountId: session.accountId } })).resolves.toBe(2)
    } finally {
      await app.close()
      await prisma.$disconnect()
    }
  })
})
