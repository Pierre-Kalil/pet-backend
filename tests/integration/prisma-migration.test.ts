import { execFile } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { promisify } from 'node:util'

import { afterEach, describe, expect, it } from 'vitest'

import { createPrismaClient } from '../../src/infra/persistence/prisma-client.js'

const execFileAsync = promisify(execFile)
const temporaryDirectories: string[] = []

afterEach(async () => {
  await Promise.all(temporaryDirectories.splice(0).map(async (directory) => rm(directory, { force: true, recursive: true })))
})

describe('Prisma migrations', () => {
  it('applies the initial schema to a temporary SQLite database', async () => {
    const directory = await mkdtemp(resolve(tmpdir(), 'meupet-prisma-'))
    temporaryDirectories.push(directory)
    const databaseUrl = `file:${resolve(directory, 'test.db')}`
    const prismaCli = resolve(process.cwd(), 'node_modules/prisma/build/index.js')

    await execFileAsync(process.execPath, [prismaCli, 'migrate', 'deploy', '--schema', 'prisma/schema.prisma'], {
      cwd: process.cwd(),
      env: { ...process.env, DATABASE_URL: databaseUrl },
    })

    const prisma = createPrismaClient(databaseUrl)
    await expect(prisma.backendMetadata.create({ data: {} })).resolves.toMatchObject({ id: 'local' })
    const account = await prisma.account.create({ data: { email: 'tutor@example.com', name: 'Tutor', passwordHash: 'hash' } })
    await prisma.session.create({ data: { accountId: account.id, accessTokenHash: 'access-hash', accessTokenExpiresAt: new Date('2026-08-08T10:15:00.000Z'), refreshTokenHash: 'refresh-hash', refreshTokenExpiresAt: new Date('2026-09-07T10:00:00.000Z') } })
    await expect(prisma.account.create({ data: { email: account.email, name: 'Duplicada', passwordHash: 'hash' } })).rejects.toThrow()
    await prisma.account.delete({ where: { id: account.id } })
    await expect(prisma.session.count()).resolves.toBe(0)
    await prisma.$disconnect()
  })
})
