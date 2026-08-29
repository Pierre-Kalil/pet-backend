import { describe, expect, it } from 'vitest'

import { AccountService } from '../../src/application/account-service.js'
import type { AccountRepository, PasswordHasher } from '../../src/application/account-ports.js'
import { ApplicationError } from '../../src/application/errors.js'
import type { SessionRepository } from '../../src/application/session-ports.js'
import { SessionService } from '../../src/application/session-service.js'
import type { Account, AuthenticatedAccount } from '../../src/domain/account.js'
import { ArgonPasswordHasher } from '../../src/infra/security/argon-password-hasher.js'

const account: Account = {
  id: 'account-1',
  email: 'tutor@example.com',
  name: 'Tutor',
  photoPath: null,
  darkMode: false,
  notificationsEnabled: true,
  telemetryConsent: false,
  onboardingCompleted: false,
  isDemo: false,
}

class FakeAccountRepository implements AccountRepository {
  public account: AuthenticatedAccount | null = { ...account, passwordHash: 'hash' }

  public async createAccount(input: { email: string; name: string; passwordHash: string }): Promise<Account> {
    this.account = { ...account, email: input.email, name: input.name, passwordHash: input.passwordHash }
    return this.account
  }

  public async findAccountByEmail(email: string): Promise<AuthenticatedAccount | null> {
    return this.account?.email === email ? this.account : null
  }

  public async findAccountById(): Promise<Account | null> {
    return this.account
  }

  public async updateAccount(_accountId: string, input: Partial<Account>): Promise<Account> {
    if (this.account === null) {
      throw new Error('Conta não encontrada.')
    }
    this.account = { ...this.account, ...input }
    return this.account
  }

}

class FakeSessionRepository implements SessionRepository {
  public readonly sessions: Array<{ accountId: string; accessTokenHash: string; refreshTokenHash: string }> = []

  public async createSession(input: { accountId: string; accessTokenHash: string; refreshTokenHash: string }): Promise<void> {
    this.sessions.push(input)
  }

  public async findActiveAccountByAccessTokenHash(): Promise<Account | null> {
    return account
  }

  public async revokeSessionByAccessTokenHash(): Promise<void> {}

  public async rotateSession(): Promise<Account | null> {
    return account
  }
}

const passwordHasher: PasswordHasher = {
  hashPassword: async () => 'hash',
  verifyPassword: async (_hash, password) => password === 'correct-password',
}

describe('AccountService', () => {
  it('normalizes e-mail before registering and never stores the clear token', async () => {
    const repository = new FakeAccountRepository()
    const sessionRepository = new FakeSessionRepository()
    repository.account = null
    const service = new AccountService(repository, passwordHasher, new SessionService(sessionRepository, () => new Date('2026-08-08T10:00:00.000Z')))

    const result = await service.register({ email: ' Tutor@Example.COM ', name: ' Tutor ', password: 'correct-password' })

    expect(result.account).toMatchObject({ email: 'tutor@example.com', name: 'Tutor' })
    expect(sessionRepository.sessions).toHaveLength(1)
    expect(sessionRepository.sessions[0]?.accessTokenHash).not.toBe(result.accessToken)
    expect(sessionRepository.sessions[0]?.refreshTokenHash).not.toBe(result.refreshToken)
  })

  it('returns the same generic error for an unknown e-mail and an incorrect password', async () => {
    const unknownAccountRepository = new FakeAccountRepository()
    unknownAccountRepository.account = null
    const service = new AccountService(unknownAccountRepository, passwordHasher, new SessionService(new FakeSessionRepository()))

    await expect(service.login({ email: 'unknown@example.com', password: 'wrong-password' })).rejects.toMatchObject<ApplicationError>({
      code: 'AUTHENTICATION_ERROR',
      message: 'E-mail ou senha inválidos.',
    })
    await expect(service.login({ email: account.email, password: 'wrong-password' })).rejects.toMatchObject<ApplicationError>({
      code: 'AUTHENTICATION_ERROR',
      message: 'E-mail ou senha inválidos.',
    })
  })

  it('updates onboarding and telemetry consent only for the authenticated account id', async () => {
    const repository = new FakeAccountRepository()
    const service = new AccountService(repository, passwordHasher, new SessionService(new FakeSessionRepository()))

    await service.completeOnboarding(account.id)
    const updatedAccount = await service.updateConsent(account.id, true)

    expect(updatedAccount).toMatchObject({ onboardingCompleted: true, telemetryConsent: true })
  })
})

describe('ArgonPasswordHasher', () => {
  it('hashes and verifies passwords with Argon2id', async () => {
    const hasher = new ArgonPasswordHasher()
    const hash = await hasher.hashPassword('correct-password')

    await expect(hasher.verifyPassword(hash, 'correct-password')).resolves.toBe(true)
    await expect(hasher.verifyPassword(hash, 'wrong-password')).resolves.toBe(false)
    expect(hash).toContain('$argon2id$')
  })
})
