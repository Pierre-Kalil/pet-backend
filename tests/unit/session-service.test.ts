import { describe, expect, it } from 'vitest'

import type { SessionRepository } from '../../src/application/session-ports.js'
import { SessionService } from '../../src/application/session-service.js'
import type { Account } from '../../src/domain/account.js'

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

class FakeSessionRepository implements SessionRepository {
  public created: { accessTokenExpiresAt: Date; refreshTokenExpiresAt: Date; offlineUntil: Date } | null = null
  public rotatedAccount: Account | null = account
  public rotatedInput: Parameters<SessionRepository['rotateSession']>[0] | null = null

  public async createSession(input: { accessTokenExpiresAt: Date; refreshTokenExpiresAt: Date; offlineUntil: Date }): Promise<void> {
    this.created = input
  }

  public async findActiveAccountByAccessTokenHash(): Promise<Account | null> {
    return this.rotatedAccount
  }

  public async revokeSessionByAccessTokenHash(): Promise<void> {}

  public async rotateSession(input: Parameters<SessionRepository['rotateSession']>[0]): Promise<Account | null> {
    this.rotatedInput = input
    return this.rotatedAccount
  }
}

describe('SessionService', () => {
  it('creates hashed opaque tokens with the specified UTC expirations', async () => {
    const repository = new FakeSessionRepository()
    const service = new SessionService(repository, () => new Date('2026-08-08T10:00:00.000Z'))

    const session = await service.createSession(account)

    expect(session.accessTokenExpiresAt).toBe('2026-08-08T10:15:00.000Z')
    expect(session.refreshTokenExpiresAt).toBe('2026-09-07T10:00:00.000Z')
    expect(repository.created).toMatchObject({
      accessTokenExpiresAt: new Date('2026-08-08T10:15:00.000Z'),
      refreshTokenExpiresAt: new Date('2026-09-07T10:00:00.000Z'),
      offlineUntil: new Date('2026-09-07T10:00:00.000Z'),
    })
  })

  it('returns the server-calculated offline policy window on refresh', async () => {
    const repository = new FakeSessionRepository()
    const service = new SessionService(repository, () => new Date('2026-08-08T10:00:00.000Z'))

    const session = await service.refresh('valid-refresh-token')

    expect(session.offlineUntil).toBe('2026-09-07T10:00:00.000Z')
    expect(repository.rotatedInput?.offlineUntil).toEqual(new Date('2026-09-07T10:00:00.000Z'))
  })

  it('returns a generic authentication error for an invalid refresh token', async () => {
    const repository = new FakeSessionRepository()
    repository.rotatedAccount = null
    const service = new SessionService(repository)

    await expect(service.refresh('expired-or-revoked-token')).rejects.toMatchObject({
      code: 'SESSION_EXPIRED',
      message: 'A sessão expirou; faça login novamente.',
    })
  })
})
