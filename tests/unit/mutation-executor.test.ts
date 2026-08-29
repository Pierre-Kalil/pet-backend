import { describe, expect, it, vi } from 'vitest'
import { ApplicationError } from '../../src/application/errors.js'
import { MutationExecutor } from '../../src/application/mutation-executor.js'
import type { ChangeEntry, InstallationSequence, SyncOperation } from '../../src/application/sync-ports.js'

const createPorts = () => {
  const operations: SyncOperation[] = []
  const sequences: InstallationSequence[] = []
  const changes: ChangeEntry[] = []
  return {
    operations: { find: vi.fn(async (accountId: string, operationId: string) => operations.find((item) => item.accountId === accountId && item.operationId === operationId) ?? null), save: vi.fn(async (item: SyncOperation) => { operations.push(item); return item }) },
    sequences: { find: vi.fn(async (accountId: string, installationId: string) => sequences.find((item) => item.accountId === accountId && item.installationId === installationId) ?? null), advance: vi.fn(async (input: { accountId: string; installationId: string; sequence: number }) => { const item = { ...input, lastSequence: input.sequence }; sequences.push(item); return item }) },
    changes: { append: vi.fn(async (input: Omit<ChangeEntry, 'sequence' | 'createdAt'>) => { const item = { ...input, sequence: changes.length + 1, createdAt: new Date() }; changes.push(item); return item }), list: vi.fn(), oldestSequence: vi.fn() },
  }
}

const input = (sequence = 1) => ({ accountId: 'account-a', installationId: 'phone', sequence, operationId: `op-${sequence}`, baseVersion: 1, command: { type: 'UPDATE_PET', resourceId: 'pet-a', name: 'Luna' } })

describe('MutationExecutor', () => {
  it('applies, advances sequence and records a safe change', async () => {
    const ports = createPorts()
    const executor = new MutationExecutor({ ...ports, handle: vi.fn(async () => ({ result: { operationId: 'ignored', outcome: 'APPLIED' as const, resource: { id: 'pet-a', email: 'private@example.com', name: 'Luna' } }, change: { accountId: 'account-a', resourceType: 'pet', resourceId: 'pet-a', operation: 'UPSERT' as const, version: 2, payload: JSON.stringify({ name: 'Luna', password: 'secret' }) } })) })
    const result = await executor.execute(input())
    expect(result).toMatchObject({ outcome: 'APPLIED', resource: { id: 'pet-a', name: 'Luna' } })
    expect(result.resource).not.toHaveProperty('email')
    expect(ports.sequences.advance).toHaveBeenCalledOnce()
    expect(ports.changes.append).toHaveBeenCalledWith(expect.objectContaining({ payload: JSON.stringify({ name: 'Luna' }) }))
  })

  it('returns duplicate without invoking the handler on retry', async () => {
    const ports = createPorts()
    const handle = vi.fn(async () => ({ result: { operationId: 'ignored', outcome: 'APPLIED' as const, resource: { id: 'pet-a' } } }))
    const executor = new MutationExecutor({ ...ports, handle })
    await executor.execute(input())
    const retry = await executor.execute(input())
    expect(retry.outcome).toBe('DUPLICATE')
    expect(handle).toHaveBeenCalledOnce()
  })

  it('rejects a sequence gap without invoking the handler', async () => {
    const ports = createPorts()
    const handle = vi.fn()
    const executor = new MutationExecutor({ ...ports, handle })
    const result = await executor.execute(input(2))
    expect(result).toMatchObject({ outcome: 'REJECTED', error: { code: 'MUTATION_INVALID' } })
    expect(handle).not.toHaveBeenCalled()
  })

  it('maps version conflicts and persists a retryable result', async () => {
    const ports = createPorts()
    const executor = new MutationExecutor({ ...ports, handle: vi.fn(async () => { throw new ApplicationError({ code: 'VERSION_CONFLICT', message: 'conflito' }) }) })
    const result = await executor.execute(input())
    expect(result).toMatchObject({ outcome: 'CONFLICT', error: { code: 'VERSION_CONFLICT' } })
    expect(ports.operations.save).toHaveBeenCalledOnce()
  })

  it('propagates unexpected handler errors without persisting a synthetic rejection', async () => {
    const ports = createPorts()
    const unexpected = new Error('database unavailable')
    const onUnexpectedError = vi.fn()
    const runInTransaction = vi.fn(async <T>(work: () => Promise<T>) => work())
    const executor = new MutationExecutor({
      ...ports,
      handle: vi.fn(async () => { throw unexpected }),
      runInTransaction,
      observability: { onUnexpectedError },
    })

    await expect(executor.execute(input())).rejects.toBe(unexpected)
    expect(runInTransaction).toHaveBeenCalledOnce()
    expect(ports.operations.save).not.toHaveBeenCalled()
    expect(ports.sequences.advance).not.toHaveBeenCalled()
    expect(ports.changes.append).not.toHaveBeenCalled()
    expect(onUnexpectedError).toHaveBeenCalledWith({ operationId: 'op-1', errorName: 'Error' })
  })

  it('preserves transaction rejection so the caller can roll back all writes', async () => {
    const ports = createPorts()
    const rollback = new Error('transaction rolled back')
    const runInTransaction = vi.fn(async <T>(_work: () => Promise<T>) => { throw rollback })
    const onUnexpectedError = vi.fn()
    const executor = new MutationExecutor({
      ...ports,
      handle: vi.fn(),
      runInTransaction,
      observability: { onUnexpectedError },
    })

    await expect(executor.execute(input())).rejects.toBe(rollback)
    expect(onUnexpectedError).toHaveBeenCalledWith({ operationId: 'op-1', errorName: 'Error' })
    expect(ports.operations.save).not.toHaveBeenCalled()
  })

  it('records domain outcomes separately from unexpected failures', async () => {
    const ports = createPorts()
    const onResult = vi.fn()
    const executor = new MutationExecutor({
      ...ports,
      handle: vi.fn(async () => { throw new ApplicationError({ code: 'VERSION_CONFLICT', message: 'conflito' }) }),
      observability: { onResult },
    })

    await executor.execute(input())
    expect(onResult).toHaveBeenCalledWith({ operationId: 'op-1', outcome: 'CONFLICT' })
  })

  it('rejects operation id reuse with divergent content', async () => {
    const ports = createPorts()
    const executor = new MutationExecutor({ ...ports, handle: vi.fn(async () => ({ result: { operationId: 'ignored', outcome: 'APPLIED' as const } })) })
    await executor.execute(input())
    const result = await executor.execute({ ...input(), command: { type: 'UPDATE_PET', resourceId: 'pet-a', name: 'Nina' } })
    expect(result).toMatchObject({ outcome: 'CONFLICT', error: { code: 'VERSION_CONFLICT' } })
  })
})
