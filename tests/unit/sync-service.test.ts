import { describe, expect, it, vi } from 'vitest'
import { ApplicationError } from '../../src/application/errors.js'
import { decodeCursor, encodeCursor } from '../../src/application/sync-cursor.js'
import { SyncService } from '../../src/application/sync-service.js'
import type { ChangeEntry } from '../../src/application/sync-ports.js'

const change = (sequence: number): ChangeEntry => ({ accountId: 'account-a', sequence, resourceType: 'pet', resourceId: `pet-${sequence}`, operation: 'UPSERT', version: 1, payload: JSON.stringify({ name: 'Luna' }), createdAt: new Date() })

describe('sync cursor', () => {
  it('round-trips an account-scoped opaque cursor', () => {
    const cursor = encodeCursor({ accountId: 'account-a', sequence: 12 })
    expect(decodeCursor(cursor, 'account-a')).toBe(12)
    expect(() => decodeCursor(cursor, 'account-b')).toThrowError(ApplicationError)
  })
})

describe('SyncService', () => {
  it('pushes a batch in sequence order', async () => {
    const order: number[] = []
    const service = new SyncService({ execute: vi.fn(async (input) => { order.push(input.sequence); return { operationId: input.operationId, outcome: 'APPLIED' as const } }) }, { append: vi.fn(), list: vi.fn(), oldestSequence: vi.fn() })
    const results = await service.push('account-a', [1, 2].map((sequence) => ({ installationId: 'phone', sequence, operationId: `op-${sequence}`, command: { type: 'NOOP' } })))
    expect(order).toEqual([1, 2])
    expect(results).toHaveLength(2)
  })

  it('requests a full rebuild for a cursor older than retained changes without a partial page', async () => {
    const changes = { append: vi.fn(), list: vi.fn(), oldestSequence: vi.fn(async () => 10) }
    const service = new SyncService({ execute: vi.fn() }, changes)
    const cursor = encodeCursor({ accountId: 'account-a', sequence: 1 })
    await expect(service.pull({ accountId: 'account-a', cursor })).resolves.toEqual({ changes: [], nextCursor: null, rebuildRequired: true })
    expect(changes.list).not.toHaveBeenCalled()
  })

  it('returns the same page when a cursor is repeated', async () => {
    const changes = { append: vi.fn(), oldestSequence: vi.fn(async () => 1), list: vi.fn(async () => ({ changes: [change(2)], hasMore: true })) }
    const service = new SyncService({ execute: vi.fn() }, changes)
    const cursor = encodeCursor({ accountId: 'account-a', sequence: 1 })
    const firstPage = await service.pull({ accountId: 'account-a', cursor, limit: 1 })
    const repeatedPage = await service.pull({ accountId: 'account-a', cursor, limit: 1 })
    expect(repeatedPage).toEqual(firstPage)
    expect(changes.list).toHaveBeenCalledTimes(2)
  })

  it('maps payloads and returns the next opaque cursor', async () => {
    const changes = { append: vi.fn(), oldestSequence: vi.fn(async () => 1), list: vi.fn(async () => ({ changes: [change(1)], hasMore: false })) }
    const service = new SyncService({ execute: vi.fn() }, changes)
    const page = await service.pull({ accountId: 'account-a', limit: 10 })
    expect(page.changes[0]?.payload).toEqual({ name: 'Luna' })
    expect(page.nextCursor).not.toBeNull()
  })
})
