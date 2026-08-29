import { execFile } from 'node:child_process'
import { mkdtemp, mkdir, rm, writeFile, access } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { promisify } from 'node:util'

import { PrismaClient } from '@prisma/client'
import { afterEach, describe, expect, it } from 'vitest'

import type { DirectChangeTransaction } from '../../src/application/direct-change-transaction.js'
import { PetService } from '../../src/application/pet-service.js'
import type { ChangeLogRepository } from '../../src/application/sync-ports.js'
import { PrismaPetRepository } from '../../src/infra/persistence/pet-repository.js'
import { PrismaChangeLogRepository } from '../../src/infra/persistence/sync-repository.js'
import { LocalPhotoStorage } from '../../src/infra/storage/local-photo-storage.js'
import { createHttpApp } from '../../src/interfaces/http/app.js'

const execFileAsync = promisify(execFile)
const directories: string[] = []

const setup = async () => {
  const directory = await mkdtemp(resolve(tmpdir(), 'meupet-direct-changes-'))
  directories.push(directory)
  const databaseUrl = `file:${resolve(directory, 'test.db')}`
  await execFileAsync(process.execPath, [resolve(process.cwd(), 'node_modules/prisma/build/index.js'), 'migrate', 'deploy', '--schema', 'prisma/schema.prisma'], { cwd: process.cwd(), env: { ...process.env, DATABASE_URL: databaseUrl } })
  const prisma = new PrismaClient({ datasources: { db: { url: databaseUrl } } })
  return { directory, prisma }
}

const register = async (app: Awaited<ReturnType<typeof createHttpApp>>, email: string): Promise<string> => (await app.inject({ method: 'POST', url: '/api/v1/auth/register', payload: { email, name: 'Tutor', password: 'correct-password' } })).json<{ accessToken: string }>().accessToken
const count = async (prisma: PrismaClient, accountId: string): Promise<number> => prisma.changeLog.count({ where: { accountId } })
const accountIdFor = async (prisma: PrismaClient, email: string): Promise<string> => (await prisma.account.findUniqueOrThrow({ where: { email }, select: { id: true } })).id

afterEach(async () => { await Promise.all(directories.splice(0).map(async (directory) => rm(directory, { recursive: true, force: true }))) })

describe('direct aggregate ChangeLog atomicity', () => {
  it('writes exactly one canonical entry for direct CRUD, completion, and confirmed sync', async () => {
    const { prisma } = await setup()
    const app = await createHttpApp({ prisma })
    try {
      const email = 'direct-log@example.com'
      const token = await register(app, email)
      const headers = { authorization: `Bearer ${token}` }
      const accountId = await accountIdFor(prisma, email)
      const pet = (await app.inject({ method: 'POST', url: '/api/v1/pets', headers, payload: { name: 'Luna', species: 'DOG' } })).json<{ id: string }>()
      expect(await count(prisma, accountId)).toBe(1)
      await app.inject({ method: 'PATCH', url: `/api/v1/pets/${pet.id}`, headers, payload: { name: 'Lua' } })
      expect(await count(prisma, accountId)).toBe(2)
      const reminder = (await app.inject({ method: 'POST', url: '/api/v1/reminders', headers, payload: { petId: pet.id, sourceType: 'CUSTOM', subject: 'Banho', triggerAt: '2030-01-01T10:00:00.000Z', recurrence: 'ONCE' } })).json<{ id: string }>()
      await app.inject({ method: 'PATCH', url: `/api/v1/reminders/${reminder.id}`, headers, payload: { subject: 'Banho semanal' } })
      await app.inject({ method: 'DELETE', url: `/api/v1/reminders/${reminder.id}`, headers })
      const activity = (await app.inject({ method: 'POST', url: '/api/v1/routine-activities', headers, payload: { petId: pet.id, title: 'Passeio' } })).json<{ id: string; version: number }>()
      await app.inject({ method: 'PATCH', url: `/api/v1/routine-activities/${activity.id}`, headers, payload: { baseVersion: activity.version, title: 'Passeio longo' } })
      const current = await prisma.routineActivity.findUniqueOrThrow({ where: { id: activity.id } })
      await app.inject({ method: 'PUT', url: `/api/v1/routine-activities/${activity.id}/completions/2030-01-02`, headers })
      await app.inject({ method: 'DELETE', url: `/api/v1/routine-activities/${activity.id}?baseVersion=${current.version}`, headers })
      const beforeSync = await count(prisma, accountId)
      await app.inject({ method: 'POST', url: '/api/v1/sync/mutations', headers, payload: { mutations: [{ installationId: 'phone', sequence: 1, operationId: 'sync-one-entry', command: { type: 'CREATE_PET', name: 'Nina', species: 'CAT' } }] } })
      expect(await count(prisma, accountId)).toBe(beforeSync + 1)
      const changes = await prisma.changeLog.findMany({ where: { accountId }, orderBy: { sequence: 'asc' } })
      expect(changes.map(({ sequence }) => sequence)).toEqual(changes.map((_, index) => index + 1))
      expect(changes.filter((entry) => entry.resourceId === pet.id && entry.operation === 'DELETE')).toHaveLength(0)
      expect(changes.filter((entry) => entry.resourceId === reminder.id && entry.operation === 'DELETE')).toHaveLength(1)
      expect(changes.filter((entry) => entry.resourceId === activity.id && entry.operation === 'DELETE')).toHaveLength(1)
    } finally { await app.close(); await prisma.$disconnect() }
  })

  it('rolls back resource changes when append fails and keeps a pet photo until commit', async () => {
    const { directory, prisma } = await setup()
    const storage = new LocalPhotoStorage(resolve(directory, 'media'))
    const failing: DirectChangeTransaction<PetService> = {
      execute: async (work) => prisma.$transaction(async (transaction) => work(new PetService(new PrismaPetRepository(transaction), storage), { append: async () => { throw new Error('append failed') } } as ChangeLogRepository, () => undefined)),
    }
    const app = await createHttpApp({ prisma, petWrites: failing })
    try {
      const email = 'rollback@example.com'
      const token = await register(app, email)
      const headers = { authorization: `Bearer ${token}` }
      const failedCreate = await app.inject({ method: 'POST', url: '/api/v1/pets', headers, payload: { name: 'Luna', species: 'DOG' } })
      expect(failedCreate.statusCode).toBe(500)
      expect(await prisma.pet.count()).toBe(0)
      const accountId = await accountIdFor(prisma, email)
      const pet = await prisma.pet.create({ data: { accountId, slot: 1, name: 'Luna', species: 'DOG' } })
      await writeFile(resolve(directory, 'media-photo.jpg'), 'photo')
      await prisma.petPhoto.create({ data: { petId: pet.id, path: '../media-photo.jpg', mimeType: 'image/jpeg', altText: 'Luna' } })
      const failedDelete = await app.inject({ method: 'DELETE', url: `/api/v1/pets/${pet.id}`, headers, payload: { confirmation: 'DELETE' } })
      expect(failedDelete.statusCode).toBe(500)
      expect(await prisma.pet.findUniqueOrThrow({ where: { id: pet.id } })).toMatchObject({ deletedAt: null })
      await expect(access(resolve(directory, 'media-photo.jpg'))).resolves.toBeUndefined()
    } finally { await app.close(); await prisma.$disconnect() }
  })

  it('removes a pet photo only after the tombstone and ChangeLog commit', async () => {
    const { directory, prisma } = await setup()
    const mediaDirectory = resolve(directory, 'media')
    const app = await createHttpApp({ prisma, mediaDirectory })
    try {
      const email = 'after-commit@example.com'
      const token = await register(app, email)
      const headers = { authorization: `Bearer ${token}` }
      const accountId = await accountIdFor(prisma, email)
      const pet = (await app.inject({ method: 'POST', url: '/api/v1/pets', headers, payload: { name: 'Luna', species: 'DOG' } })).json<{ id: string }>()
      const photoPath = 'photos/luna.jpg'
      await mkdir(resolve(mediaDirectory, 'photos'), { recursive: true })
      await writeFile(resolve(mediaDirectory, photoPath), 'photo')
      await prisma.petPhoto.create({ data: { petId: pet.id, path: photoPath, mimeType: 'image/jpeg', altText: 'Luna' } })

      const deleted = await app.inject({ method: 'DELETE', url: `/api/v1/pets/${pet.id}`, headers, payload: { confirmation: 'DELETE' } })

      expect(deleted.statusCode).toBe(204)
      expect(await prisma.pet.findUniqueOrThrow({ where: { id: pet.id } })).toMatchObject({ deletedAt: expect.any(Date) })
      expect(await prisma.changeLog.findMany({ where: { accountId, resourceId: pet.id, operation: 'DELETE' } })).toHaveLength(1)
      await expect(access(resolve(mediaDirectory, photoPath))).rejects.toMatchObject({ code: 'ENOENT' })
    } finally { await app.close(); await prisma.$disconnect() }
  })

  it('allocates unique contiguous sequences under parallel first writers and isolates accounts', async () => {
    const { prisma } = await setup()
    try {
      const accounts = await Promise.all(['a', 'b'].map(async (suffix) => prisma.account.create({ data: { email: `${suffix}@sequence.test`, name: suffix, passwordHash: 'hash' } })))
      const changes = new PrismaChangeLogRepository(prisma)
      await Promise.all(Array.from({ length: 12 }, async (_, index) => changes.append({ accountId: accounts[0]!.id, resourceType: 'PET', resourceId: `same-${index}`, operation: 'UPSERT', version: 1, payload: '{}' })))
      await Promise.all(Array.from({ length: 4 }, async (_, index) => changes.append({ accountId: accounts[1]!.id, resourceType: 'PET', resourceId: `other-${index}`, operation: 'UPSERT', version: 1, payload: '{}' })))
      const first = await prisma.changeLog.findMany({ where: { accountId: accounts[0]!.id }, orderBy: { sequence: 'asc' } })
      const second = await prisma.changeLog.findMany({ where: { accountId: accounts[1]!.id }, orderBy: { sequence: 'asc' } })
      expect(first.map(({ sequence }) => sequence)).toEqual(Array.from({ length: 12 }, (_, index) => index + 1))
      expect(second.map(({ sequence }) => sequence)).toEqual([1, 2, 3, 4])
    } finally { await prisma.$disconnect() }
  })
})
