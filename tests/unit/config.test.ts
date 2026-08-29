import { describe, expect, it } from 'vitest'

import { createServerConfig } from '../../src/interfaces/http/config.js'

describe('createServerConfig', () => {
  it('builds local defaults without accessing the file system', () => {
    const config = createServerConfig({ workingDirectory: '/tmp/meupet' })

    expect(config).toEqual({
      databaseUrl: 'file:/tmp/meupet/data/meupet.db',
      host: '127.0.0.1',
      mediaDirectory: '/tmp/meupet/data/media',
      port: 3000,
    })
  })
})
