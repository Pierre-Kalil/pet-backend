import { describe, expect, it } from 'vitest'

import { TelemetryService, type ProductEventType, type SafeOperation, type TelemetryRepository } from '../../src/application/telemetry-service.js'

class FakeTelemetryRepository implements TelemetryRepository {
  public consentActive = false
  public readonly events: Array<{ accountId: string; operation: SafeOperation; type: ProductEventType }> = []

  public async record(input: { accountId: string; operation: SafeOperation; onlyFirst: boolean; type: ProductEventType }): Promise<boolean> {
    if (!this.consentActive) return false
    this.events.push(input)
    return true
  }

  public async getSummary(): Promise<{ consentActive: boolean; eventTypes: ProductEventType[] }> {
    return { consentActive: this.consentActive, eventTypes: this.events.map(({ type }) => type) }
  }
}

describe('TelemetryService', () => {
  it('rejects explicit events when telemetry consent is inactive', async () => {
    const service = new TelemetryService(new FakeTelemetryRepository())

    await expect(service.recordConsentedEvent({ accountId: 'account-1', type: 'ONBOARDING_VIEWED', operation: 'ACCOUNT_ONBOARDING' })).rejects.toMatchObject({ code: 'AUTHORIZATION_ERROR' })
  })

  it('stores a consented allowlisted event without arbitrary payload', async () => {
    const repository = new FakeTelemetryRepository()
    repository.consentActive = true
    const service = new TelemetryService(repository)

    await service.recordConsentedEvent({ accountId: 'account-1', type: 'ONBOARDING_VIEWED', operation: 'ACCOUNT_ONBOARDING' })

    expect(repository.events).toEqual([{ accountId: 'account-1', type: 'ONBOARDING_VIEWED', operation: 'ACCOUNT_ONBOARDING', onlyFirst: false }])
  })
})
