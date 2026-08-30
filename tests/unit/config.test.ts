import { describe, expect, it } from 'vitest'

import { createServerConfig } from '../../src/interfaces/http/config.js'

describe('createServerConfig', () => {
  it('builds local defaults without accessing the file system', () => {
    const config = createServerConfig({ host: '127.0.0.1', workingDirectory: '/tmp/meupet' })

    expect(config).toEqual({
      appVersion: 'local-development',
      databaseUrl: 'file:/tmp/meupet/data/meupet.db',
      host: '127.0.0.1',
      mediaDirectory: '/tmp/meupet/data/media',
      port: 3000,
    })
  })

  it('uses a configured version in local environments', () => {
    const config = createServerConfig({ appVersion: 'abc123', workingDirectory: '/tmp/meupet' })

    expect(config.appVersion).toBe('abc123')
  })

  it('requires a version in deployed environments', () => {
    expect(() => createServerConfig({ nodeEnvironment: 'production', workingDirectory: '/tmp/meupet' })).toThrow('APP_VERSION é obrigatório')
  })

  it('rejects unsafe version values', () => {
    expect(() => createServerConfig({ appVersion: 'version\nsecret', workingDirectory: '/tmp/meupet' })).toThrow('APP_VERSION deve ser')
  })
})
