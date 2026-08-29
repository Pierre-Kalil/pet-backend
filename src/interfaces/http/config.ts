import 'dotenv/config'

import { resolve } from 'node:path'

export type ServerConfig = {
  databaseUrl: string
  host: string
  mediaDirectory: string
  port: number
}

const DEFAULT_PORT = 3000

export const createServerConfig = ({
  databaseUrl,
  host = process.env.HOST,
  mediaDirectory = process.env.MEDIA_DIRECTORY,
  port = process.env.PORT,
  workingDirectory = process.cwd(),
}: {
  databaseUrl?: string
  host?: string
  mediaDirectory?: string
  port?: string
  workingDirectory?: string
} = {}): ServerConfig => ({
  databaseUrl: databaseUrl ?? (workingDirectory === process.cwd() ? process.env.DATABASE_URL : undefined) ?? `file:${resolve(workingDirectory, 'data/meupet.db')}`,
  host: host ?? '127.0.0.1',
  mediaDirectory: resolve(workingDirectory, mediaDirectory ?? 'data/media'),
  port: parsePort(port),
})

const parsePort = (value: string | undefined): number => {
  if (value === undefined) {
    return DEFAULT_PORT
  }

  const port = Number(value)
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error('PORT deve ser um número inteiro entre 1 e 65535.')
  }

  return port
}
