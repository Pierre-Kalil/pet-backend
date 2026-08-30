import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'

import { describe, expect, it } from 'vitest'

const repositoryRoot = resolve(import.meta.dirname, '../..')

describe('deployment runbook', () => {
  it('documents every actionable workflow state and its next action', async () => {
    const runbook = await readFile(resolve(repositoryRoot, 'docs/deployment.md'), 'utf8')
    const states = [
      'Validação pendente',
      'Validação aprovada',
      'Validação falha',
      'Homologação concluída',
      'Aguardando aprovação',
      'Publicação em andamento',
      'Publicação concluída',
      'Publicação falha',
    ]

    for (const state of states) {
      expect(runbook).toContain(state)
    }

    expect(runbook).toContain('curl --fail --silent --show-error')
    expect(runbook).toContain('/api/v1/health')
    expect(runbook).toContain('Os secrets não foram configurados')
  })

  it('keeps operational secrets out of the tracked runbook', async () => {
    const runbook = await readFile(resolve(repositoryRoot, 'docs/deployment.md'), 'utf8')

    expect(runbook).not.toMatch(/(ghp_|github_pat_|BEGIN .* PRIVATE KEY|password=|token=)/iu)
    expect(runbook).toContain('SSH_PRIVATE_KEY')
    expect(runbook).toContain('known_hosts')
    expect(runbook).toContain('Nunca cole chaves, tokens')
  })
})
