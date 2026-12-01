import type { HealthResponse } from '@avela/contracts'

export function GET() {
  const body: HealthResponse = {
    status: 'ok',
    service: 'web',
    version: process.env.APP_VERSION ?? 'development',
  }

  return Response.json(body, {
    headers: { 'Cache-Control': 'no-store' },
  })
}
