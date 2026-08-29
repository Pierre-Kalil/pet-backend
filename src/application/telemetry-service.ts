import { ApplicationError } from './errors.js'

export const productEventTypes = ['ONBOARDING_VIEWED', 'FIRST_PET_CREATED', 'FIRST_REMINDER_CREATED', 'CONSENT_CHANGED', 'NON_FATAL_FAILURE'] as const
export const safeOperations = ['ACCOUNT_CONSENT', 'ACCOUNT_ONBOARDING', 'PET_CREATION', 'REMINDER_CREATION', 'REMINDER_PROCESSING'] as const

export type ProductEventType = (typeof productEventTypes)[number]
export type SafeOperation = (typeof safeOperations)[number]

export type TelemetryRepository = {
  record(input: { accountId: string; operation: SafeOperation; onlyFirst: boolean; type: ProductEventType }): Promise<boolean>
  getSummary(accountId: string): Promise<{ consentActive: boolean; eventTypes: ProductEventType[] }>
}

export class TelemetryService {
  public constructor(private readonly telemetry: TelemetryRepository) {}

  public async recordEvent(input: { accountId: string; operation: SafeOperation; onlyFirst?: boolean; type: ProductEventType }): Promise<void> {
    await this.telemetry.record({ ...input, onlyFirst: input.onlyFirst ?? false })
  }

  public async recordConsentedEvent(input: { accountId: string; operation: SafeOperation; type: ProductEventType }): Promise<void> {
    if (!await this.telemetry.record({ ...input, onlyFirst: false })) {
      throw new ApplicationError({ code: 'AUTHORIZATION_ERROR', message: 'Ative o consentimento de telemetria para registrar eventos.' })
    }
  }

  public async getSummary(accountId: string): Promise<{ completionRate: number; completedSteps: number; totalSteps: number }> {
    const summary = await this.telemetry.getSummary(accountId)
    if (!summary.consentActive) {
      throw new ApplicationError({ code: 'AUTHORIZATION_ERROR', message: 'Ative o consentimento de telemetria para consultar o resumo.' })
    }

    const funnelEvents: ProductEventType[] = ['ONBOARDING_VIEWED', 'FIRST_PET_CREATED', 'FIRST_REMINDER_CREATED']
    const completedSteps = funnelEvents.filter((eventType) => summary.eventTypes.includes(eventType)).length
    return { completionRate: completedSteps / funnelEvents.length, completedSteps, totalSteps: funnelEvents.length }
  }
}
