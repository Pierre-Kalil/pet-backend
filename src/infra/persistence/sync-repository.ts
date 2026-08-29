import { Prisma, type PrismaClient, type SyncOperationStatus as PrismaStatus, type ChangeOperation as PrismaChangeOperation } from '@prisma/client'
import type { ChangeEntry, ChangeLogRepository, InstallationSequenceRepository, SnapshotPosition, SyncOperation, SyncOperationRepository } from '../../application/sync-ports.js'

type PrismaSyncClient = PrismaClient | Prisma.TransactionClient

export class PrismaSyncOperationRepository implements SyncOperationRepository {
  public constructor(private readonly prisma: PrismaSyncClient) {}
  public async find(accountId: string, operationId: string): Promise<SyncOperation | null> {
    return this.prisma.syncOperation.findUnique({ where: { accountId_operationId: { accountId, operationId } }, select: { accountId: true, operationId: true, installationId: true, sequence: true, inputHash: true, status: true, response: true } }) as Promise<SyncOperation | null>
  }
  public async save(input: SyncOperation): Promise<SyncOperation> {
    return this.prisma.syncOperation.create({ data: { ...input, status: input.status as PrismaStatus } }) as Promise<SyncOperation>
  }
}

export class PrismaInstallationSequenceRepository implements InstallationSequenceRepository {
  public constructor(private readonly prisma: PrismaSyncClient) {}
  public async find(accountId: string, installationId: string): Promise<{ accountId: string; installationId: string; lastSequence: number } | null> { return this.prisma.installationSequence.findUnique({ where: { accountId_installationId: { accountId, installationId } }, select: { accountId: true, installationId: true, lastSequence: true } }) }
  public async advance(input: { accountId: string; installationId: string; sequence: number }): Promise<{ accountId: string; installationId: string; lastSequence: number }> {
    return this.prisma.installationSequence.upsert({ where: { accountId_installationId: { accountId: input.accountId, installationId: input.installationId } }, create: { accountId: input.accountId, installationId: input.installationId, lastSequence: input.sequence }, update: { lastSequence: input.sequence }, select: { accountId: true, installationId: true, lastSequence: true } })
  }
}

export class PrismaChangeLogRepository implements ChangeLogRepository {
  public constructor(private readonly prisma: PrismaSyncClient) {}
  public async append(input: Omit<ChangeEntry, 'sequence' | 'createdAt'>): Promise<ChangeEntry> {
    const counter = await this.advanceSequence(input.accountId)
    const created = await this.prisma.changeLog.create({ data: { ...input, sequence: counter.lastSequence, operation: input.operation as PrismaChangeOperation } })
    return created as ChangeEntry
  }

  private async advanceSequence(accountId: string): Promise<{ lastSequence: number }> {
    try {
      return await this.prisma.changeSequence.update({ where: { accountId }, data: { lastSequence: { increment: 1 } }, select: { lastSequence: true } })
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2025') throw error
    }
    try {
      return await this.prisma.changeSequence.create({ data: { accountId, lastSequence: 1 }, select: { lastSequence: true } })
    } catch (error) {
      // The only competing first writer created the row. Increment that row;
      // the update is atomic and therefore allocates a unique contiguous value.
      if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') throw error
      return this.prisma.changeSequence.update({ where: { accountId }, data: { lastSequence: { increment: 1 } }, select: { lastSequence: true } })
    }
  }
  public async list(input: { accountId: string; afterSequence?: number; limit: number }): Promise<{ changes: ChangeEntry[]; hasMore: boolean }> {
    const changes = await this.prisma.changeLog.findMany({ where: { accountId: input.accountId, sequence: { gt: input.afterSequence ?? 0 } }, orderBy: { sequence: 'asc' }, take: input.limit + 1 })
    return { changes: changes.slice(0, input.limit) as ChangeEntry[], hasMore: changes.length > input.limit }
  }
  public async oldestSequence(accountId: string): Promise<number | null> { return (await this.prisma.changeLog.findFirst({ where: { accountId }, orderBy: { sequence: 'asc' }, select: { sequence: true } }))?.sequence ?? null }
  public async latestSequence(accountId: string): Promise<number> { return (await this.prisma.changeLog.findFirst({ where: { accountId }, orderBy: { sequence: 'desc' }, select: { sequence: true } }))?.sequence ?? 0 }
  public async snapshot(input: { accountId: string; anchor: number; after?: SnapshotPosition; limit: number }) {
    const position = input.after
    // Rebuild the state at the anchor from the immutable log. This is a
    // keyset query (not offset or in-memory aggregation) and therefore stays
    // stable when concurrent writes append later sequences.
    const rows = await this.prisma.$queryRaw<Array<ChangeEntry>>`
      SELECT current.*
      FROM change_logs AS current
      WHERE current.accountId = ${input.accountId}
        AND current.sequence <= ${input.anchor}
        AND current.operation = 'UPSERT'
        AND NOT EXISTS (
          SELECT 1 FROM change_logs AS newer
          WHERE newer.accountId = current.accountId
            AND newer.resourceType = current.resourceType
            AND newer.resourceId = current.resourceId
            AND newer.sequence <= ${input.anchor}
            AND newer.sequence > current.sequence
        )
        AND (${position === undefined ? 1 : 0} = 1 OR current.resourceType > ${position?.resourceType ?? ''} OR (current.resourceType = ${position?.resourceType ?? ''} AND current.resourceId > ${position?.resourceId ?? ''}))
      ORDER BY current.resourceType ASC, current.resourceId ASC
      LIMIT ${input.limit + 1}
    `
    const page = rows.slice(0, input.limit)
    const last = page.at(-1)
    return { changes: page, hasMore: rows.length > input.limit, last: last === undefined ? undefined : { resourceType: last.resourceType as SnapshotPosition['resourceType'], resourceId: last.resourceId } }
  }
}

/** Creates all sync ports against one Prisma client, including a transaction client. */
export const createSyncRepositories = (prisma: PrismaSyncClient) => ({
  operations: new PrismaSyncOperationRepository(prisma),
  sequences: new PrismaInstallationSequenceRepository(prisma),
  changes: new PrismaChangeLogRepository(prisma),
})
