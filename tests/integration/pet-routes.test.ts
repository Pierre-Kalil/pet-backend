import { execFile } from 'node:child_process'
import { access, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { promisify } from 'node:util'

import { PrismaClient } from '@prisma/client'
import { afterEach, describe, expect, it } from 'vitest'

import { AccountService } from '../../src/application/account-service.js'
import { PetService } from '../../src/application/pet-service.js'
import { SessionService } from '../../src/application/session-service.js'
import { PrismaAccountRepository } from '../../src/infra/persistence/account-repository.js'
import { PrismaPetRepository } from '../../src/infra/persistence/pet-repository.js'
import { PrismaSessionRepository } from '../../src/infra/persistence/session-repository.js'
import { ArgonPasswordHasher } from '../../src/infra/security/argon-password-hasher.js'
import { LocalPhotoStorage } from '../../src/infra/storage/local-photo-storage.js'
import { createHttpApp } from '../../src/interfaces/http/app.js'

const execFileAsync = promisify(execFile)
const temporaryDirectories: string[] = []

const createTestApp = async () => {
  const directory = await mkdtemp(resolve(tmpdir(), 'meupet-pets-'))
  temporaryDirectories.push(directory)
  const databaseUrl = `file:${resolve(directory, 'test.db')}`
  const prismaCli = resolve(process.cwd(), 'node_modules/prisma/build/index.js')
  await execFileAsync(process.execPath, [prismaCli, 'migrate', 'deploy', '--schema', 'prisma/schema.prisma'], { cwd: process.cwd(), env: { ...process.env, DATABASE_URL: databaseUrl } })
  const prisma = new PrismaClient({ datasources: { db: { url: databaseUrl } } })
  const accounts = new AccountService(new PrismaAccountRepository(prisma), new ArgonPasswordHasher(), new SessionService(new PrismaSessionRepository(prisma)))
  const pets = new PetService(new PrismaPetRepository(prisma), new LocalPhotoStorage(resolve(directory, 'media')))
  return { app: await createHttpApp({ accountService: accounts, petService: pets }), directory, prisma }
}

const register = async (app: Awaited<ReturnType<typeof createHttpApp>>, email: string) => {
  const response = await app.inject({ method: 'POST', url: '/api/v1/auth/register', payload: { email, name: email, password: 'correct-password' } })
  return (response.json() as { accessToken: string }).accessToken
}

const createPet = async (app: Awaited<ReturnType<typeof createHttpApp>>, token: string, name: string) => {
  const response = await app.inject({ method: 'POST', url: '/api/v1/pets', headers: { authorization: `Bearer ${token}` }, payload: { name, species: 'DOG' } })
  return { response, id: (response.json() as { id: string }).id }
}

const createPhotoPayload = ({ altText, content = Buffer.from([0xff, 0xd8, 0xff, 0xd9]), mimeType = 'image/jpeg' }: { altText?: string; content?: Buffer; mimeType?: string }) => {
  const boundary = 'meupet-photo-boundary'
  const fields = altText === undefined ? [] : [Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="altText"\r\n\r\n${altText}\r\n`)]
  const file = Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="photo.jpg"\r\nContent-Type: ${mimeType}\r\n\r\n`)
  return { boundary, payload: Buffer.concat([...fields, file, content, Buffer.from(`\r\n--${boundary}--\r\n`)]) }
}

const uploadPhoto = async (app: Awaited<ReturnType<typeof createTestApp>>, token: string, petId: string, input: Parameters<typeof createPhotoPayload>[0], method: 'POST' | 'PUT' = 'POST') => {
  const { boundary, payload } = createPhotoPayload(input)
  return app.inject({ method, url: `/api/v1/pets/${petId}/photo`, headers: { authorization: `Bearer ${token}`, 'content-type': `multipart/form-data; boundary=${boundary}` }, payload })
}

afterEach(async () => { await Promise.all(temporaryDirectories.splice(0).map(async (directory) => rm(directory, { force: true, recursive: true }))) })

describe('pet HTTP routes', () => {
  it('enforces the two-pet limit and hides another account pet', async () => {
    const { app, prisma } = await createTestApp()
    try {
      const tokenA = await register(app, 'a@example.com')
      const tokenB = await register(app, 'b@example.com')
      const first = await createPet(app, tokenA, 'Luna')
      await createPet(app, tokenA, 'Nina')
      const limit = await createPet(app, tokenA, 'Thor')
      const foreignRead = await app.inject({ method: 'GET', url: `/api/v1/pets/${first.id}`, headers: { authorization: `Bearer ${tokenB}` } })

      expect(limit.response.statusCode).toBe(409)
      expect(limit.response.json()).toMatchObject({ code: 'PET_LIMIT_REACHED', message: 'O limite de pets ativos da conta foi atingido.', data: { maxPets: 2, activePetCount: 2 } })
      expect(foreignRead.statusCode).toBe(404)
      expect(await prisma.pet.count()).toBe(2)
    } finally { await app.close(); await prisma.$disconnect() }
  })

  it('orders health records, rejects foreign contact links, and cascades pet records and photos', async () => {
    const { app, directory, prisma } = await createTestApp()
    try {
      const tokenA = await register(app, 'a@example.com')
      const tokenB = await register(app, 'b@example.com')
      const petA = await createPet(app, tokenA, 'Luna')
      const petB = await createPet(app, tokenB, 'Thor')
      const headers = { authorization: `Bearer ${tokenA}` }
      await app.inject({ method: 'POST', url: `/api/v1/pets/${petA.id}/health/vaccines`, headers, payload: { name: 'Antiga', appliedAt: '2026-01-01T10:00:00.000Z' } })
      await app.inject({ method: 'POST', url: `/api/v1/pets/${petA.id}/health/vaccines`, headers, payload: { name: 'Recente', appliedAt: '2026-02-01T10:00:00.000Z' } })
      const vaccines = await app.inject({ method: 'GET', url: `/api/v1/pets/${petA.id}/health/vaccines`, headers })
      const foreignContact = await app.inject({ method: 'POST', url: '/api/v1/contacts', headers, payload: { name: 'Clinica', category: 'CLINIC', phone: '11999999999', petIds: [petB.id] } })
      const photoPath = resolve(directory, 'media', 'a', 'luna.jpg')
      await mkdir(resolve(directory, 'media', 'a'), { recursive: true })
      await writeFile(photoPath, 'photo')
      await prisma.petPhoto.create({ data: { petId: petA.id, path: 'a/luna.jpg', mimeType: 'image/jpeg', altText: 'Luna no jardim' } })
      const deleted = await app.inject({ method: 'DELETE', url: `/api/v1/pets/${petA.id}`, headers, payload: { confirmation: 'DELETE' } })

      expect((vaccines.json() as Array<{ name: string }>).map(({ name }) => name)).toEqual(['Recente', 'Antiga'])
      expect(foreignContact.statusCode).toBe(404)
      expect(deleted.statusCode).toBe(204)
      expect(await prisma.vaccineRecord.count()).toBe(2)
      expect(await prisma.petPhoto.count()).toBe(1)
      expect(await prisma.pet.count({ where: { id: petA.id, deletedAt: { not: null } } })).toBe(1)
      await expect(access(photoPath)).rejects.toThrow()
    } finally { await app.close(); await prisma.$disconnect() }
  })

  it('validates and isolates photo uploads while returning only safe metadata', async () => {
    const { app, prisma } = await createTestApp()
    try {
      const tokenA = await register(app, 'a@example.com')
      const tokenB = await register(app, 'b@example.com')
      const petA = await createPet(app, tokenA, 'Luna')
       const uploaded = await uploadPhoto(app, tokenA, petA.id, { altText: 'Luna no jardim' })
       const replaced = await uploadPhoto(app, tokenA, petA.id, { altText: 'Luna dormindo', mimeType: 'image/webp', content: Buffer.from('RIFF\u0004\u0000\u0000\u0000WEBP') }, 'PUT')
       const foreignRead = await app.inject({ method: 'GET', url: `/api/v1/pets/${petA.id}/photo`, headers: { authorization: `Bearer ${tokenB}` } })
       const removed = await app.inject({ method: 'DELETE', url: `/api/v1/pets/${petA.id}/photo`, headers: { authorization: `Bearer ${tokenA}` } })
       const missingAlternativeText = await uploadPhoto(app, tokenA, petA.id, {})
       const corrupt = await uploadPhoto(app, tokenA, petA.id, { altText: 'Luna', content: Buffer.from('not-an-image') })
       const invalidMimeType = await uploadPhoto(app, tokenA, petA.id, { altText: 'Luna', mimeType: 'text/plain' })
       const tooLarge = await uploadPhoto(app, tokenA, petA.id, { altText: 'Luna', content: Buffer.alloc(5 * 1024 * 1024 + 1) })
       
      expect(missingAlternativeText.statusCode).toBe(422)
      expect(corrupt.statusCode).toBe(422)
      expect(invalidMimeType.statusCode).toBe(422)
       expect([413, 422]).toContain(tooLarge.statusCode)
       expect(foreignRead.statusCode).toBe(404)
      expect(uploaded.statusCode).toBe(201)
      expect(uploaded.json()).toEqual({ altText: 'Luna no jardim', mimeType: 'image/jpeg' })
      expect(replaced.statusCode).toBe(200)
      expect(replaced.json()).toEqual({ altText: 'Luna dormindo', mimeType: 'image/webp' })
      expect(removed.statusCode).toBe(204)
      expect(await prisma.petPhoto.count({ where: { petId: petA.id } })).toBe(0)
    } finally { await app.close(); await prisma.$disconnect() }
  })

  it('returns authenticated photo bytes with the stored MIME type', async () => {
    const { app, prisma } = await createTestApp()
    try {
      const token = await register(app, 'photo-contract@example.com')
      const pet = await createPet(app, token, 'Luna')
      const photos = [
        { mimeType: 'image/jpeg', content: Buffer.from([0xff, 0xd8, 0xff, 0xd9]) },
        { mimeType: 'image/png', content: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...Array(8).fill(0), 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82]) },
        { mimeType: 'image/webp', content: Buffer.from('RIFF\u0004\u0000\u0000\u0000WEBP') },
      ]

      for (const photo of photos) {
        await uploadPhoto(app, token, pet.id, { altText: 'Luna', ...photo })
        const response = await app.inject({ method: 'GET', url: `/api/v1/pets/${pet.id}/photo`, headers: { authorization: `Bearer ${token}` } })
        expect(response.statusCode).toBe(200)
        expect(response.headers['content-type']).toContain(photo.mimeType)
        expect(response.rawPayload).toEqual(photo.content)
      }
    } finally { await app.close(); await prisma.$disconnect() }
  })
})
