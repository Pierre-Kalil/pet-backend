import { describe, expect, it } from 'vitest'

import type { ReminderInput, ReminderRepository } from '../../src/application/reminder-ports.js'
import { ReminderService } from '../../src/application/reminder-service.js'
import { calculateNextTrigger, getScheduleGuidance } from '../../src/domain/reminder.js'

const createRepository = ({ ownedPet = true, source = null }: { ownedPet?: boolean; source?: ReminderInput | null } = {}): ReminderRepository => ({
  create: async (_accountId, input) => input,
  delete: async () => false,
  findOwnedPet: async () => ownedPet,
  findOwned: async () => null,
  findSource: async () => source,
  getScheduleState: async () => 'EXACT',
  list: async () => [],
  listHistory: async () => [],
  processDue: async () => undefined,
  update: async () => null,
  updateActive: async () => null,
})

describe('reminder policy', () => {
  it('advances daily and weekday reminders to a future occurrence', () => {
    const now = new Date('2026-08-08T12:00:00.000Z')
    const daily = calculateNextTrigger({ now, recurrence: 'DAILY', triggerAt: new Date('2026-08-06T09:00:00.000Z') })
    const weekday = calculateNextTrigger({ now, recurrence: 'WEEKDAYS', triggerAt: new Date('2026-08-07T09:00:00.000Z') })

    expect(daily).toEqual(new Date('2026-08-09T09:00:00.000Z'))
    expect(weekday).toEqual(new Date('2026-08-10T09:00:00.000Z'))
    expect(calculateNextTrigger({ now, recurrence: 'ONCE', triggerAt: now })).toBeNull()
  })

  it('provides textual guidance for each scheduling state', () => {
    expect(getScheduleGuidance('EXACT')).toContain('agendado')
    expect(getScheduleGuidance('INEXACT')).toContain('precisão reduzida')
    expect(getScheduleGuidance('NOTIFICATION_DENIED')).toContain('desativadas')
    expect(getScheduleGuidance('FAILED')).toContain('Não foi possível')
  })

  it('rejects reminder dates at or before the current time on creation and update', async () => {
    const now = new Date('2026-08-08T12:00:00.000Z')
    const service = new ReminderService(createRepository(), () => now)
    const input = { petId: 'pet-id', sourceType: 'CUSTOM' as const, subject: 'Antipulgas', triggerAt: now, recurrence: 'ONCE' as const }

    await expect(service.confirm('account-id', input)).rejects.toMatchObject({ code: 'VALIDATION_ERROR' })
    await expect(service.update('account-id', 'reminder-id', { triggerAt: now })).rejects.toMatchObject({ code: 'VALIDATION_ERROR' })
  })

  it('rejects a custom reminder for a pet outside the authenticated account', async () => {
    const service = new ReminderService(createRepository({ ownedPet: false }), () => new Date('2026-08-08T12:00:00.000Z'))

    await expect(service.confirm('account-id', {
      petId: 'foreign-pet-id', sourceType: 'CUSTOM', subject: 'Antipulgas', triggerAt: new Date('2026-08-09T09:00:00.000Z'), recurrence: 'ONCE',
    })).rejects.toMatchObject({ code: 'NOT_FOUND_ERROR' })
  })

  it('rejects vaccine and medication sources outside the authenticated account', async () => {
    const service = new ReminderService(createRepository(), () => new Date('2026-08-08T12:00:00.000Z'))

    await expect(service.confirm('account-id', {
      petId: 'pet-id', sourceId: 'foreign-source-id', sourceType: 'VACCINE', subject: 'Vacina', triggerAt: new Date('2026-08-09T09:00:00.000Z'), recurrence: 'ONCE',
    })).rejects.toMatchObject({ code: 'NOT_FOUND_ERROR' })
  })
})
