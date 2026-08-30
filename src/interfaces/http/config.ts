import 'dotenv/config'

import { resolve } from 'node:path'

export type ServerConfig = {
  appVersion: string
  databaseUrl: string
  host: string
  mediaDirectory: string
  port: number
}

const DEFAULT_PORT = 3000
const LOCAL_APP_VERSION = 'local-development'
const DEPLOYED_ENVIRONMENTS = new Set(['staging', 'production'])

export const createServerConfig = ({
  databaseUrl,
  host = process.env.HOST,
  mediaDirectory = process.env.MEDIA_DIRECTORY,
  port = process.env.PORT,
  appVersion = process.env.APP_VERSION,
  nodeEnvironment = process.env.NODE_ENV ?? 'development',
  workingDirectory = process.cwd(),
}: {
  appVersion?: string
  databaseUrl?: string
  host?: string
  mediaDirectory?: string
  nodeEnvironment?: string
  port?: string
  workingDirectory?: string
} = {}): ServerConfig => ({
  appVersion: parseAppVersion(appVersion, nodeEnvironment),
  databaseUrl: databaseUrl ?? (workingDirectory === process.cwd() ? process.env.DATABASE_URL : undefined) ?? `file:${resolve(workingDirectory, 'data/meupet.db')}`,
  host: host ?? '127.0.0.1',
  mediaDirectory: resolve(workingDirectory, mediaDirectory ?? 'data/media'),
  port: parsePort(port),
})

const parseAppVersion = (value: string | undefined, nodeEnvironment: string): string => {
  const normalizedValue = value?.trim()
  if (normalizedValue === undefined || normalizedValue.length === 0) {
    if (DEPLOYED_ENVIRONMENTS.has(nodeEnvironment)) {
      throw new Error('APP_VERSION é obrigatório em ambientes implantados.')
    }
    return LOCAL_APP_VERSION
  }

  if (normalizedValue.length > 128 || /[\u0000-\u001f\u007f]/u.test(normalizedValue)) {
    throw new Error('APP_VERSION deve ser um identificador curto sem caracteres de controle.')
  }

  return normalizedValue
}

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
