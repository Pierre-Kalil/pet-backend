import { Prisma, type PrismaClient } from '@prisma/client'

import type { AccountRepository } from '../../application/account-ports.js'
import type { AccountDeletionRepository } from '../../application/account-lifecycle-service.js'
import { ApplicationError } from '../../application/errors.js'
import type { Account, AuthenticatedAccount } from '../../domain/account.js'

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

export class PrismaAccountRepository implements AccountRepository, AccountDeletionRepository {
  public constructor(private readonly prisma: PrismaClient) {}

  public async createAccount(input: { email: string; isDemo?: boolean; name: string; passwordHash: string }): Promise<Account> {
    try {
      return await this.prisma.account.create({ data: input, select: accountFields })
    } catch (error) {
      throw mapUniqueConstraintError(error)
    }
  }

  public async findAccountByEmail(email: string): Promise<AuthenticatedAccount | null> {
    return this.prisma.account.findUnique({ where: { email }, select: { ...accountFields, passwordHash: true } })
  }

  public async findAccountById(accountId: string): Promise<Account | null> {
    return this.prisma.account.findUnique({ where: { id: accountId }, select: accountFields })
  }

  public async updateAccount(accountId: string, input: Partial<Pick<Account, 'darkMode' | 'email' | 'name' | 'notificationsEnabled' | 'onboardingCompleted' | 'telemetryConsent'>>): Promise<Account> {
    try {
      return await this.prisma.account.update({ where: { id: accountId }, data: input, select: accountFields })
    } catch (error) {
      throw mapUniqueConstraintError(error)
    }
  }

  public async deleteAccount(accountId: string): Promise<boolean> {
    return (await this.prisma.account.deleteMany({ where: { id: accountId } })).count > 0
  }

  public async addPendingMediaCleanup(accountId: string): Promise<void> {
    await this.prisma.mediaCleanupPending.upsert({ where: { accountId }, create: { accountId }, update: {} })
  }

  public async listPendingMediaCleanup(): Promise<string[]> {
    return (await this.prisma.mediaCleanupPending.findMany({ select: { accountId: true } })).map(({ accountId }) => accountId)
  }

  public async removePendingMediaCleanup(accountId: string): Promise<void> {
    await this.prisma.mediaCleanupPending.deleteMany({ where: { accountId } })
  }
}

const mapUniqueConstraintError = (error: unknown): Error => {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
    return new ApplicationError({ code: 'CONFLICT_ERROR', message: 'Já existe uma conta com este e-mail.' })
  }

  return error instanceof Error ? error : new Error('Falha inesperada na persistência da conta.')
}
