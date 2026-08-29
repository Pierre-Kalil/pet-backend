import { type Prisma, type PrismaClient, type ProductEventType as PrismaProductEventType, type SafeOperation as PrismaSafeOperation } from '@prisma/client'

import type { ProductEventType, SafeOperation, TelemetryRepository } from '../../application/telemetry-service.js'

export class PrismaTelemetryRepository implements TelemetryRepository {
  public constructor(private readonly prisma: PrismaClient | Prisma.TransactionClient) {}

  public async record(input: { accountId: string; operation: SafeOperation; onlyFirst: boolean; type: ProductEventType }): Promise<boolean> {
    const record = async (transaction: PrismaClient | Prisma.TransactionClient): Promise<boolean> => {
      const account = await transaction.account.findUnique({ where: { id: input.accountId }, select: { telemetryConsent: true } })
      if (account?.telemetryConsent !== true) return false

      if (input.onlyFirst) {
        const recorded = await transaction.telemetryEvent.findFirst({ where: { accountId: input.accountId, type: input.type as PrismaProductEventType }, select: { id: true } })
        if (recorded !== null) return true
      }

      await transaction.telemetryEvent.create({ data: { accountId: input.accountId, operation: input.operation as PrismaSafeOperation, type: input.type as PrismaProductEventType } })
      return true
    }
    return '$transaction' in this.prisma ? this.prisma.$transaction(record) : record(this.prisma)
  }

  public async getSummary(accountId: string): Promise<{ consentActive: boolean; eventTypes: ProductEventType[] }> {
    const account = await this.prisma.account.findUnique({ where: { id: accountId }, select: { telemetryConsent: true, telemetryEvents: { select: { type: true } } } })
    return { consentActive: account?.telemetryConsent === true, eventTypes: account?.telemetryEvents.map(({ type }) => type as ProductEventType) ?? [] }
  }
}
