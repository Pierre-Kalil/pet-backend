export const canonicalIds = {
  pet: '10000000-0000-4000-8000-000000000001',
  reminder: '20000000-0000-4000-8000-000000000001',
  activity: '30000000-0000-4000-8000-000000000001',
  completion: '40000000-0000-4000-8000-000000000001',
} as const

const mutation = (sequence: number, command: Record<string, unknown>) => ({ installationId: 'android-main', sequence, operationId: `operation-${String(sequence).padStart(3, '0')}`, command })

export const syncMutationFixtures = [
  mutation(1, { type: 'CREATE_PET', resourceId: canonicalIds.pet, name: 'Luna', species: 'DOG' }),
  mutation(2, { type: 'UPDATE_PET', resourceId: canonicalIds.pet, baseVersion: 1, name: 'Luna M.' }),
  mutation(3, { type: 'DELETE_PET', resourceId: canonicalIds.pet, baseVersion: 2 }),
  mutation(4, { type: 'CREATE_REMINDER', resourceId: canonicalIds.reminder, petId: canonicalIds.pet, sourceType: 'CUSTOM', subject: 'Ração', triggerAt: '2026-08-17T08:00:00.000Z', recurrence: 'DAILY' }),
  mutation(5, { type: 'UPDATE_REMINDER', resourceId: canonicalIds.reminder, baseVersion: 1, subject: 'Ração manhã' }),
  mutation(6, { type: 'DELETE_REMINDER', resourceId: canonicalIds.reminder, baseVersion: 2 }),
  mutation(7, { type: 'CREATE_ROUTINE_ACTIVITY', resourceId: canonicalIds.activity, petId: canonicalIds.pet, title: 'Passear' }),
  mutation(8, { type: 'UPDATE_ROUTINE_ACTIVITY', resourceId: canonicalIds.activity, baseVersion: 1, title: 'Passear cedo' }),
  mutation(9, { type: 'DELETE_ROUTINE_ACTIVITY', resourceId: canonicalIds.activity, baseVersion: 2 }),
  mutation(10, { type: 'COMPLETE_ROUTINE_ACTIVITY', resourceId: canonicalIds.activity, completionId: canonicalIds.completion, date: '2026-08-17' }),
] as const

export const syncMutationFixture = syncMutationFixtures[0]

export const syncDomainErrorFixtures = [
  { mutation: { ...syncMutationFixtures[6], operationId: 'operation-error-001', command: { type: 'CREATE_ROUTINE_ACTIVITY', resourceId: canonicalIds.activity, petId: canonicalIds.pet, title: 'Rotina válida' } }, expectedError: { code: 'NOT_FOUND_ERROR', message: 'Recurso não encontrado.' } },
  { mutation: { ...syncMutationFixtures[1], operationId: 'operation-error-002' }, expectedError: { code: 'VERSION_CONFLICT', message: 'A atividade foi alterada por outra instalação.' } },
] as const

export const syncMutationResultFixtures = [
  { operationId: 'operation-001', outcome: 'APPLIED', resource: { id: canonicalIds.activity, petId: canonicalIds.pet, title: 'Passear', active: true, version: 1, createdAt: '2026-08-17T00:00:00.000Z', updatedAt: '2026-08-17T00:00:00.000Z', deletedAt: null } },
  { operationId: 'operation-duplicate', outcome: 'DUPLICATE', resource: { id: canonicalIds.activity, petId: canonicalIds.pet, title: 'Passear', active: true, version: 1, createdAt: '2026-08-17T00:00:00.000Z', updatedAt: '2026-08-17T00:00:00.000Z', deletedAt: null } },
  { operationId: 'operation-conflict', outcome: 'CONFLICT', error: { code: 'VERSION_CONFLICT', message: 'A atividade foi alterada por outra instalação.' } },
  { operationId: 'operation-rejected', outcome: 'REJECTED', error: { code: 'NOT_FOUND_ERROR', message: 'Recurso não encontrado.' } },
  { operationId: 'operation-limit', outcome: 'LIMIT_REACHED', error: { code: 'PET_LIMIT_REACHED', message: 'Limite de pets atingido.' } },
] as const

export const syncChangePageFixture = {
  changes: [{ sequence: 18, resourceType: 'PET', resourceId: canonicalIds.pet, operation: 'UPSERT', version: 1, payloadVersion: 1, payload: { id: canonicalIds.pet, name: 'Luna', species: 'DOG', breed: null, birthDate: null, version: 1, createdAt: '2026-08-14T20:00:00.000Z', updatedAt: '2026-08-14T20:00:00.000Z', deletedAt: null }, occurredAt: '2026-08-14T20:00:00.000Z' }],
  nextCursor: 'v1:18', rebuildRequired: false,
} as const

export const entitlementFixture = { plan: 'FREE', maxPets: 2, activePetCount: 1, updatedAt: '2026-08-14T20:00:00.000Z' } as const
