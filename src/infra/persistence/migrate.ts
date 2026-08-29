import { execFile } from 'node:child_process'
import { mkdir } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { promisify } from 'node:util'

import { createServerConfig } from '../../interfaces/http/config.js'

const execFileAsync = promisify(execFile)
const migrationCommands = ['deploy', 'dev'] as const

type MigrationCommand = (typeof migrationCommands)[number]

const resolveMigrationCommand = (value: string | undefined): MigrationCommand => {
  if (value === 'dev') {
    return 'dev'
  }

  return 'deploy'
}

const resolveDatabaseDirectory = (databaseUrl: string): string => {
  if (!databaseUrl.startsWith('file:')) {
    throw new Error('DATABASE_URL deve apontar para um arquivo SQLite local.')
  }

  const databasePath = databaseUrl.slice('file:'.length)
  if (databasePath.startsWith('/')) {
    return dirname(databasePath)
  }

  return resolve(process.cwd(), 'prisma', dirname(databasePath))
}

const runMigrations = async (): Promise<void> => {
  const config = createServerConfig()
  const command = resolveMigrationCommand(process.argv[2])
  await mkdir(resolveDatabaseDirectory(config.databaseUrl), { recursive: true })

  await execFileAsync(
    process.execPath,
    [resolve(process.cwd(), 'node_modules/prisma/build/index.js'), 'migrate', command, '--schema', 'prisma/schema.prisma'],
    { env: { ...process.env, DATABASE_URL: config.databaseUrl } },
  )
}

void runMigrations().catch((error: unknown) => {
  process.stderr.write('Falha ao aplicar migracoes locais. Verifique a configuracao e tente novamente.\n')
  process.exitCode = 1
})
