import { afterEach, describe, expect, it, vi } from 'vitest'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'

import { SyncService } from '../../src/application/sync-service.js'
import { createHttpApp } from '../../src/interfaces/http/app.js'
import { syncMutationFixtures, syncMutationResultFixtures } from '../fixtures/contract-fixtures.js'

const apps: Array<Awaited<ReturnType<typeof createHttpApp>>> = []

afterEach(async () => {
  await Promise.all(apps.splice(0).map(async (app) => app.close()))
})

describe('sync contract publication', () => {
  it('accepts every canonical routine command through Fastify validation', async () => {
    const app = await createHttpApp()
    apps.push(app)

    for (const mutation of syncMutationFixtures) {
      const response = await app.inject({ method: 'POST', url: '/api/v1/sync/mutations', payload: { mutations: [mutation] } })
      expect(response.statusCode).toBe(401)
    }
  })

  it('uses the versioned JSON fixtures as the public command source and keeps their manifest hashes honest', async () => {
    const app = await createHttpApp()
    apps.push(app)
    const mutationFixtureText = await readFile('openapi/v1/fixtures/sync-mutations-v1.json', 'utf8')
    const changeFixtureText = await readFile('openapi/v1/fixtures/sync-changes-v1.json', 'utf8')
    const mutations = JSON.parse(mutationFixtureText) as { contractVersion: string; commands: Array<Record<string, unknown>>; results: unknown[] }
    const changes = JSON.parse(changeFixtureText) as { contractVersion: string; upserts: Array<Record<string, unknown>>; tombstone: Record<string, unknown> }
    const manifest = JSON.parse(await readFile('openapi/v1/fixtures/manifest.json', 'utf8')) as { contractVersion: string; algorithm: string; files: Record<string, string> }

    expect(mutations.contractVersion).toBe('1.1.0')
    expect(mutations.commands).toEqual(syncMutationFixtures.map(({ command }) => command))
    expect(mutations.results).toEqual(syncMutationResultFixtures)
    expect(changes.contractVersion).toBe('1.1.0')
    expect(changes.upserts).toHaveLength(4)
    expect(changes.upserts.every((change) => change.operation === 'UPSERT' && change.payloadVersion === 1 && change.payload.id !== undefined)).toBe(true)
    expect(changes.tombstone).toMatchObject({ operation: 'DELETE', payload: { tombstone: true } })
    expect(manifest).toMatchObject({ contractVersion: '1.1.0', algorithm: 'SHA-256' })
    expect(manifest.files['sync-mutations-v1.json']).toBe(createHash('sha256').update(mutationFixtureText).digest('hex'))
    expect(manifest.files['sync-changes-v1.json']).toBe(createHash('sha256').update(changeFixtureText).digest('hex'))

    await app.post<{ Body: unknown }>('/_contract/validate-mutation', { schema: { body: { $ref: 'SyncMutation#' } } }, async (request) => request.body)
    await app.post<{ Body: unknown }>('/_contract/validate-result', { schema: { body: { $ref: 'SyncMutationResult#' } } }, async (request) => request.body)
    await app.post<{ Body: unknown }>('/_contract/validate-change', { schema: { body: { $ref: 'SyncChange#' } } }, async (request) => request.body)
    const assertValid = async (url: string, value: unknown) => {
      const response = await app.inject({ method: 'POST', url, payload: value })
      expect(response.statusCode, `${url}: ${response.body}`).toBe(200)
    }
    for (const [index, command] of mutations.commands.entries()) {
      await assertValid('/_contract/validate-mutation', { installationId: 'fixture-reader', sequence: index + 1, operationId: `fixture-${index + 1}`, command })
    }
    for (const result of mutations.results) await assertValid('/_contract/validate-result', result)
    for (const [index, change] of changes.upserts.entries()) {
      await assertValid('/_contract/validate-change', { ...change, sequence: index + 1, occurredAt: (change.payload as { updatedAt: string }).updatedAt })
    }
    await assertValid('/_contract/validate-change', { ...changes.tombstone, sequence: changes.upserts.length + 1, occurredAt: (changes.tombstone.payload as { deletedAt: string }).deletedAt })

    for (const [index, command] of mutations.commands.entries()) {
      const response = await app.inject({ method: 'POST', url: '/api/v1/sync/mutations', payload: { mutations: [{ installationId: 'fixture-reader', sequence: index + 1, operationId: `fixture-${index + 1}`, command }] } })
      expect(response.statusCode).toBe(401)
    }
  })

  it('publishes sync schemas, responses and examples in documentation JSON', async () => {
    const app = await createHttpApp()
    apps.push(app)

    const document = (await app.inject({ method: 'GET', url: '/documentation/json' })).json() as {
      paths: Record<string, { post?: { responses: Record<string, unknown> }; get?: { responses: Record<string, unknown> } }>
      components: { schemas: Record<string, { example?: unknown; properties?: Record<string, { oneOf?: unknown[] }> }> }
    }

    expect(document.paths['/api/v1/sync/mutations'].post?.responses).toHaveProperty('200')
    expect(document.paths['/api/v1/sync/mutations'].post?.responses).toHaveProperty('422')
    expect(document.paths['/api/v1/sync/changes'].get?.responses).toHaveProperty('200')
    expect(document.components.schemas.SyncMutationRequest.example).toBeDefined()
    expect(document.components.schemas.SyncMutationResponse.example).toBeDefined()
    expect(document.components.schemas.SyncChangePage.example).toBeDefined()
  })

  it('keeps the versioned OpenAPI snapshot equal to the served document', async () => {
    const app = await createHttpApp()
    apps.push(app)

    const served = (await app.inject({ method: 'GET', url: '/documentation/json' })).json()
    const snapshot = JSON.parse(await readFile('openapi/v1/openapi.json', 'utf8')) as unknown

    expect(served).toEqual(snapshot)
    expect((snapshot as { info: { version: string } }).info.version).toBe('1.1.0')
  })

  it('returns a safe 500 when the mutation executor raises an unexpected error', async () => {
    const syncService = new SyncService(
      { execute: vi.fn(async () => { throw new Error('database password and payload must stay private') }) },
      { append: vi.fn(), list: vi.fn(), oldestSequence: vi.fn() },
    )
    const app = await createHttpApp({ syncService })
    apps.push(app)

    const demo = await app.inject({ method: 'POST', url: '/api/v1/auth/demo' })
    const { token } = demo.json() as { token: string }
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/sync/mutations',
      headers: { authorization: `Bearer ${token}` },
      payload: { mutations: [{ installationId: 'phone', sequence: 1, operationId: 'unexpected-op', command: { type: 'CREATE_ROUTINE_ACTIVITY', petId: '00000000-0000-4000-8000-000000000000', title: 'Banho' } }] },
    })

    expect(response.statusCode).toBe(500)
    expect(response.json()).toEqual({ code: 'INTERNAL_ERROR', message: 'Ocorreu um erro interno.' })
    expect(response.body).not.toContain('database password')
  })
})
