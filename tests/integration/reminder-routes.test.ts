import { execFile } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { promisify } from 'node:util'

import { PrismaClient } from '@prisma/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { AccountService } from '../../src/application/account-service.js'
import { PetService } from '../../src/application/pet-service.js'
import { ReminderService } from '../../src/application/reminder-service.js'
import { SessionService } from '../../src/application/session-service.js'
import { PrismaAccountRepository } from '../../src/infra/persistence/account-repository.js'
import { PrismaPetRepository } from '../../src/infra/persistence/pet-repository.js'
import { PrismaReminderRepository } from '../../src/infra/persistence/reminder-repository.js'
import { PrismaSessionRepository } from '../../src/infra/persistence/session-repository.js'
import { ArgonPasswordHasher } from '../../src/infra/security/argon-password-hasher.js'
import { LocalReminderWorker } from '../../src/infra/scheduling/local-reminder-worker.js'
import { LocalPhotoStorage } from '../../src/infra/storage/local-photo-storage.js'
import { createHttpApp } from '../../src/interfaces/http/app.js'

const execFileAsync = promisify(execFile)
const temporaryDirectories: string[] = []

const createTestApp = async () => {
  const directory = await mkdtemp(resolve(tmpdir(), 'meupet-reminders-'))
  temporaryDirectories.push(directory)
  const databaseUrl = `file:${resolve(directory, 'test.db')}`
  const prismaCli = resolve(process.cwd(), 'node_modules/prisma/build/index.js')
  await execFileAsync(process.execPath, [prismaCli, 'migrate', 'deploy', '--schema', 'prisma/schema.prisma'], { cwd: process.cwd(), env: { ...process.env, DATABASE_URL: databaseUrl } })
  const prisma = new PrismaClient({ datasources: { db: { url: databaseUrl } } })
  const accounts = new AccountService(new PrismaAccountRepository(prisma), new ArgonPasswordHasher(), new SessionService(new PrismaSessionRepository(prisma)))
  const pets = new PetService(new PrismaPetRepository(prisma), new LocalPhotoStorage(resolve(directory, 'media')))
  const reminders = new ReminderService(new PrismaReminderRepository(prisma))
  return { app: await createHttpApp({ accountService: accounts, petService: pets, reminderService: reminders }), prisma, reminders: new PrismaReminderRepository(prisma) }
}

const register = async (app: Awaited<ReturnType<typeof createHttpApp>>, email: string): Promise<string> => (await app.inject({ method: 'POST', url: '/api/v1/auth/register', payload: { email, name: email, password: 'correct-password' } })).json<{ accessToken: string }>().accessToken

afterEach(async () => { await Promise.all(temporaryDirectories.splice(0).map(async (directory) => rm(directory, { force: true, recursive: true }))) })

describe('reminder routes and worker', () => {
  it('processes a due occurrence once, advances recurrence, and hides history from another account', async () => {
    const { app, prisma, reminders } = await createTestApp()
    try {
      const tokenA = await register(app, 'reminder-a@example.com')
      const tokenB = await register(app, 'reminder-b@example.com')
      const headers = { authorization: `Bearer ${tokenA}` }
      const pet = await app.inject({ method: 'POST', url: '/api/v1/pets', headers, payload: { name: 'Luna', species: 'DOG' } })
      const petId = pet.json<{ id: string }>().id
      const created = await app.inject({ method: 'POST', url: '/api/v1/reminders', headers, payload: { petId, sourceType: 'CUSTOM', subject: 'Antipulgas', triggerAt: '2030-01-01T09:00:00.000Z', recurrence: 'DAILY' } })
      const reminderId = created.json<{ id: string }>().id
      await prisma.reminder.update({ where: { id: reminderId }, data: { triggerAt: new Date('2026-08-06T09:00:00.000Z') } })
      const worker = new LocalReminderWorker(reminders, () => new Date('2026-08-08T12:00:00.000Z'))
      await worker.restoreAndProcess()
      await worker.restoreAndProcess()
      const reminder = await prisma.reminder.findUniqueOrThrow({ where: { id: reminderId } })
      const history = await app.inject({ method: 'GET', url: `/api/v1/reminders/${reminderId}/history`, headers })
      const foreignHistory = await app.inject({ method: 'GET', url: `/api/v1/reminders/${reminderId}/history`, headers: { authorization: `Bearer ${tokenB}` } })

      expect(created.statusCode).toBe(201)
      expect(reminder.triggerAt).toEqual(new Date('2026-08-09T09:00:00.000Z'))
      expect(history.json()).toHaveLength(1)
      expect(foreignHistory.statusCode).toBe(404)
    } finally { await app.close(); await prisma.$disconnect() }
  })

  it('filters active reminders by source and persists denied, exact, inexact, and failed states', async () => {
    const { app, prisma, reminders } = await createTestApp()
    try {
      const token = await register(app, 'reminder-states@example.com')
      const headers = { authorization: `Bearer ${token}` }
      const petId = (await app.inject({ method: 'POST', url: '/api/v1/pets', headers, payload: { name: 'Nina', species: 'CAT' } })).json<{ id: string }>().id
      const custom = await app.inject({ method: 'POST', url: '/api/v1/reminders', headers, payload: { petId, sourceType: 'CUSTOM', subject: 'Rotina', triggerAt: '2030-01-01T09:00:00.000Z', recurrence: 'ONCE' } })
      const customId = custom.json<{ id: string }>().id
      await app.inject({ method: 'PATCH', url: '/api/v1/account', headers, payload: { notificationsEnabled: false } })
      const denied = await app.inject({ method: 'POST', url: `/api/v1/reminders/${customId}/deactivate`, headers })
      const inactive = await app.inject({ method: 'GET', url: '/api/v1/reminders?active=false&sourceType=CUSTOM', headers })
      await app.inject({ method: 'PATCH', url: '/api/v1/account', headers, payload: { notificationsEnabled: true } })
      const exact = await app.inject({ method: 'POST', url: `/api/v1/reminders/${customId}/activate`, headers })

      await prisma.reminder.update({ where: { id: customId }, data: { triggerAt: new Date('2026-08-06T09:00:00.000Z') } })
      await new LocalReminderWorker(reminders, () => new Date('2026-08-08T12:00:00.000Z')).restoreAndProcess()
      const inexact = await app.inject({ method: 'GET', url: `/api/v1/reminders/${customId}`, headers })

      const failing = await app.inject({ method: 'POST', url: '/api/v1/reminders', headers, payload: { petId, sourceType: 'CUSTOM', subject: 'Falha simulada', triggerAt: '2030-01-02T09:00:00.000Z', recurrence: 'ONCE' } })
      const failingId = failing.json<{ id: string }>().id
      await prisma.reminder.update({ where: { id: failingId }, data: { triggerAt: new Date('2026-08-06T09:00:00.000Z') } })
      vi.spyOn(prisma, '$transaction').mockRejectedValueOnce(new Error('simulated write failure'))
      await new LocalReminderWorker(reminders, () => new Date('2026-08-08T12:00:00.000Z')).restoreAndProcess()
      const failed = await app.inject({ method: 'GET', url: `/api/v1/reminders/${failingId}`, headers })

      expect(denied.json()).toMatchObject({ active: false, state: 'NOTIFICATION_DENIED', scheduleGuidance: expect.stringContaining('desativadas') })
      expect(inactive.json()).toHaveLength(1)
      expect(exact.json()).toMatchObject({ active: true, state: 'EXACT', scheduleGuidance: expect.stringContaining('horário informado') })
      expect(inexact.json()).toMatchObject({ state: 'INEXACT', scheduleGuidance: expect.stringContaining('precisão reduzida') })
      expect(failed.json()).toMatchObject({ state: 'FAILED', scheduleGuidance: expect.stringContaining('Não foi possível') })
    } finally { await app.close(); await prisma.$disconnect() }
  })

  it('prepares owned sources and rejects past triggers and resources from another account', async () => {
    const { app, prisma } = await createTestApp()
    try {
      const tokenA = await register(app, 'reminder-contract-a@example.com')
      const tokenB = await register(app, 'reminder-contract-b@example.com')
      const headersA = { authorization: `Bearer ${tokenA}` }
      const headersB = { authorization: `Bearer ${tokenB}` }
      const petA = (await app.inject({ method: 'POST', url: '/api/v1/pets', headers: headersA, payload: { name: 'Luna', species: 'DOG' } })).json<{ id: string }>()
      const petB = (await app.inject({ method: 'POST', url: '/api/v1/pets', headers: headersB, payload: { name: 'Nina', species: 'CAT' } })).json<{ id: string }>()
      const vaccine = (await app.inject({ method: 'POST', url: `/api/v1/pets/${petA.id}/health/vaccines`, headers: headersA, payload: { name: 'V10', appliedAt: '2026-08-01T09:00:00.000Z', nextAppliedAt: '2030-01-01T09:00:00.000Z' } })).json<{ id: string }>()

      const prepared = await app.inject({ method: 'POST', url: '/api/v1/reminders/prepare', headers: headersA, payload: { sourceType: 'VACCINE', sourceId: vaccine.id } })
      const foreignSource = await app.inject({ method: 'POST', url: '/api/v1/reminders', headers: headersB, payload: { petId: petB.id, sourceType: 'VACCINE', sourceId: vaccine.id, subject: 'V10', triggerAt: '2030-01-01T09:00:00.000Z', recurrence: 'ONCE' } })
      const foreignPet = await app.inject({ method: 'POST', url: '/api/v1/reminders', headers: headersB, payload: { petId: petA.id, sourceType: 'CUSTOM', subject: 'Estrangeiro', triggerAt: '2030-01-01T09:00:00.000Z', recurrence: 'ONCE' } })
      const pastTrigger = await app.inject({ method: 'POST', url: '/api/v1/reminders', headers: headersB, payload: { petId: petB.id, sourceType: 'CUSTOM', subject: 'Passado', triggerAt: '2020-01-01T09:00:00.000Z', recurrence: 'ONCE' } })

      expect(prepared.statusCode).toBe(200)
      expect(prepared.json()).toMatchObject({ petId: petA.id, sourceId: vaccine.id, sourceType: 'VACCINE', subject: 'Vacina: V10', triggerAt: '2030-01-01T09:00:00.000Z', recurrence: 'ONCE' })
      expect(foreignSource.statusCode).toBe(404)
      expect(foreignPet.statusCode).toBe(404)
      expect(pastTrigger.statusCode).toBe(422)
    } finally { await app.close(); await prisma.$disconnect() }
  })
})
