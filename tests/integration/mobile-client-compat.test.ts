import { execFile } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { promisify } from 'node:util'

import { PrismaClient } from '@prisma/client'
import { afterEach, describe, expect, it } from 'vitest'

import { AccountService } from '../../src/application/account-service.js'
import { PetService } from '../../src/application/pet-service.js'
import { ReminderService } from '../../src/application/reminder-service.js'
import { SessionService } from '../../src/application/session-service.js'
import { PrismaAccountRepository } from '../../src/infra/persistence/account-repository.js'
import { PrismaPetRepository } from '../../src/infra/persistence/pet-repository.js'
import { PrismaReminderRepository } from '../../src/infra/persistence/reminder-repository.js'
import { PrismaSessionRepository } from '../../src/infra/persistence/session-repository.js'
import { ArgonPasswordHasher } from '../../src/infra/security/argon-password-hasher.js'
import { LocalPhotoStorage } from '../../src/infra/storage/local-photo-storage.js'
import { createHttpApp } from '../../src/interfaces/http/app.js'

const execFileAsync = promisify(execFile)
const temporaryDirectories: string[] = []
const jsonHeaders = { 'content-type': 'application/json' } as const

const createTestApp = async () => {
  const directory = await mkdtemp(resolve(tmpdir(), 'meupet-mobile-compat-'))
  temporaryDirectories.push(directory)
  const databaseUrl = `file:${resolve(directory, 'test.db')}`
  const prismaCli = resolve(process.cwd(), 'node_modules/prisma/build/index.js')
  await execFileAsync(process.execPath, [prismaCli, 'migrate', 'deploy', '--schema', 'prisma/schema.prisma'], { cwd: process.cwd(), env: { ...process.env, DATABASE_URL: databaseUrl } })
  const prisma = new PrismaClient({ datasources: { db: { url: databaseUrl } } })
  const accounts = new AccountService(new PrismaAccountRepository(prisma), new ArgonPasswordHasher(), new SessionService(new PrismaSessionRepository(prisma)))
  const pets = new PetService(new PrismaPetRepository(prisma), new LocalPhotoStorage(resolve(directory, 'media')))
  const reminders = new ReminderService(new PrismaReminderRepository(prisma))
  return { app: await createHttpApp({ accountService: accounts, petService: pets, reminderService: reminders, prisma }), prisma }
}

const register = async (app: Awaited<ReturnType<typeof createHttpApp>>, email: string): Promise<string> => (
  await app.inject({ method: 'POST', url: '/api/v1/auth/register', payload: { email, name: email, password: 'correct-password' } })
).json<{ accessToken: string }>().accessToken

afterEach(async () => {
  await Promise.all(temporaryDirectories.splice(0).map(async (directory) => rm(directory, { force: true, recursive: true })))
})

describe('mobile HTTP client compatibility', () => {
  it('accepts JSON content type without a body on body-less POST and DELETE operations', async () => {
    const { app, prisma } = await createTestApp()
    try {
      const demo = (await app.inject({ method: 'POST', url: '/api/v1/auth/demo' })).json<{ token: string }>()
      const token = await register(app, 'mobile-compat@example.com')
      const headers = { authorization: `Bearer ${token}`, ...jsonHeaders }
      const pet = (await app.inject({ method: 'POST', url: '/api/v1/pets', headers, payload: { name: 'Luna', species: 'DOG' } })).json<{ id: string }>()
      const contact = (await app.inject({ method: 'POST', url: '/api/v1/contacts', headers, payload: { name: 'Clinica', category: 'CLINIC', phone: '11999999999' } })).json<{ id: string }>()
      const vaccine = (await app.inject({ method: 'POST', url: `/api/v1/pets/${pet.id}/health/vaccines`, headers, payload: { name: 'V10', appliedAt: '2026-08-01T10:00:00.000Z' } })).json<{ id: string }>()
      const reminder = (await app.inject({ method: 'POST', url: '/api/v1/reminders', headers, payload: { petId: pet.id, sourceType: 'CUSTOM', subject: 'Banho', triggerAt: '2030-01-01T09:00:00.000Z', recurrence: 'ONCE' } })).json<{ id: string }>()

      expect((await app.inject({ method: 'PATCH', url: `/api/v1/contacts/${contact.id}`, headers, payload: { name: 'Clinica atualizada' } })).statusCode).toBe(200)
      expect((await app.inject({ method: 'PATCH', url: `/api/v1/pets/${pet.id}/health/vaccines/${vaccine.id}`, headers, payload: { name: 'V10 reforço' } })).statusCode).toBe(200)
      expect((await app.inject({ method: 'POST', url: '/api/v1/demo/reset', headers: { authorization: `Bearer ${demo.token}`, ...jsonHeaders } })).statusCode).toBe(200)
      expect((await app.inject({ method: 'POST', url: `/api/v1/reminders/${reminder.id}/activate`, headers })).statusCode).toBe(200)
      expect((await app.inject({ method: 'POST', url: `/api/v1/reminders/${reminder.id}/deactivate`, headers })).statusCode).toBe(200)
      expect((await app.inject({ method: 'DELETE', url: `/api/v1/reminders/${reminder.id}`, headers })).statusCode).toBe(204)
      expect((await app.inject({ method: 'DELETE', url: `/api/v1/contacts/${contact.id}`, headers })).statusCode).toBe(204)
      expect((await app.inject({ method: 'DELETE', url: `/api/v1/pets/${pet.id}/health/vaccines/${vaccine.id}`, headers })).statusCode).toBe(204)
    } finally {
      await app.close()
      await prisma.$disconnect()
    }
  })
})
