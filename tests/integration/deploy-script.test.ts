import { chmod, mkdtemp, mkdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { describe, expect, it } from 'vitest'

const execFileAsync = promisify(execFile)
const script = resolve(import.meta.dirname, '../../scripts/deploy')
const validSha = '0123456789abcdef0123456789abcdef01234567'

const makeFakeDocker = async (health = `{ "status":"ok", "version":"${validSha}" }`, failingCommand = '') => {
  const directory = await mkdtemp(join(tmpdir(), 'meupet-deploy-'))
  const logFile = join(directory, 'commands.log')
  const docker = join(directory, 'docker')
  await writeFile(docker, `#!/usr/bin/env bash\nprintf '%s\\n' "$*" >> "${logFile}"\nif [[ -n "${failingCommand}" && "$*" == *"${failingCommand}"* ]]; then exit 1; fi\nif [[ "$*" == *"exec -T api node"* ]]; then printf '%s' '${health}' ; fi\n`)
  await chmod(docker, 0o755)
  await mkdir(join(directory, 'release'), { recursive: true })
  return { directory, logFile }
}

describe('homologation deploy script', () => {
  it('rejects mutable or malformed image references before touching Docker', async () => {
    const fake = await makeFakeDocker()
    await expect(execFileAsync(script, ['staging', 'ghcr.io/acme/meupet:latest'], { env: { ...process.env, PATH: `${fake.directory}:${process.env.PATH}`, MEUPET_DEPLOY_ROOT: join(fake.directory, 'release') } })).rejects.toThrow()
  })

  it('pulls, migrates, updates Compose and verifies the requested SHA', async () => {
    const fake = await makeFakeDocker()
    const result = await execFileAsync(script, ['staging', `ghcr.io/acme/meupet:sha-${validSha}`], { env: { ...process.env, PATH: `${fake.directory}:${process.env.PATH}`, MEUPET_DEPLOY_ROOT: join(fake.directory, 'release') } })
    expect(result.stdout).toContain('result=success')
    const commands = await (await import('node:fs/promises')).readFile(fake.logFile, 'utf8')
    expect(commands).toContain('pull api')
    expect(commands).toContain('run --rm api npm run db:migrate:deploy')
    expect(commands).toContain('up -d --wait')
    expect(commands).toContain('exec -T api node')
  })

  it('fails when health reports a different version', async () => {
    const fake = await makeFakeDocker('{"status":"ok","version":"other"}')
    await expect(execFileAsync(script, ['staging', `ghcr.io/acme/meupet:sha-${validSha}`], { env: { ...process.env, PATH: `${fake.directory}:${process.env.PATH}`, MEUPET_DEPLOY_ROOT: join(fake.directory, 'release') } })).rejects.toThrow(/health version differs/u)
  })
})
