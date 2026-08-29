import { describe, expect, it, vi } from 'vitest'

import type { RoutineActivity } from '../../src/application/routine-ports.js'
import { createSyncMutationHandler } from '../../src/application/sync-mutation-handler.js'
import type { SyncMutationInput } from '../../src/application/sync-ports.js'

const activity: RoutineActivity = {
  id: 'activity-1', accountId: 'account-1', petId: 'pet-1', title: 'Passeio', active: true,
  version: 1, updatedAt: new Date(), deletedAt: null,
}

describe('createSyncMutationHandler', () => {
  it('forwards the canonical create command without coercing fields', async () => {
    const routines = { createActivity: vi.fn(async () => activity) }
    const input: SyncMutationInput = {
      accountId: 'account-1', installationId: 'phone', sequence: 1, operationId: 'operation-1',
      command: { type: 'CREATE_ROUTINE_ACTIVITY', petId: 'pet-1', title: 'Passeio' },
    }

    const execution = await createSyncMutationHandler({ routines: routines as never, pets: {} as never, reminders: {} as never })(input)

    expect(routines.createActivity).toHaveBeenCalledWith('account-1', { petId: 'pet-1', title: 'Passeio' })
    expect(execution.result).toMatchObject({ operationId: 'operation-1', outcome: 'APPLIED', resource: { id: activity.id, petId: activity.petId, title: activity.title, active: activity.active, version: activity.version, updatedAt: activity.updatedAt.toISOString(), deletedAt: null } })
    expect(execution.change).toMatchObject({ resourceId: 'activity-1', resourceType: 'ROUTINE_ACTIVITY', operation: 'UPSERT' })
  })
})
