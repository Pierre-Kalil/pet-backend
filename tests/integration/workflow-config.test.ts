import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const repositoryRoot = resolve(import.meta.dirname, '../..')
const readWorkflow = (name: string): string => readFileSync(resolve(repositoryRoot, '.github/workflows', name), 'utf8')

describe('GitHub Actions workflow configuration', () => {
  it('validates the API and Docker image for pull requests and main', () => {
    const workflow = readWorkflow('ci.yml')

    expect(workflow).toMatch(/pull_request:/u)
    expect(workflow).toMatch(/push:\s+branches:\s+- main/u)
    expect(workflow).toMatch(/contents:\s+read/u)
    expect(workflow).toMatch(/run: npm ci/u)
    expect(workflow).toMatch(/run: npm run build/u)
    expect(workflow).toMatch(/run: npm test/u)
    expect(workflow).toMatch(/docker build/u)
    expect(workflow).toMatch(/if: always\(\)/u)
  })

  it('publishes only SHA-tagged GHCR images with a digest summary', () => {
    const workflow = readWorkflow('deploy.yml')

    expect(workflow).toMatch(/push:\s+branches:\s+- main/u)
    expect(workflow).toMatch(/workflow_dispatch:/u)
    expect(workflow).toMatch(/contents:\s+read/u)
    expect(workflow).toMatch(/packages:\s+write/u)
    expect(workflow).toMatch(/value=sha-/u)
    expect(workflow).toMatch(/latest=false/u)
    expect(workflow).toMatch(/steps\.build\.outputs\.digest/u)
    expect(workflow).toMatch(/GITHUB_STEP_SUMMARY/u)
    expect(workflow).not.toMatch(/continue-on-error:\s*true/u)
  })

  it('gates manual promotion on a validated SHA and production environment', () => {
    const workflow = readWorkflow('deploy.yml')

    expect(workflow).toMatch(/validate-target:/u)
    expect(workflow).toMatch(/check-runs/u)
    expect(workflow).toMatch(/status == "completed" and .conclusion == "success"/u)
    expect(workflow).toMatch(/docker manifest inspect/u)
    expect(workflow).toMatch(/deploy-production:/u)
    expect(workflow).toMatch(/environment:\s*\{ name: production \}/u)
    expect(workflow).toMatch(/group: deploy-production/u)
    expect(workflow).toMatch(/PRODUCTION_SSH_PRIVATE_KEY/u)
    expect(workflow).toMatch(/GITHUB_ACTOR/u)
  })
})
