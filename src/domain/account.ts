export type Account = {
  id: string
  email: string
  name: string
  photoPath: string | null
  darkMode: boolean
  notificationsEnabled: boolean
  telemetryConsent: boolean
  onboardingCompleted: boolean
  isDemo: boolean
}

export type AuthenticatedAccount = Account & {
  passwordHash: string
}

export const normalizeEmail = (email: string): string => email.trim().toLowerCase()
