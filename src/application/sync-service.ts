import { ApplicationError } from './errors.js'
import { decodeCursorData, encodeCursor } from './sync-cursor.js'
import type { ChangeEntry, ChangeLogRepository, SnapshotPosition, SyncChange, SyncChangePage, SyncMutationInput, SyncMutationResult } from './sync-ports.js'
import type { MutationExecutorPort } from './mutation-executor.js'

const parsePayload = (payload: string): Record<string, unknown> => {
  try {
    const parsed = JSON.parse(payload) as unknown
    if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed as Record<string, unknown>
  } catch { /* persisted malformed payload is rejected below */ }
  throw new ApplicationError({ code: 'MUTATION_INVALID', message: 'A alteração sincronizada é inválida.' })
}

export class SyncService {
  private readonly occurredAt = new Map<string, string>()
  public constructor(private readonly executor: MutationExecutorPort, private readonly changes: ChangeLogRepository) {}

  public async push(accountId: string, mutations: Omit<SyncMutationInput, 'accountId'>[]): Promise<SyncMutationResult[]> {
    return mutations.reduce<Promise<SyncMutationResult[]>>(async (resultsPromise, mutation) => {
      const results = await resultsPromise
      return [...results, await this.executor.execute({ ...mutation, accountId })]
    }, Promise.resolve([]))
  }

  public async pull(input: { accountId: string; cursor?: string; limit?: number }): Promise<SyncChangePage> {
    const limit = input.limit ?? 50
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new ApplicationError({ code: 'MUTATION_INVALID', message: 'O limite da página deve estar entre 1 e 100.' })
    if (input.cursor === undefined && this.changes.snapshot !== undefined) {
      const anchor = this.changes.latestSequence === undefined ? 0 : await this.changes.latestSequence(input.accountId)
      return this.snapshot(input.accountId, limit, undefined, anchor)
    }
    const cursor = input.cursor === undefined ? { mode: 'incremental' as const, sequence: 0 } : decodeCursorData(input.cursor, input.accountId)
    if (cursor.mode === 'snapshot' && this.changes.snapshot !== undefined) return this.snapshot(input.accountId, limit, cursor.after as SnapshotPosition | undefined, cursor.anchor ?? cursor.sequence)
    const afterSequence = cursor.sequence
    const oldest = await this.changes.oldestSequence(input.accountId)
    if (oldest !== null && afterSequence < oldest - 1) return { changes: [], nextCursor: null, rebuildRequired: true }
    const page = await this.changes.list({ accountId: input.accountId, afterSequence, limit })
    const mapped: SyncChange[] = page.changes.map(({ id: _id, accountId: _accountId, createdAt, ...change }) => {
      const key = `${input.accountId}:${change.sequence}`
      const occurredAt = this.occurredAt.get(key) ?? createdAt.toISOString()
      this.occurredAt.set(key, occurredAt)
      return this.toWireChange({ ...change, payloadVersion: 1 as const, occurredAt, payload: parsePayload(change.payload) })
    })
    const last = mapped.at(-1)?.sequence ?? afterSequence
    const result = { changes: mapped, nextCursor: page.hasMore || mapped.length > 0 ? encodeCursor({ accountId: input.accountId, sequence: last }) : input.cursor ?? null, rebuildRequired: false }
    return result
  }

  private async snapshot(accountId: string, limit: number, after: SnapshotPosition | undefined, anchor: number): Promise<SyncChangePage> {
    const page = await this.changes.snapshot!({ accountId, anchor, after, limit })
    // Snapshot changes keep their real feed sequences.  They are not a second
    // sequence space, so a repeated cursor and later pages can never invent or
    // reuse a sequence.  The client stages these UPSERTs and swaps only after
    // receiving the incremental cursor returned at completion.
    const changes = page.changes.map(({ id: _id, accountId: _accountId, createdAt, ...change }) => this.toWireChange({ ...change, payloadVersion: 1 as const, occurredAt: createdAt.toISOString(), payload: parsePayload(change.payload) }))
    return { changes, nextCursor: page.hasMore ? encodeCursor({ accountId, sequence: anchor, mode: 'snapshot', after: page.last, anchor }) : encodeCursor({ accountId, sequence: anchor }), rebuildRequired: false }
  }

  private toWireChange(change: Omit<SyncChange, 'payload'> & { payload: Record<string, unknown> }): SyncChange {
    const payloadId = change.operation === 'DELETE' ? change.payload.resourceId : change.payload.id
    const payloadType = change.operation === 'DELETE' ? change.payload.resourceType : change.resourceType
    if ((payloadId !== undefined && payloadId !== change.resourceId) || (payloadType !== undefined && payloadType !== change.resourceType)) throw new ApplicationError({ code: 'MUTATION_INVALID', message: 'A alteração sincronizada é inválida.' })
    return change as SyncChange
  }
}
