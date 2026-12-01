import { describe, expect, it } from 'vitest'

import { readConfig } from './config.js'
import { buildServer } from './server.js'

describe('realtime service foundation', () => {
  it('returns a versioned health contract', async () => {
    const server = buildServer(readConfig({ NODE_ENV: 'test' }))
    const response = await server.inject({ method: 'GET', url: '/health' })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({ status: 'ok', service: 'realtime' })
    await server.close()
  })

  it('rejects invalid ports', () => {
    expect(() => readConfig({ REALTIME_PORT: '70000' })).toThrow()
  })
})
