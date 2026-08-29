import { execFile } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { promisify } from 'node:util'

import { PrismaClient } from '@prisma/client'
import { afterEach, describe, expect, it } from 'vitest'

import { SyncService } from '../../src/application/sync-service.js'
import { encodeCursor } from '../../src/application/sync-cursor.js'
import { syncChange } from '../../src/application/sync-change-serializer.js'
import { PrismaChangeLogRepository } from '../../src/infra/persistence/sync-repository.js'
import type { SyncResourceType } from '../../src/application/sync-ports.js'

const execFileAsync = promisify(execFile)
const temporaryDirectories: string[] = []

const createDatabase = async () => {
  const directory = await mkdtemp(resolve(tmpdir(), 'meupet-snapshot-rebuild-'))
  temporaryDirectories.push(directory)
  const databaseUrl = `file:${resolve(directory, 'test.db')}`
  const prismaCli = resolve(process.cwd(), 'node_modules/prisma/build/index.js')
  await execFileAsync(process.execPath, [prismaCli, 'migrate', 'deploy', '--schema', 'prisma/schema.prisma'], { cwd: process.cwd(), env: { ...process.env, DATABASE_URL: databaseUrl } })
  return new PrismaClient({ datasources: { db: { url: databaseUrl } } })
}

const resource = (type: SyncResourceType, id: string): Record<string, unknown> => {
  const timestamps = { id, version: 1, createdAt: new Date('2026-08-17T00:00:00.000Z'), updatedAt: new Date('2026-08-17T00:00:00.000Z'), deletedAt: null }
  switch (type) {
    case 'PET': return { ...timestamps, name: 'Luna', species: 'DOG', breed: null, birthDate: null }
    case 'REMINDER': return { ...timestamps, petId: 'pet-1', sourceType: 'CUSTOM', sourceId: null, subject: 'Ração', triggerAt: new Date('2026-08-17T08:00:00.000Z'), recurrence: 'DAILY', active: true, state: 'EXACT' }
    case 'ROUTINE_ACTIVITY': return { ...timestamps, petId: 'pet-1', title: 'Passear', active: true }
    case 'ROUTINE_COMPLETION': return { ...timestamps, activityId: 'activity-1', date: '2026-08-17', completedAt: new Date('2026-08-17T08:00:00.000Z') }
  }
}

afterEach(async () => {
  await Promise.all(temporaryDirectories.splice(0).map(async (directory) => rm(directory, { force: true, recursive: true })))
})

describe('snapshot rebuild', () => {
  it('pages all resource types by stable key, preserves real sequences, and is idempotent', async () => {
    const prisma = await createDatabase()
    try {
      const account = await prisma.account.create({ data: { email: 'snapshot-a@example.com', name: 'Snapshot A', passwordHash: 'hash' } })
      const repository = new PrismaChangeLogRepository(prisma)
      const service = new SyncService({ execute: async () => ({ operationId: 'unused', outcome: 'REJECTED' }) }, repository)
      await repository.append(syncChange(account.id, 'ROUTINE_COMPLETION', resource('ROUTINE_COMPLETION', 'completion-1')))
      await repository.append(syncChange(account.id, 'PET', resource('PET', 'pet-1')))
      await repository.append(syncChange(account.id, 'ROUTINE_ACTIVITY', resource('ROUTINE_ACTIVITY', 'activity-1')))
      await repository.append(syncChange(account.id, 'REMINDER', resource('REMINDER', 'reminder-1')))

      const first = await service.pull({ accountId: account.id, limit: 2 })
      const repeated = await service.pull({ accountId: account.id, cursor: first.nextCursor ?? undefined, limit: 2 })
      const second = await service.pull({ accountId: account.id, cursor: first.nextCursor ?? undefined, limit: 2 })

      expect(repeated).toEqual(second)
      expect(first.changes.map((change) => change.resourceType)).toEqual(['PET', 'REMINDER'])
      expect(second.changes.map((change) => change.resourceType)).toEqual(['ROUTINE_ACTIVITY', 'ROUTINE_COMPLETION'])
      expect(new Set([...first.changes, ...second.changes].map((change) => change.sequence)).size).toBe(4)
      expect(second.nextCursor).not.toBeNull()
    } finally {
      await prisma.$disconnect()
    }
  })

  it('converges writes and deletes after the anchor through incremental changes without resurrection', async () => {
    const prisma = await createDatabase()
    try {
      const account = await prisma.account.create({ data: { email: 'snapshot-b@example.com', name: 'Snapshot B', passwordHash: 'hash' } })
      const repository = new PrismaChangeLogRepository(prisma)
      const service = new SyncService({ execute: async () => ({ operationId: 'unused', outcome: 'REJECTED' }) }, repository)
      await repository.append(syncChange(account.id, 'PET', resource('PET', 'pet-1')))
      await repository.append(syncChange(account.id, 'REMINDER', resource('REMINDER', 'reminder-1')))

      const first = await service.pull({ accountId: account.id, limit: 1 })
      await repository.append(syncChange(account.id, 'PET', { id: 'pet-1', version: 2, deletedAt: new Date('2026-08-17T09:00:00.000Z') }, 'DELETE'))
      await repository.append(syncChange(account.id, 'ROUTINE_ACTIVITY', resource('ROUTINE_ACTIVITY', 'activity-after-anchor')))
      const finalSnapshot = await service.pull({ accountId: account.id, cursor: first.nextCursor ?? undefined, limit: 10 })
      const incremental = await service.pull({ accountId: account.id, cursor: finalSnapshot.nextCursor ?? undefined, limit: 10 })

      expect(first.changes.map((change) => change.resourceId)).toEqual(['pet-1'])
      expect(finalSnapshot.changes.map((change) => change.resourceId)).toEqual(['reminder-1'])
      expect(incremental.changes).toEqual(expect.arrayContaining([
        expect.objectContaining({ resourceId: 'pet-1', operation: 'DELETE', payload: expect.objectContaining({ tombstone: true }) }),
        expect.objectContaining({ resourceId: 'activity-after-anchor', operation: 'UPSERT' }),
      ]))
    } finally {
      await prisma.$disconnect()
    }
  })

  it('isolates accounts and turns an expired incremental cursor into a rebuild followed by a new snapshot', async () => {
    const prisma = await createDatabase()
    try {
      const [firstAccount, secondAccount] = await Promise.all([
        prisma.account.create({ data: { email: 'snapshot-c@example.com', name: 'Snapshot C', passwordHash: 'hash' } }),
        prisma.account.create({ data: { email: 'snapshot-d@example.com', name: 'Snapshot D', passwordHash: 'hash' } }),
      ])
      const repository = new PrismaChangeLogRepository(prisma)
      const service = new SyncService({ execute: async () => ({ operationId: 'unused', outcome: 'REJECTED' }) }, repository)
      await repository.append(syncChange(firstAccount.id, 'PET', resource('PET', 'first-pet')))
      await repository.append(syncChange(secondAccount.id, 'PET', resource('PET', 'second-pet')))

      const isolated = await service.pull({ accountId: firstAccount.id })
      expect(isolated.changes.map((change) => change.resourceId)).toEqual(['first-pet'])
      const incrementalCursor = isolated.nextCursor
      await prisma.changeLog.deleteMany({ where: { accountId: firstAccount.id } })
      await repository.append(syncChange(firstAccount.id, 'PET', resource('PET', 'fresh-pet')))
      await repository.append(syncChange(firstAccount.id, 'PET', { ...resource('PET', 'fresh-pet'), version: 2, updatedAt: new Date('2026-08-17T10:00:00.000Z') }))
      await prisma.changeLog.deleteMany({ where: { accountId: firstAccount.id, sequence: 2 } })

      await expect(service.pull({ accountId: firstAccount.id, cursor: incrementalCursor ?? undefined })).resolves.toEqual({ changes: [], nextCursor: null, rebuildRequired: true })
      const rebuilt = await service.pull({ accountId: firstAccount.id })
      expect(rebuilt.changes.map((change) => change.resourceId)).toEqual(['fresh-pet'])
      expect(rebuilt.nextCursor).not.toBeNull()
      await expect(service.pull({ accountId: secondAccount.id, cursor: encodeCursor({ accountId: firstAccount.id, sequence: 0 }) })).rejects.toMatchObject({ code: 'CURSOR_INVALID' })
    } finally {
      await prisma.$disconnect()
    }
  })
})
