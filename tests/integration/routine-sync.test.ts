import { execFile } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { promisify } from 'node:util'

import { PrismaClient } from '@prisma/client'
import { afterEach, describe, expect, it } from 'vitest'

import { createHttpApp } from '../../src/interfaces/http/app.js'

const execFileAsync = promisify(execFile)
const temporaryDirectories: string[] = []

const createTestApp = async () => {
  const directory = await mkdtemp(resolve(tmpdir(), 'meupet-routine-sync-'))
  temporaryDirectories.push(directory)
  const databaseUrl = `file:${resolve(directory, 'test.db')}`
  const prismaCli = resolve(process.cwd(), 'node_modules/prisma/build/index.js')
  await execFileAsync(process.execPath, [prismaCli, 'migrate', 'deploy', '--schema', 'prisma/schema.prisma'], { cwd: process.cwd(), env: { ...process.env, DATABASE_URL: databaseUrl } })
  const prisma = new PrismaClient({ datasources: { db: { url: databaseUrl } } })
  return { app: await createHttpApp({ prisma }), prisma }
}

afterEach(async () => {
  await Promise.all(temporaryDirectories.splice(0).map(async (directory) => rm(directory, { force: true, recursive: true })))
})

describe('routine creation through canonical sync', () => {
  it('applies a valid command for the authenticated account and persists the resource', async () => {
    const { app, prisma } = await createTestApp()
    try {
      const account = (await app.inject({ method: 'POST', url: '/api/v1/auth/register', payload: { email: 'routine-sync@example.com', name: 'Tutor', password: 'correct-password' } })).json<{ accessToken: string }>()
      const headers = { authorization: `Bearer ${account.accessToken}` }
      const pet = (await app.inject({ method: 'POST', url: '/api/v1/pets', headers, payload: { name: 'Luna', species: 'DOG' } })).json<{ id: string }>()

      const response = await app.inject({
        method: 'POST', url: '/api/v1/sync/mutations', headers,
        payload: { mutations: [{ installationId: 'phone', sequence: 1, operationId: 'routine-create-1', command: { type: 'CREATE_ROUTINE_ACTIVITY', petId: pet.id, title: 'Passeio' } }] },
      })
      expect(response.statusCode, response.body).toBe(200)
      const result = response.json<{ results: Array<{ outcome: string; resource: { id: string } }> }>().results[0]

      expect(result?.outcome).toBe('APPLIED')
      expect(await prisma.routineActivity.findUnique({ where: { id: result?.resource.id } })).toMatchObject({ petId: pet.id, title: 'Passeio' })
    } finally {
      await app.close()
      await prisma.$disconnect()
    }
  })

  it('returns a domain result for a valid command that references another account or missing pet', async () => {
    const { app, prisma } = await createTestApp()
    try {
      const account = (await app.inject({ method: 'POST', url: '/api/v1/auth/register', payload: { email: 'routine-domain@example.com', name: 'Tutor', password: 'correct-password' } })).json<{ accessToken: string }>()
      const response = await app.inject({
        method: 'POST', url: '/api/v1/sync/mutations', headers: { authorization: `Bearer ${account.accessToken}` },
        payload: { mutations: [{ installationId: 'phone', sequence: 1, operationId: 'routine-create-missing', command: { type: 'CREATE_ROUTINE_ACTIVITY', petId: '00000000-0000-4000-8000-000000000000', title: 'Passeio' } }] },
      })

      expect(response.statusCode).toBe(200)
      expect(response.json()).toMatchObject({ results: [{ outcome: 'REJECTED', error: { code: 'NOT_FOUND_ERROR' } }] })
    } finally {
      await app.close()
      await prisma.$disconnect()
    }
  })

  it('preserves idempotency, contiguous sequences, change feed and account isolation', async () => {
    const { app, prisma } = await createTestApp()
    try {
      const firstAccount = (await app.inject({ method: 'POST', url: '/api/v1/auth/register', payload: { email: 'sync-hardening-a@example.com', name: 'Tutor A', password: 'correct-password' } })).json<{ accessToken: string }>()
      const firstHeaders = { authorization: `Bearer ${firstAccount.accessToken}` }
      const firstPet = (await app.inject({ method: 'POST', url: '/api/v1/pets', headers: firstHeaders, payload: { name: 'Luna', species: 'DOG' } })).json<{ id: string }>()
      const createMutation = (operationId: string, sequence: number, petId: string) => ({ installationId: 'phone', sequence, operationId, command: { type: 'CREATE_ROUTINE_ACTIVITY', petId, title: 'Passeio' } })

      const applied = await app.inject({ method: 'POST', url: '/api/v1/sync/mutations', headers: firstHeaders, payload: { mutations: [createMutation('hardening-1', 1, firstPet.id)] } })
      expect(applied.statusCode).toBe(200)
      const appliedResource = applied.json<{ results: Array<{ resource: { id: string } }> }>().results[0]?.resource

      const duplicate = await app.inject({ method: 'POST', url: '/api/v1/sync/mutations', headers: firstHeaders, payload: { mutations: [createMutation('hardening-1', 1, firstPet.id)] } })
      expect(duplicate.json()).toMatchObject({ results: [{ operationId: 'hardening-1', outcome: 'DUPLICATE' }] })

      const sequenceGap = await app.inject({ method: 'POST', url: '/api/v1/sync/mutations', headers: firstHeaders, payload: { mutations: [createMutation('hardening-gap', 3, firstPet.id)] } })
      expect(sequenceGap.json()).toMatchObject({ results: [{ outcome: 'REJECTED', error: { code: 'MUTATION_INVALID' } }] })

      const secondApplied = await app.inject({ method: 'POST', url: '/api/v1/sync/mutations', headers: firstHeaders, payload: { mutations: [createMutation('hardening-2', 2, firstPet.id)] } })
      expect(secondApplied.json()).toMatchObject({ results: [{ outcome: 'APPLIED' }] })

      const changes = await app.inject({ method: 'GET', url: '/api/v1/sync/changes', headers: firstHeaders })
      expect(changes.statusCode).toBe(200)
      expect(changes.json()).toMatchObject({ changes: [
        { resourceType: 'PET', resourceId: firstPet.id, operation: 'UPSERT', payloadVersion: 1 },
        { resourceType: 'ROUTINE_ACTIVITY', operation: 'UPSERT', payloadVersion: 1 },
        { resourceType: 'ROUTINE_ACTIVITY', operation: 'UPSERT', payloadVersion: 1 },
      ], rebuildRequired: false })
      expect(await prisma.syncOperation.count()).toBe(3)
      expect(await prisma.routineActivity.count()).toBe(2)

      const secondAccount = (await app.inject({ method: 'POST', url: '/api/v1/auth/register', payload: { email: 'sync-hardening-b@example.com', name: 'Tutor B', password: 'correct-password' } })).json<{ accessToken: string }>()
      const secondHeaders = { authorization: `Bearer ${secondAccount.accessToken}` }
      const foreignMutation = await app.inject({ method: 'POST', url: '/api/v1/sync/mutations', headers: secondHeaders, payload: { mutations: [createMutation('foreign-pet', 1, firstPet.id)] } })
      expect(foreignMutation.json()).toMatchObject({ results: [{ outcome: 'REJECTED', error: { code: 'NOT_FOUND_ERROR' } }] })
      const isolatedChanges = await app.inject({ method: 'GET', url: '/api/v1/sync/changes', headers: secondHeaders })
      expect(isolatedChanges.json()).toMatchObject({ changes: [], nextCursor: expect.any(String), rebuildRequired: false })
    } finally {
      await app.close()
      await prisma.$disconnect()
    }
  })

  it('preserves all four client UUIDs through Prisma, push, pull, retries and completion conflicts', async () => {
    const { app, prisma } = await createTestApp()
    try {
      const ids = { pet: '10000000-0000-4000-8000-000000000001', reminder: '20000000-0000-4000-8000-000000000001', activity: '30000000-0000-4000-8000-000000000001', completion: '40000000-0000-4000-8000-000000000001' }
      const session = (await app.inject({ method: 'POST', url: '/api/v1/auth/register', payload: { email: 'canonical-ids@example.com', name: 'Tutor', password: 'correct-password' } })).json<{ accessToken: string }>()
      const headers = { authorization: `Bearer ${session.accessToken}` }
      const push = async (sequence: number, operationId: string, command: Record<string, unknown>) => app.inject({ method: 'POST', url: '/api/v1/sync/mutations', headers, payload: { mutations: [{ installationId: 'canonical-phone', sequence, operationId, command }] } })

      const pet = await push(1, 'canonical-pet', { type: 'CREATE_PET', resourceId: ids.pet, name: 'Luna', species: 'DOG' })
      const reminder = await push(2, 'canonical-reminder', { type: 'CREATE_REMINDER', resourceId: ids.reminder, petId: ids.pet, sourceType: 'CUSTOM', subject: 'Ração', triggerAt: '2026-12-17T08:00:00.000Z', recurrence: 'DAILY' })
      const activity = await push(3, 'canonical-activity', { type: 'CREATE_ROUTINE_ACTIVITY', resourceId: ids.activity, petId: ids.pet, title: 'Passear' })
      const completion = await push(4, 'canonical-completion', { type: 'COMPLETE_ROUTINE_ACTIVITY', resourceId: ids.activity, completionId: ids.completion, date: '2026-08-17' })
      expect([pet, reminder, activity, completion].map((response) => response.json<{ results: Array<{ resource: { id: string } }> }>().results[0]?.resource.id)).toEqual([ids.pet, ids.reminder, ids.activity, ids.completion])
      expect(await Promise.all([prisma.pet.findUnique({ where: { id: ids.pet } }), prisma.reminder.findUnique({ where: { id: ids.reminder } }), prisma.routineActivity.findUnique({ where: { id: ids.activity } }), prisma.routineCompletion.findUnique({ where: { id: ids.completion } })])).toEqual(expect.arrayContaining([expect.objectContaining({ id: ids.pet }), expect.objectContaining({ id: ids.reminder }), expect.objectContaining({ id: ids.activity }), expect.objectContaining({ id: ids.completion })]))

      expect((await push(4, 'canonical-completion', { type: 'COMPLETE_ROUTINE_ACTIVITY', resourceId: ids.activity, completionId: ids.completion, date: '2026-08-17' })).json()).toMatchObject({ results: [{ outcome: 'DUPLICATE', resource: { id: ids.completion } }] })
      expect((await push(5, 'canonical-completion', { type: 'COMPLETE_ROUTINE_ACTIVITY', resourceId: ids.activity, completionId: ids.completion, date: '2026-08-17' })).json()).toMatchObject({ results: [{ outcome: 'CONFLICT' }] })
      expect((await push(5, 'canonical-completion-conflict', { type: 'COMPLETE_ROUTINE_ACTIVITY', resourceId: ids.activity, completionId: '40000000-0000-4000-8000-000000000002', date: '2026-08-17' })).json()).toMatchObject({ results: [{ outcome: 'CONFLICT', error: { code: 'RESOURCE_ID_CONFLICT' } }] })
      const pull = await app.inject({ method: 'GET', url: '/api/v1/sync/changes', headers })
      expect(pull.json<{ changes: Array<{ resourceId: string }> }>().changes.map((change) => change.resourceId)).toEqual(expect.arrayContaining(Object.values(ids)))
      const other = (await app.inject({ method: 'POST', url: '/api/v1/auth/register', payload: { email: 'canonical-ids-other@example.com', name: 'Outro', password: 'correct-password' } })).json<{ accessToken: string }>()
      const collision = await app.inject({ method: 'POST', url: '/api/v1/sync/mutations', headers: { authorization: `Bearer ${other.accessToken}` }, payload: { mutations: [{ installationId: 'other-phone', sequence: 1, operationId: 'foreign-id', command: { type: 'CREATE_PET', resourceId: ids.pet, name: 'Outro', species: 'DOG' } }] } })
      expect(collision.json()).toEqual({ results: [{ operationId: 'foreign-id', outcome: 'CONFLICT', error: { code: 'RESOURCE_ID_CONFLICT', message: 'O identificador do recurso não pode ser usado.' } }] })
    } finally {
      await app.close()
      await prisma.$disconnect()
    }
  })
})
