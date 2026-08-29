import type { Account } from '../domain/account.js'

export type SessionRepository = {
  createSession(input: CreateSessionInput): Promise<void>
  findActiveAccountByAccessTokenHash(accessTokenHash: string, now: Date): Promise<Account | null>
  revokeSessionByAccessTokenHash(accessTokenHash: string, now: Date): Promise<void>
  rotateSession(input: RotateSessionInput): Promise<Account | null>
}

export type CreateSessionInput = {
  accessTokenExpiresAt: Date
  accessTokenHash: string
  accountId: string
  refreshTokenExpiresAt: Date
  refreshTokenHash: string
  offlineUntil: Date
  rotatedFromId?: string
}

export type RotateSessionInput = Omit<CreateSessionInput, 'accountId' | 'rotatedFromId'> & {
  currentRefreshTokenHash: string
  now: Date
}
