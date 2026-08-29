import type { PrismaClient } from '@prisma/client'
import type { EntitlementRepository } from '../../application/entitlement-ports.js'

export class PrismaEntitlementRepository implements EntitlementRepository {
  public constructor(private readonly prisma: PrismaClient) {}
  public async find(accountId: string) { return this.prisma.accountEntitlement.findUnique({ where: { accountId } }) }
  public async ensure(accountId: string) { return this.prisma.accountEntitlement.upsert({ where: { accountId }, create: { accountId, plan: 'FREE', maxPets: 2 }, update: {} }) }
  public async countActivePets(accountId: string) { return this.prisma.pet.count({ where: { accountId, deletedAt: null } }) }
}
