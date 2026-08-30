import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'

import { describe, expect, it } from 'vitest'

const repositoryRoot = resolve(import.meta.dirname, '../..')

const readRepositoryFile = async (fileName: string): Promise<string> => readFile(resolve(repositoryRoot, fileName), 'utf8')

describe('HTTPS proxy deployment configuration', () => {
  it('routes both public domains to the private API service', async () => {
    const caddyfile = await readRepositoryFile('infra/caddy/Caddyfile')

    expect(caddyfile).toContain('{$MEUPET_STAGING_DOMAIN}')
    expect(caddyfile).toContain('{$MEUPET_PRODUCTION_DOMAIN}')
    expect(caddyfile.match(/reverse_proxy api:3000/g)).toHaveLength(2)
    expect(caddyfile).not.toContain('http://')
  })

  it('publishes only Caddy and attaches it to both isolated networks', async () => {
    const compose = await readRepositoryFile('infra/caddy/compose.yaml')

    expect(compose).toContain('"80:80"')
    expect(compose).toContain('"443:443"')
    expect(compose).toContain('meupet_staging_network')
    expect(compose).toContain('meupet_production_network')
    expect(compose).toContain('external: true')
    expect(compose).not.toMatch(/api:\s*[\s\S]*?ports:/u)
  })

  it('keeps credentials and domains outside tracked runtime configuration', async () => {
    const example = await readRepositoryFile('infra/caddy/caddy.env.example')
    const caddyfile = await readRepositoryFile('infra/caddy/Caddyfile')

    expect(example).not.toMatch(/token|password|secret|private.key/iu)
    expect(caddyfile).not.toMatch(/(ghp_|github_pat_|BEGIN .* PRIVATE KEY)/u)
    expect(caddyfile).toContain('MEUPET_STAGING_DOMAIN')
  })
})
