import { realtimeTokenClaimsSchema, type RealtimeTokenClaims } from '@avela/contracts'
import { jwtVerify } from 'jose'

export const REALTIME_TOKEN_ISSUER = 'avela-web'
export const REALTIME_TOKEN_AUDIENCE = 'avela-realtime'

export async function verifyRealtimeToken(
  token: string,
  secretValue: string,
): Promise<RealtimeTokenClaims> {
  const secret = new TextEncoder().encode(secretValue)
  const { payload } = await jwtVerify(token, secret, {
    issuer: REALTIME_TOKEN_ISSUER,
    audience: REALTIME_TOKEN_AUDIENCE,
    algorithms: ['HS256'],
  })
  return realtimeTokenClaimsSchema.parse(payload)
}
