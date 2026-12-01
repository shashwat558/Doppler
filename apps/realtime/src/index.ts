import { readConfig } from './config.js'
import { buildServer } from './server.js'

const config = readConfig()
const server = buildServer(config)

const close = async (signal: NodeJS.Signals) => {
  server.log.info({ signal }, 'shutdown requested')
  await server.close()
  process.exit(0)
}

process.once('SIGINT', () => void close('SIGINT'))
process.once('SIGTERM', () => void close('SIGTERM'))

try {
  await server.listen({ host: config.REALTIME_HOST, port: config.REALTIME_PORT })
} catch (error) {
  server.log.error(error)
  process.exit(1)
}
