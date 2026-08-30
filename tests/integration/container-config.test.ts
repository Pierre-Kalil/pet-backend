import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'

import { describe, expect, it } from 'vitest'

const repositoryRoot = resolve(import.meta.dirname, '../..')

const readRepositoryFile = async (fileName: string): Promise<string> => readFile(resolve(repositoryRoot, fileName), 'utf8')

describe('container deployment configuration', () => {
  it('builds and starts the production artifact with Prisma migrations', async () => {
    const dockerfile = await readRepositoryFile('Dockerfile')

    expect(dockerfile).toContain('FROM node:20-bookworm-slim AS dependencies')
    expect(dockerfile).toContain('RUN npm ci')
    expect(dockerfile).toContain('RUN npm run db:generate')
    expect(dockerfile).toContain('RUN npm run build')
    expect(dockerfile).toContain('CMD ["npm", "run", "start"]')
    expect(dockerfile).toContain('USER node')
  })

  it('does not copy secrets or development artifacts into the image context', async () => {
    const dockerignore = await readRepositoryFile('.dockerignore')

    expect(dockerignore).toContain('.env')
    expect(dockerignore).toContain('node_modules')
    expect(dockerignore).toContain('tests')
    expect(dockerignore).toContain('tasks')
  })

  it('keeps API ports private and requires an explicit image reference', async () => {
    const compose = await readRepositoryFile('compose.yaml')

    expect(compose).toContain('image: ${IMAGE_REFERENCE:?IMAGE_REFERENCE must identify an immutable image}')
    expect(compose).toContain('DATABASE_URL: file:/app/data/meupet.db')
    expect(compose).toContain('MEDIA_DIRECTORY: /app/data/media')
    expect(compose).toContain('healthcheck:')
    expect(compose).not.toMatch(/^\s+ports:/mu)
  })

  it('assigns separate persistent resources and environment files', async () => {
    const staging = await readRepositoryFile('compose.staging.yaml')
    const production = await readRepositoryFile('compose.production.yaml')

    expect(staging).toContain('/etc/meupet/staging.env')
    expect(production).toContain('/etc/meupet/production.env')
    expect(staging).toContain('meupet_staging_data')
    expect(staging).toContain('meupet_staging_media')
    expect(production).toContain('meupet_production_data')
    expect(production).toContain('meupet_production_media')
    expect(staging).toContain('meupet_staging_network')
    expect(production).toContain('meupet_production_network')
  })
})
