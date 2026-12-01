// @vitest-environment node

import { decodeJwt, jwtVerify } from 'jose'
import { describe, expect, it } from 'vitest'

import {
  createRealtimeToken,
  REALTIME_TOKEN_AUDIENCE,
  REALTIME_TOKEN_ISSUER,
  resolveRealtimeWebsocketUrl,
} from './realtime-token'

const environment = {
  REALTIME_TOKEN_SECRET: 'test-secret-with-at-least-thirty-two-characters',
  NEXT_PUBLIC_APP_URL: 'https://speak.example.test',
}

describe('realtime session tokens', () => {
  it('signs a short-lived session-scoped token', async () => {
    const sessionId = crypto.randomUUID()
    const userId = crypto.randomUUID()
    const { token, expiresAt } = await createRealtimeToken(
      {
        sessionId,
        userId,
        clerkId: 'user_test',
        locale: 'en',
        scenario: 'work_meeting',
      },
      environment,
    )
    const verified = await jwtVerify(
      token,
      new TextEncoder().encode(environment.REALTIME_TOKEN_SECRET),
      { issuer: REALTIME_TOKEN_ISSUER, audience: REALTIME_TOKEN_AUDIENCE },
    )

    expect(verified.payload).toMatchObject({ sub: userId, sessionId, clerkId: 'user_test' })
    expect(expiresAt.getTime() - Date.now()).toBeLessThanOrEqual(120_000)
    expect(decodeJwt(token).jti).toBeTypeOf('string')
  })

  it('uses the same-origin websocket endpoint by default', () => {
    expect(resolveRealtimeWebsocketUrl(environment)).toBe('wss://speak.example.test/realtime')
  })

  it('rejects secrets that are too short', async () => {
    await expect(
      createRealtimeToken(
        {
          sessionId: crypto.randomUUID(),
          userId: crypto.randomUUID(),
          clerkId: 'user_test',
          locale: 'en',
          scenario: 'work_meeting',
        },
        { ...environment, REALTIME_TOKEN_SECRET: 'short' },
      ),
    ).rejects.toThrow()
  })
})
