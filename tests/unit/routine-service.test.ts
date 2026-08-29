import { describe, expect, it, vi } from 'vitest'
import { RoutineService } from '../../src/application/routine-service.js'
import type { RoutineActivity, RoutineCompletion, RoutineRepository } from '../../src/application/routine-ports.js'

const activity = (overrides: Partial<RoutineActivity> = {}): RoutineActivity => ({ id: 'activity-1', accountId: 'account-1', petId: 'pet-1', title: 'Ração', active: true, version: 1, updatedAt: new Date(), deletedAt: null, ...overrides })
const completion = (overrides: Partial<RoutineCompletion> = {}): RoutineCompletion => ({ id: 'completion-1', accountId: 'account-1', activityId: 'activity-1', date: '2026-08-14', completedAt: new Date(), version: 1, updatedAt: new Date(), deletedAt: null, ...overrides })

const repository = (overrides: Partial<RoutineRepository> = {}): RoutineRepository => ({
  createActivity: vi.fn(async () => activity()), findActivity: vi.fn(async () => activity()), listActivities: vi.fn(async () => [activity()]),
  updateActivity: vi.fn(async (_accountId, _id, input) => activity({ title: input.title ?? 'Ração', version: 2 })),
  deleteActivity: vi.fn(async () => activity({ active: false, version: 2, deletedAt: new Date() })),
  upsertCompletion: vi.fn(async (input) => completion(input)), findCompletion: vi.fn(async () => completion()), ...overrides,
})

describe('RoutineService', () => {
  it('creates an activity for the authenticated account with a validated title', async () => {
    const routines = repository()
    const service = new RoutineService(routines)

    await service.createActivity('account-1', { petId: 'pet-1', title: '  Passeio  ' })

    expect(routines.createActivity).toHaveBeenCalledWith({ accountId: 'account-1', petId: 'pet-1', title: 'Passeio' })
  })

  it('maps a missing pet to a public domain error', async () => {
    const routines = repository({ createActivity: vi.fn(async () => { throw new Error('Pet não encontrado.') }) })

    await expect(new RoutineService(routines).createActivity('account-1', { petId: 'missing', title: 'Passeio' })).rejects.toMatchObject({ code: 'NOT_FOUND_ERROR' })
  })

  it('rejects impossible completion dates', async () => {
    const service = new RoutineService(repository())
    await expect(service.complete('account-1', 'activity-1', '2026-02-30')).rejects.toMatchObject({ code: 'VALIDATION_ERROR' })
  })

  it('returns the existing completion on repeated daily completion', async () => {
    const routines = repository()
    const service = new RoutineService(routines)
    await service.complete('account-1', 'activity-1', '2026-08-14')
    await service.complete('account-1', 'activity-1', '2026-08-14')
    expect(routines.upsertCompletion).toHaveBeenCalledTimes(2)
    expect(await service.getCompletion('account-1', 'activity-1', '2026-08-14')).toMatchObject({ date: '2026-08-14' })
  })

  it('maps stale activity updates to a version conflict', async () => {
    const routines = repository({ updateActivity: vi.fn(async () => null) })
    const service = new RoutineService(routines)
    await expect(service.updateActivity('account-1', 'activity-1', { title: 'Passeio', baseVersion: 1 })).rejects.toMatchObject({ code: 'VERSION_CONFLICT' })
  })

  it('keeps account filtering in repository calls', async () => {
    const routines = repository()
    await new RoutineService(routines).getActivity('account-2', 'activity-1')
    expect(routines.findActivity).toHaveBeenCalledWith('account-2', 'activity-1')
  })
})
