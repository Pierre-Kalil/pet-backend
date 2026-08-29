import { createHash, randomBytes } from 'node:crypto'

import { ApplicationError } from './errors.js'
import type { SessionRepository } from './session-ports.js'
import type { Account } from '../domain/account.js'

const ACCESS_TOKEN_DURATION_MS = 15 * 60 * 1000
const REFRESH_TOKEN_DURATION_MS = 30 * 24 * 60 * 60 * 1000
const OFFLINE_POLICY_DURATION_MS = 30 * 24 * 60 * 60 * 1000
const INVALID_SESSION_MESSAGE = 'Sessão inválida ou expirada.'

export type SessionResponse = {
  accessToken: string
  accessTokenExpiresAt: string
  account: Account
  refreshToken: string
  refreshTokenExpiresAt: string
  offlineUntil: string
}

export class SessionService {
  public constructor(
    private readonly sessions: SessionRepository,
    private readonly now: () => Date = () => new Date(),
  ) {}

  public async createSession(account: Account): Promise<SessionResponse> {
    const tokens = this.createTokens()
    await this.sessions.createSession({ accountId: account.id, ...tokens.persistence })
    return this.toResponse(account, tokens)
  }

  public async refresh(refreshToken: string): Promise<SessionResponse> {
    const tokens = this.createTokens()
    const account = await this.sessions.rotateSession({
      ...tokens.persistence,
      currentRefreshTokenHash: hashToken(refreshToken),
      now: tokens.now,
    })
    if (account === null) throw this.invalidSessionError('SESSION_EXPIRED')
    return this.toResponse(account, tokens)
  }

  public async revoke(accessToken: string): Promise<void> {
    await this.sessions.revokeSessionByAccessTokenHash(hashToken(accessToken), this.now())
  }

  public async authenticate(accessToken: string): Promise<Account> {
    const account = await this.sessions.findActiveAccountByAccessTokenHash(hashToken(accessToken), this.now())
    if (account === null) throw this.invalidSessionError()
    return account
  }

  private createTokens(): { accessToken: string; now: Date; persistence: Omit<Parameters<SessionRepository['createSession']>[0], 'accountId'>; refreshToken: string } {
    const now = this.now()
    const accessToken = randomBytes(32).toString('base64url')
    const refreshToken = randomBytes(32).toString('base64url')
    const accessTokenExpiresAt = new Date(now.getTime() + ACCESS_TOKEN_DURATION_MS)
    const refreshTokenExpiresAt = new Date(now.getTime() + REFRESH_TOKEN_DURATION_MS)
    const offlineUntil = new Date(now.getTime() + OFFLINE_POLICY_DURATION_MS)
    return {
      accessToken,
      now,
      persistence: {
        accessTokenExpiresAt,
        accessTokenHash: hashToken(accessToken),
        refreshTokenExpiresAt,
        refreshTokenHash: hashToken(refreshToken),
        offlineUntil,
      },
      refreshToken,
    }
  }

  private invalidSessionError(code: 'AUTHENTICATION_ERROR' | 'SESSION_EXPIRED' = 'AUTHENTICATION_ERROR'): ApplicationError {
    return new ApplicationError({ code, message: code === 'SESSION_EXPIRED' ? 'A sessão expirou; faça login novamente.' : INVALID_SESSION_MESSAGE })
  }

  private toResponse(account: Account, tokens: { accessToken: string; persistence: Omit<Parameters<SessionRepository['createSession']>[0], 'accountId'>; refreshToken: string }): SessionResponse {
    return {
      accessToken: tokens.accessToken,
      accessTokenExpiresAt: tokens.persistence.accessTokenExpiresAt.toISOString(),
      account,
      refreshToken: tokens.refreshToken,
      refreshTokenExpiresAt: tokens.persistence.refreshTokenExpiresAt.toISOString(),
      offlineUntil: tokens.persistence.offlineUntil.toISOString(),
    }
  }
}

export const hashToken = (token: string): string => createHash('sha256').update(token).digest('hex')
