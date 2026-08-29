import { randomBytes } from 'node:crypto'

import { ApplicationError } from './errors.js'
import type { AccountRepository, PasswordHasher } from './account-ports.js'
import type { Account } from '../domain/account.js'
import { normalizeEmail } from '../domain/account.js'
import type { TelemetryService } from './telemetry-service.js'
import type { SessionResponse, SessionService } from './session-service.js'

const INVALID_CREDENTIALS_MESSAGE = 'E-mail ou senha inválidos.'

export type AccountSession = SessionResponse

export class AccountService {
  public constructor(
    private readonly accounts: AccountRepository,
    private readonly passwords: PasswordHasher,
    private readonly sessions: SessionService,
    private readonly telemetry?: TelemetryService,
  ) {}

  public async register(input: { email: string; name: string; password: string }): Promise<AccountSession> {
    const email = normalizeEmail(input.email)
    const existingAccount = await this.accounts.findAccountByEmail(email)
    if (existingAccount !== null) {
      throw new ApplicationError({ code: 'CONFLICT_ERROR', message: 'Já existe uma conta com este e-mail.' })
    }

    const passwordHash = await this.passwords.hashPassword(input.password)
    const account = await this.accounts.createAccount({ email, name: input.name.trim(), passwordHash })
    return this.createSession(account)
  }

  public async createDemoSession(): Promise<AccountSession> {
    const suffix = randomBytes(12).toString('hex')
    const account = await this.accounts.createAccount({
      email: `demo-${suffix}@local.invalid`,
      isDemo: true,
      name: 'Conta de demonstração',
      passwordHash: await this.passwords.hashPassword(randomBytes(32).toString('base64url')),
    })
    return this.createSession(account)
  }

  public async login(input: { email: string; password: string }): Promise<AccountSession> {
    const account = await this.accounts.findAccountByEmail(normalizeEmail(input.email))
    if (account === null || !(await this.passwords.verifyPassword(account.passwordHash, input.password))) {
      throw new ApplicationError({ code: 'AUTHENTICATION_ERROR', message: INVALID_CREDENTIALS_MESSAGE })
    }

    return this.createSession(account)
  }

  public async logout(accessToken: string): Promise<void> {
    await this.sessions.revoke(accessToken)
  }

  public async authenticate(accessToken: string): Promise<Account> {
    return this.sessions.authenticate(accessToken)
  }

  public async refresh(refreshToken: string): Promise<AccountSession> {
    return this.sessions.refresh(refreshToken)
  }

  public async updateProfile(accountId: string, input: { darkMode?: boolean; email?: string; name?: string; notificationsEnabled?: boolean }): Promise<Account> {
    const email = input.email === undefined ? undefined : normalizeEmail(input.email)
    if (email !== undefined) {
      const existingAccount = await this.accounts.findAccountByEmail(email)
      if (existingAccount !== null && existingAccount.id !== accountId) {
        throw new ApplicationError({ code: 'CONFLICT_ERROR', message: 'Já existe uma conta com este e-mail.' })
      }
    }

    return this.accounts.updateAccount(accountId, { ...input, ...(email === undefined ? {} : { email }), ...(input.name === undefined ? {} : { name: input.name.trim() }) })
  }

  public async completeOnboarding(accountId: string): Promise<Account> {
    return this.accounts.updateAccount(accountId, { onboardingCompleted: true })
  }

  public async recordOnboardingViewed(accountId: string): Promise<void> {
    await this.telemetry?.recordEvent({ accountId, operation: 'ACCOUNT_ONBOARDING', onlyFirst: true, type: 'ONBOARDING_VIEWED' })
  }

  public async updateConsent(accountId: string, telemetryConsent: boolean): Promise<Account> {
    if (!telemetryConsent) await this.telemetry?.recordEvent({ accountId, operation: 'ACCOUNT_CONSENT', type: 'CONSENT_CHANGED' })
    const account = await this.accounts.updateAccount(accountId, { telemetryConsent })
    if (telemetryConsent) await this.telemetry?.recordEvent({ accountId, operation: 'ACCOUNT_CONSENT', type: 'CONSENT_CHANGED' })
    return account
  }

  private async createSession(account: Account): Promise<AccountSession> {
    return this.sessions.createSession(account)
  }
}
