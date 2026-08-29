import type { Account, AuthenticatedAccount } from '../domain/account.js'

export type AccountRepository = {
  createAccount(input: { email: string; isDemo?: boolean; name: string; passwordHash: string }): Promise<Account>
  findAccountByEmail(email: string): Promise<AuthenticatedAccount | null>
  findAccountById(accountId: string): Promise<Account | null>
  updateAccount(accountId: string, input: Partial<Pick<Account, 'darkMode' | 'email' | 'name' | 'notificationsEnabled' | 'onboardingCompleted' | 'telemetryConsent'>>): Promise<Account>
}

export type PasswordHasher = {
  hashPassword(password: string): Promise<string>
  verifyPassword(hash: string, password: string): Promise<boolean>
}
