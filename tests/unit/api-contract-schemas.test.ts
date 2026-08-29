import { describe, expect, it } from 'vitest'

import { entitlementFixture, syncChangePageFixture, syncDomainErrorFixtures, syncMutationFixture, syncMutationFixtures, syncMutationResultFixtures } from '../fixtures/contract-fixtures.js'
import { createHttpApp } from '../../src/interfaces/http/app.js'

describe('additive API contract schemas', () => {
  it('publishes synchronization, entitlement and routine schemas', async () => {
    const app = await createHttpApp()
    try {
      const document = (await app.inject({ method: 'GET', url: '/documentation/json' })).json() as { components: { schemas: Record<string, unknown> } }

      expect(document.components.schemas).toEqual(expect.objectContaining({
        CreatePetCommand: expect.any(Object),
        UpdatePetCommand: expect.any(Object),
        DeletePetCommand: expect.any(Object),
        CreateReminderCommand: expect.any(Object),
        UpdateReminderCommand: expect.any(Object),
        DeleteReminderCommand: expect.any(Object),
        CreateRoutineActivityCommand: expect.any(Object),
        UpdateRoutineActivityCommand: expect.any(Object),
        DeleteRoutineActivityCommand: expect.any(Object),
        CompleteRoutineActivityCommand: expect.any(Object),
        AccountEntitlement: expect.any(Object),
        SyncMutation: expect.any(Object),
        SyncMutationRequest: expect.any(Object),
        SyncMutationResponse: expect.any(Object),
        SyncChange: expect.any(Object),
        SyncChangePage: expect.any(Object),
        RoutineActivity: expect.any(Object),
        RoutineCompletion: expect.any(Object),
      }))

      const commandSchema = document.components.schemas.SyncMutation as { properties: { command: { oneOf: Array<{ $ref: string }> } } }
      expect(commandSchema.properties.command.oneOf).toEqual([
        { $ref: '#/components/schemas/CreatePetCommand' },
        { $ref: '#/components/schemas/UpdatePetCommand' },
        { $ref: '#/components/schemas/DeletePetCommand' },
        { $ref: '#/components/schemas/CreateReminderCommand' },
        { $ref: '#/components/schemas/UpdateReminderCommand' },
        { $ref: '#/components/schemas/DeleteReminderCommand' },
        { $ref: '#/components/schemas/CreateRoutineActivityCommand' },
        { $ref: '#/components/schemas/UpdateRoutineActivityCommand' },
        { $ref: '#/components/schemas/DeleteRoutineActivityCommand' },
        { $ref: '#/components/schemas/CompleteRoutineActivityCommand' },
      ])
    } finally {
      await app.close()
    }
  })

  it('keeps canonical success and domain-error fixtures aligned with the documented shape', () => {
    expect(syncMutationFixture.command.type).toBe('CREATE_PET')
    expect(syncMutationFixtures.map((fixture) => fixture.command.type)).toEqual([
      'CREATE_PET', 'UPDATE_PET', 'DELETE_PET', 'CREATE_REMINDER', 'UPDATE_REMINDER', 'DELETE_REMINDER',
      'CREATE_ROUTINE_ACTIVITY', 'UPDATE_ROUTINE_ACTIVITY', 'DELETE_ROUTINE_ACTIVITY', 'COMPLETE_ROUTINE_ACTIVITY',
    ])
    expect(syncDomainErrorFixtures).toHaveLength(2)
    expect(syncMutationResultFixtures[0].outcome).toBe('APPLIED')
    expect(syncMutationResultFixtures.map((fixture) => fixture.outcome)).toEqual(['APPLIED', 'DUPLICATE', 'CONFLICT', 'REJECTED', 'LIMIT_REACHED'])
    expect(syncChangePageFixture.changes[0].operation).toBe('UPSERT')
    expect(entitlementFixture.maxPets).toBe(2)
  })

  it('rejects incomplete canonical routine commands before authentication', async () => {
    const app = await createHttpApp()
    try {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/sync/mutations',
        payload: { mutations: [{ installationId: 'android-main', sequence: 1, operationId: 'operation-invalid', command: { type: 'CREATE_ROUTINE_ACTIVITY', petId: '00000000-0000-4000-8000-000000000000' } }] },
      })

      expect(response.statusCode).toBe(422)
      expect(response.json()).toMatchObject({ code: 'VALIDATION_ERROR' })
    } finally {
      await app.close()
    }
  })

  it('rejects malformed canonical IDs and unknown command fields before authentication', async () => {
    const app = await createHttpApp()
    try {
      const response = await app.inject({ method: 'POST', url: '/api/v1/sync/mutations', payload: { mutations: [{ installationId: 'android-main', sequence: 1, operationId: 'operation-invalid-id', command: { type: 'CREATE_PET', resourceId: 'not-a-uuid', name: 'Luna', species: 'DOG', unexpected: true } }] } })
      expect(response.statusCode).toBe(422)
      expect(response.json()).toMatchObject({ code: 'VALIDATION_ERROR' })
    } finally {
      await app.close()
    }
  })

  it('publishes closed discriminated sync changes and mutation outcomes', async () => {
    const app = await createHttpApp()
    try {
      const document = (await app.inject({ method: 'GET', url: '/documentation/json' })).json() as {
        components: {
          schemas: Record<string, { oneOf?: Array<{ properties?: Record<string, { enum?: string[]; const?: string }> }> }>
        }
      }
      const changes = document.components.schemas.SyncChange
      const results = document.components.schemas.SyncMutationResult

      expect(changes.oneOf).toHaveLength(8)
      expect(changes.oneOf?.map((variant) => variant.properties?.operation?.enum?.[0] ?? variant.properties?.operation?.const)).toContain('DELETE')
      expect(results.oneOf).toHaveLength(5)
      expect(document.components.schemas.SyncPetResource).toMatchObject({ additionalProperties: false })
      expect(document.components.schemas.SyncTombstone).toMatchObject({ additionalProperties: false })
    } finally {
      await app.close()
    }
  })

  it('publishes sync responses and examples in the local OpenAPI document', async () => {
    const app = await createHttpApp()
    try {
      const document = (await app.inject({ method: 'GET', url: '/documentation/json' })).json() as { paths: Record<string, { post?: { responses: Record<string, unknown>; requestBody?: unknown }; get?: { responses: Record<string, unknown> } }>; components: { schemas: Record<string, { example?: unknown }> } }
      const mutations = document.paths['/api/v1/sync/mutations'].post
      const changes = document.paths['/api/v1/sync/changes'].get

      expect(mutations?.responses).toHaveProperty('200')
      expect(mutations?.responses).toHaveProperty('422')
      expect(changes?.responses).toHaveProperty('200')
      expect(document.components.schemas.SyncMutationRequest.example).toBeDefined()
      expect(document.components.schemas.SyncMutationResponse.example).toBeDefined()
      expect(document.components.schemas.SyncChangePage.example).toBeDefined()
    } finally {
      await app.close()
    }
  })
})
