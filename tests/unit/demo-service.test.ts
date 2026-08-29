import { describe, expect, it } from 'vitest'

import { DEMO_SCENARIO_REVISION, DemoService, type DemoRepository } from '../../src/application/demo-service.js'

const demoAccount = {
  id: 'demo-account',
  email: 'demo@local.invalid',
  name: 'Demo',
  photoPath: null,
  darkMode: false,
  notificationsEnabled: true,
  telemetryConsent: false,
  onboardingCompleted: false,
  isDemo: true,
}

class FakeDemoRepository implements DemoRepository {
  public resetAllowed = true

  public async resetDemo(): Promise<boolean> {
    return this.resetAllowed
  }
}

describe('DemoService', () => {
  it('returns the restored account and the deterministic scenario revision', async () => {
    const service = new DemoService(new FakeDemoRepository(), () => new Date('2026-08-08T10:00:00.000Z'))

    await expect(service.reset(demoAccount)).resolves.toEqual({ account: demoAccount, scenarioRevision: DEMO_SCENARIO_REVISION })
  })

  it('rejects resets for accounts that are not demos', async () => {
    const repository = new FakeDemoRepository()
    repository.resetAllowed = false
    const service = new DemoService(repository)

    await expect(service.reset({ ...demoAccount, isDemo: false })).rejects.toMatchObject({ code: 'AUTHORIZATION_ERROR' })
  })
})
