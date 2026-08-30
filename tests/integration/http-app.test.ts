import { afterEach, describe, expect, it } from 'vitest'

import { createHttpApp } from '../../src/interfaces/http/app.js'

const apps: Array<Awaited<ReturnType<typeof createHttpApp>>> = []
const httpMethods = ['delete', 'get', 'patch', 'post', 'put'] as const

type OpenApiOperation = {
  requestBody?: { required?: boolean; content?: Record<string, { schema?: { required?: string[]; properties?: Record<string, { format?: string; maxLength?: number }> }; encoding?: Record<string, { contentType?: string }> }> }
  responses: Record<string, { content?: Record<string, { schema?: unknown }> }>
  security?: unknown[]
}

type OpenApiDocument = {
  paths: Record<string, Partial<Record<(typeof httpMethods)[number], OpenApiOperation>>>
}

const toInjectablePath = (path: string): string => path.replace(/\{[^}]+\}/g, '00000000-0000-4000-8000-000000000000')

afterEach(async () => {
  await Promise.all(apps.splice(0).map(async (app) => app.close()))
})

describe('HTTP contract', () => {
  it('serves the versioned health check', async () => {
    const app = await createHttpApp()
    apps.push(app)

    const response = await app.inject({ method: 'GET', url: '/api/v1/health' })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual({ status: 'ok', version: 'local-development' })
  })

  it('does not expose an unversioned health route', async () => {
    const app = await createHttpApp()
    apps.push(app)

    const response = await app.inject({ method: 'GET', url: '/health' })

    expect(response.statusCode).toBe(404)
    expect(response.json()).toEqual({
      code: 'NOT_FOUND_ERROR',
      message: 'Recurso não encontrado.',
    })
  })

  it('returns the standard validation envelope for an invalid health query', async () => {
    const app = await createHttpApp()
    apps.push(app)

    const response = await app.inject({ method: 'GET', url: '/api/v1/health?check=unknown' })

    expect(response.statusCode).toBe(422)
    expect(response.json()).toMatchObject({
      code: 'VALIDATION_ERROR',
      message: 'Dados de entrada inválidos.',
    })
  })

  it('publishes OpenAPI and Swagger UI with the versioned contract', async () => {
    const app = await createHttpApp()
    apps.push(app)

    const documentResponse = await app.inject({ method: 'GET', url: '/documentation/json' })
    const uiResponse = await app.inject({ method: 'GET', url: '/documentation/' })

    expect(documentResponse.statusCode).toBe(200)
    expect(documentResponse.json()).toMatchObject({
      openapi: '3.0.3',
      paths: {
        '/api/v1/health': expect.any(Object),
        '/api/v1/auth/register': expect.any(Object),
        '/api/v1/account': expect.any(Object),
        '/api/v1/reminders/{reminderId}/history': expect.any(Object),
      },
      components: {
        schemas: {
          ErrorResponse: expect.any(Object),
          Account: expect.any(Object),
          SessionResponse: expect.any(Object),
          Pet: expect.any(Object),
          PetCollection: expect.any(Object),
          VaccineRecord: expect.any(Object),
          VaccineCollection: expect.any(Object),
          MedicationRecord: expect.any(Object),
          MedicationCollection: expect.any(Object),
          WeightRecord: expect.any(Object),
          WeightCollection: expect.any(Object),
          Contact: expect.any(Object),
          ContactCollection: expect.any(Object),
          Reminder: expect.any(Object),
          ReminderCollection: expect.any(Object),
          ReminderPreparation: expect.any(Object),
          ReminderHistory: expect.any(Object),
          ReminderHistoryCollection: expect.any(Object),
        },
      },
    })
    expect(uiResponse.statusCode).toBe(200)
  })

  it('publishes verifiable resource references and the complete photo multipart contract', async () => {
    const app = await createHttpApp()
    apps.push(app)

    const document = (await app.inject({ method: 'GET', url: '/documentation/json' })).json() as {
      components: { schemas: Record<string, { items?: { $ref?: string } }> }
      paths: Record<string, Record<string, OpenApiOperation>>
    }

    expect(document.components.schemas.PetCollection.items).toEqual({ $ref: '#/components/schemas/Pet' })
    expect(document.components.schemas.VaccineCollection.items).toEqual({ $ref: '#/components/schemas/VaccineRecord' })
    expect(document.components.schemas.MedicationCollection.items).toEqual({ $ref: '#/components/schemas/MedicationRecord' })
    expect(document.components.schemas.WeightCollection.items).toEqual({ $ref: '#/components/schemas/WeightRecord' })
    expect(document.components.schemas.ContactCollection.items).toEqual({ $ref: '#/components/schemas/Contact' })

    for (const method of ['post', 'put'] as const) {
      const requestBody = document.paths['/api/v1/pets/{petId}/photo'][method].requestBody
      const multipart = requestBody?.content?.['multipart/form-data']?.schema
      expect(requestBody?.required).toBe(true)
      expect(multipart?.required).toEqual(['file', 'altText'])
      expect(multipart?.properties?.file).toMatchObject({ format: 'binary' })
      expect(requestBody?.content?.['multipart/form-data']?.encoding?.file?.contentType).toBe('image/jpeg, image/png, image/webp')
    }
  })

  it('documents string IDs, UTC instants, birth dates, and no public account ID', async () => {
    const app = await createHttpApp()
    apps.push(app)

    const document = (await app.inject({ method: 'GET', url: '/documentation/json' })).json() as {
      components: {
        schemas: {
          Pet: { properties: { birthDate: { anyOf: Array<{ format?: string; type?: string }> } } }
          Reminder: { properties: { id: { type: string }; triggerAt: { format: string } } }
        }
      }
    }

    expect(document.components.schemas.Pet.properties.birthDate.anyOf).toContainEqual({ type: 'string', format: 'date' })
    expect(document.components.schemas.Reminder.properties.id.type).toBe('string')
    expect(document.components.schemas.Reminder.properties.triggerAt.format).toBe('date-time')
    expect(JSON.stringify(document)).not.toContain('accountId')
  })

  it('documents schemas for every response and rejects unsecured calls with declared errors', async () => {
    const app = await createHttpApp()
    apps.push(app)
    const document = (await app.inject({ method: 'GET', url: '/documentation/json' })).json() as OpenApiDocument
    const securedOperations = Object.entries(document.paths).flatMap(([path, pathItem]) => httpMethods.flatMap((method) => {
      const operation = pathItem[method]
      if (operation === undefined) return []

      Object.entries(operation.responses).forEach(([statusCode, response]) => {
        if (statusCode === '204' || (path === '/api/v1/pets/{petId}/photo' && method === 'get' && statusCode === '200')) {
          return
        }
        expect(response.content?.['application/json']?.schema).toBeDefined()
      })

      return operation.security === undefined ? [] : [{ method, path, responses: operation.responses }]
    }))

    expect(document.paths).toHaveProperty('/api/v1/reminders/{reminderId}/history')
    expect(document.paths).not.toHaveProperty('/api/v1/reminders/{reminderId}/notifications')
    expect(securedOperations).not.toHaveLength(0)

    await Promise.all(securedOperations.map(async ({ method, path, responses }) => {
      expect(responses).toHaveProperty('401')
      const response = await app.inject({ method: method.toUpperCase(), url: toInjectablePath(path) })
      expect(responses).toHaveProperty(String(response.statusCode))
      expect([400, 401, 422]).toContain(response.statusCode)
      expect(response.json()).toMatchObject({ code: expect.any(String), message: expect.any(String) })
    }))
  })

  it('documents 204 success responses for DELETE operations required by mobile CRUD', async () => {
    const app = await createHttpApp()
    apps.push(app)

    const document = (await app.inject({ method: 'GET', url: '/documentation/json' })).json() as OpenApiDocument
    const deletePaths = [
      '/api/v1/pets/{petId}',
      '/api/v1/pets/{petId}/health/vaccines/{recordId}',
      '/api/v1/pets/{petId}/health/medications/{recordId}',
      '/api/v1/pets/{petId}/health/weights/{recordId}',
      '/api/v1/contacts/{contactId}',
      '/api/v1/pets/{petId}/photo',
      '/api/v1/reminders/{reminderId}',
    ]

    for (const path of deletePaths) {
      expect(document.paths[path]?.delete?.responses).toHaveProperty('204')
    }
  })

  it('documents reminder preparation, collection, and history response schemas', async () => {
    const app = await createHttpApp()
    apps.push(app)

    const document = (await app.inject({ method: 'GET', url: '/documentation/json' })).json() as {
      components: { schemas: Record<string, { items?: { $ref?: string } }> }
      paths: Record<string, Record<string, OpenApiOperation>>
    }

    expect(document.components.schemas.ReminderCollection.items).toEqual({ $ref: '#/components/schemas/Reminder' })
    expect(document.components.schemas.ReminderHistoryCollection.items).toEqual({ $ref: '#/components/schemas/ReminderHistory' })
    expect(document.paths['/api/v1/reminders/prepare'].post.responses['200'].content?.['application/json']?.schema).toEqual({ $ref: '#/components/schemas/ReminderPreparation' })
    expect(document.paths['/api/v1/reminders'].get.responses['200'].content?.['application/json']?.schema).toEqual({ $ref: '#/components/schemas/ReminderCollection' })
    expect(document.paths['/api/v1/reminders/{reminderId}/history'].get.responses['200'].content?.['application/json']?.schema).toEqual({ $ref: '#/components/schemas/ReminderHistoryCollection' })
    expect(document.paths).not.toHaveProperty('/api/v1/reminders/{reminderId}/notifications')
  })

  it('documents the authenticated binary photo response and demo session contract', async () => {
    const app = await createHttpApp()
    apps.push(app)

    const document = (await app.inject({ method: 'GET', url: '/documentation/json' })).json() as {
      paths: Record<string, Record<string, OpenApiOperation>>
      components: { schemas: Record<string, { required?: string[] }> }
    }
    const photoResponse = document.paths['/api/v1/pets/{petId}/photo'].get?.responses['200']

    expect(photoResponse?.content?.['image/jpeg']?.schema).toEqual({ type: 'string', format: 'binary' })
    expect(photoResponse?.content?.['image/png']?.schema).toEqual({ type: 'string', format: 'binary' })
    expect(photoResponse?.content?.['image/webp']?.schema).toEqual({ type: 'string', format: 'binary' })
    expect(document.components.schemas.DemoSessionResponse.required).toEqual(['account', 'token', 'tokenExpiresAt'])
  })
})
