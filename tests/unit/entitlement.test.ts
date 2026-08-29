import { describe, expect, it, vi } from 'vitest'
import { EntitlementService } from '../../src/application/entitlement-ports.js'
import { serializeTombstone } from '../../src/application/tombstone-serializer.js'

describe('entitlement rules', () => {
  it('returns only the authenticated account entitlement snapshot', async () => {
    const repository = {
      find: vi.fn(),
      ensure: vi.fn(async () => ({ accountId: 'account-a', plan: 'FREE', maxPets: 2, updatedAt: new Date('2026-08-14T00:00:00.000Z') })),
      countActivePets: vi.fn(async () => 1),
    }
    const result = await new EntitlementService(repository).get('account-a')
    expect(result).toEqual({ plan: 'FREE', maxPets: 2, activePetCount: 1, updatedAt: new Date('2026-08-14T00:00:00.000Z') })
    expect(result).not.toHaveProperty('accountId')
    expect(repository.ensure).toHaveBeenCalledWith('account-a')
  })

  it('serializes a tombstone without private resource fields', () => {
    const tombstone = serializeTombstone({ resourceType: 'pet', resourceId: 'pet-a', version: 3, deletedAt: new Date('2026-08-14T12:00:00.000Z') })
    expect(tombstone).toEqual({ resourceType: 'pet', resourceId: 'pet-a', version: 3, deletedAt: '2026-08-14T12:00:00.000Z', tombstone: true })
    expect(tombstone).not.toHaveProperty('email')
  })
})
