import { execFile } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { promisify } from 'node:util'

import { afterEach, describe, expect, it } from 'vitest'

const execFileAsync = promisify(execFile)
const temporaryDirectories: string[] = []
const SERVER_START_TIMEOUT_MS = 10_000
const SERVER_RETRY_INTERVAL_MS = 100

type ApiResponse = {
  json: <T>() => Promise<T>
  response: Response
}

const getAvailablePort = async (): Promise<number> => new Promise((resolvePort, reject) => {
  const server = createServer()
  server.once('error', reject)
  server.listen(0, '127.0.0.1', () => {
    const address = server.address()
    if (address === null || typeof address === 'string') {
      reject(new Error('Não foi possível reservar uma porta local.'))
      return
    }
    server.close((error) => error === undefined ? resolvePort(address.port) : reject(error))
  })
})

const wait = async (milliseconds: number): Promise<void> => new Promise((resolveWait) => setTimeout(resolveWait, milliseconds))

const waitForServer = async (baseUrl: string): Promise<void> => {
  const deadline = Date.now() + SERVER_START_TIMEOUT_MS
  while (Date.now() < deadline) {
    try {
      if ((await fetch(`${baseUrl}/api/v1/health`)).ok) return
    } catch {
      // The child process is still starting.
    }
    await wait(SERVER_RETRY_INTERVAL_MS)
  }
  throw new Error('O processo HTTP local não iniciou no prazo esperado.')
}

const request = async ({ baseUrl, body, method, path, token }: { baseUrl: string; body?: unknown; method: string; path: string; token?: string }): Promise<ApiResponse> => {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: { ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...(token === undefined ? {} : { authorization: `Bearer ${token}` }) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
  return { response, json: async <T>() => response.json() as Promise<T> }
}

afterEach(async () => {
  await Promise.all(temporaryDirectories.splice(0).map(async (directory) => rm(directory, { force: true, recursive: true })))
})

describe('local HTTP process', () => {
  it('completes the primary, demo, telemetry, OpenAPI, and deletion journeys without logging sensitive input', async () => {
    const directory = await mkdtemp(resolve(tmpdir(), 'meupet-e2e-'))
    temporaryDirectories.push(directory)
    const databaseUrl = `file:${resolve(directory, 'test.db')}`
    const prismaCli = resolve(process.cwd(), 'node_modules/prisma/build/index.js')
    await execFileAsync(process.execPath, [prismaCli, 'migrate', 'deploy', '--schema', 'prisma/schema.prisma'], { cwd: process.cwd(), env: { ...process.env, DATABASE_URL: databaseUrl } })
    const port = await getAvailablePort()
    const baseUrl = `http://127.0.0.1:${port}`
    const child = await import('node:child_process').then(({ spawn }) => spawn(process.execPath, [resolve(process.cwd(), 'node_modules/tsx/dist/cli.mjs'), 'src/main.ts'], {
      cwd: process.cwd(),
      env: { ...process.env, DATABASE_URL: databaseUrl, MEDIA_DIRECTORY: resolve(directory, 'media'), PORT: String(port) },
      stdio: ['ignore', 'pipe', 'pipe'],
    }))
    let logs = ''
    child.stdout?.on('data', (chunk: Buffer) => { logs += chunk.toString() })
    child.stderr?.on('data', (chunk: Buffer) => { logs += chunk.toString() })

    try {
      await waitForServer(baseUrl)
      const document = await request({ baseUrl, method: 'GET', path: '/documentation/json' })
      const ui = await request({ baseUrl, method: 'GET', path: '/documentation/' })
      const openApi = await document.json<{ paths: Record<string, { delete?: { responses: Record<string, unknown> } }> }>()
      expect(document.response.status).toBe(200)
      expect(ui.response.status).toBe(200)
      expect(await ui.response.text()).toContain('Swagger UI')
      expect(Object.keys(openApi.paths)).toEqual(expect.arrayContaining(['/api/v1/auth/demo', '/api/v1/demo/reset', '/api/v1/telemetry/summary', '/api/v1/account/onboarding/viewed', '/api/v1/account']))
      expect(openApi.paths['/api/v1/account'].delete?.responses).toHaveProperty('200')

      const demo = await request({ baseUrl, method: 'POST', path: '/api/v1/auth/demo' })
      const demoSession = await demo.json<{ token: string }>()
      expect(demo.response.status).toBe(201)
      expect((await request({ baseUrl, method: 'POST', path: '/api/v1/demo/reset', token: demoSession.token })).response.status).toBe(200)
      expect((await request({ baseUrl, method: 'GET', path: '/api/v1/telemetry/summary', token: demoSession.token })).response.status).toBe(403)
      const demoReminders = await request({ baseUrl, method: 'GET', path: '/api/v1/reminders?sourceType=MEDICATION', token: demoSession.token })
      const reminders = await demoReminders.json<Array<{ id: string }>>()
      expect(reminders).toHaveLength(1)
      expect((await request({ baseUrl, method: 'GET', path: `/api/v1/reminders/${reminders[0].id}/history`, token: demoSession.token })).response.status).toBe(200)

      const registration = await request({ baseUrl, method: 'POST', path: '/api/v1/auth/register', body: { email: 'private@example.test', name: 'Tutor privado', password: 'not-logged-password' } })
      const session = await registration.json<{ accessToken: string }>()
      expect(registration.response.status).toBe(201)
      expect((await request({ baseUrl, method: 'POST', path: '/api/v1/account/onboarding/viewed', token: session.accessToken })).response.status).toBe(204)
      expect((await request({ baseUrl, method: 'PATCH', path: '/api/v1/account/consent', token: session.accessToken, body: { telemetryConsent: true } })).response.status).toBe(200)
      expect((await request({ baseUrl, method: 'POST', path: '/api/v1/account/onboarding/complete', token: session.accessToken })).response.status).toBe(200)
      const pet = await request({ baseUrl, method: 'POST', path: '/api/v1/pets', token: session.accessToken, body: { name: 'Luna', species: 'DOG' } })
      const petBody = await pet.json<{ id: string }>()
      const reminder = await request({ baseUrl, method: 'POST', path: '/api/v1/reminders', token: session.accessToken, body: { petId: petBody.id, sourceType: 'CUSTOM', subject: 'never-log-reminder', triggerAt: '2030-01-01T09:00:00.000Z', recurrence: 'ONCE' } })
      expect(reminder.response.status).toBe(201)
      expect((await request({ baseUrl, method: 'GET', path: '/api/v1/telemetry/summary', token: session.accessToken })).response.status).toBe(200)
      const deletion = await request({ baseUrl, method: 'DELETE', path: '/api/v1/account', token: session.accessToken, body: { confirmation: 'DELETE' } })
      expect(deletion.response.status).toBe(200)
      await expect(deletion.json()).resolves.toEqual({ message: 'Conta e dados associados excluídos.' })
      expect((await request({ baseUrl, method: 'GET', path: '/api/v1/auth/me', token: session.accessToken })).response.status).toBe(401)
      await wait(SERVER_RETRY_INTERVAL_MS)
      expect(logs).toContain('"level"')
      expect(logs).not.toContain('private@example.test')
      expect(logs).not.toContain('not-logged-password')
      expect(logs).not.toContain('never-log-reminder')
      expect(logs).not.toContain(session.accessToken)
    } finally {
      child.kill('SIGTERM')
      await new Promise<void>((resolveExit) => child.once('exit', () => resolveExit()))
    }
  })
})
