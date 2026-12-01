import type { HealthResponse } from '@avela/contracts'
import Fastify, { LogController } from 'fastify'

import type { RealtimeConfig } from './config.js'

export function buildServer(config: RealtimeConfig) {
  const server = Fastify({
    logger: config.NODE_ENV === 'test' ? false : { level: config.LOG_LEVEL },
    logController: new LogController({ disableRequestLogging: true }),
    requestIdHeader: 'x-request-id',
  })

  server.get('/health', async (_request, reply) => {
    const response: HealthResponse = {
      status: 'ok',
      service: 'realtime',
      version: process.env.APP_VERSION ?? 'development',
    }
    return reply.header('Cache-Control', 'no-store').send(response)
  })

  server.get('/ready', async (_request, reply) => {
    return reply.header('Cache-Control', 'no-store').send({ ready: true })
  })

  return server
}
