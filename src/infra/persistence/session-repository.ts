import { Prisma, type PrismaClient } from '@prisma/client'

import type { CreateSessionInput, RotateSessionInput, SessionRepository } from '../../application/session-ports.js'
import type { Account } from '../../domain/account.js'

const accountFields = {
  id: true,
  email: true,
  name: true,
  photoPath: true,
  darkMode: true,
  notificationsEnabled: true,
  telemetryConsent: true,
  onboardingCompleted: true,
  isDemo: true,
} as const

export class PrismaSessionRepository implements SessionRepository {
  public constructor(private readonly prisma: PrismaClient) {}

  public async createSession(input: CreateSessionInput): Promise<void> {
    await this.prisma.session.create({ data: input })
  }

  public async findActiveAccountByAccessTokenHash(accessTokenHash: string, now: Date): Promise<Account | null> {
    const session = await this.prisma.session.findFirst({
      where: { accessTokenHash, accessTokenExpiresAt: { gt: now }, revokedAt: null },
      select: { account: { select: accountFields } },
    })
    return session?.account ?? null
  }

  public async revokeSessionByAccessTokenHash(accessTokenHash: string, now: Date): Promise<void> {
    await this.prisma.session.updateMany({ where: { accessTokenHash, revokedAt: null }, data: { revokedAt: now } })
  }

  public async rotateSession(input: RotateSessionInput): Promise<Account | null> {
    return this.prisma.$transaction(async (transaction) => {
      const session = await transaction.session.findUnique({
        where: { refreshTokenHash: input.currentRefreshTokenHash },
        select: { account: { select: accountFields }, accountId: true, id: true, refreshTokenExpiresAt: true, revokedAt: true },
      })
      if (session === null) return null
      if (session.revokedAt !== null || session.refreshTokenExpiresAt <= input.now) {
        await this.revokeSessionFamily(transaction, session.id, input.now)
        return null
      }

      const revoked = await transaction.session.updateMany({
        where: { id: session.id, revokedAt: null, refreshTokenExpiresAt: { gt: input.now } },
        data: { revokedAt: input.now },
      })
      if (revoked.count !== 1) return null

      await transaction.session.create({
        data: {
          accessTokenExpiresAt: input.accessTokenExpiresAt,
          accessTokenHash: input.accessTokenHash,
          accountId: session.accountId,
          refreshTokenExpiresAt: input.refreshTokenExpiresAt,
          refreshTokenHash: input.refreshTokenHash,
          offlineUntil: input.offlineUntil,
          rotatedFromId: session.id,
        },
      })
      return session.account
    })
  }

  private async revokeSessionFamily(transaction: Prisma.TransactionClient, sessionId: string, now: Date): Promise<void> {
    const family = new Set([sessionId])
    let pendingIds = [sessionId]
    while (pendingIds.length > 0) {
      const children = await transaction.session.findMany({ where: { rotatedFromId: { in: pendingIds } }, select: { id: true } })
      pendingIds = children.map(({ id }) => id).filter((id) => !family.has(id))
      pendingIds.forEach((id) => family.add(id))
    }
    await transaction.session.updateMany({ where: { id: { in: [...family] }, revokedAt: null }, data: { revokedAt: now } })
  }
}
