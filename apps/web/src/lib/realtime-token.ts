import type { Locale, ScenarioKind } from '@avela/contracts'
import { SignJWT } from 'jose'
import { z } from 'zod'

const realtimeEnvironmentSchema = z.object({
  REALTIME_TOKEN_SECRET: z.string().min(32),
  REALTIME_PUBLIC_URL: z.url().optional(),
  NEXT_PUBLIC_APP_URL: z.url(),
})

export const REALTIME_TOKEN_ISSUER = 'avela-web'
export const REALTIME_TOKEN_AUDIENCE = 'avela-realtime'
export const REALTIME_TOKEN_TTL_SECONDS = 120

interface RealtimeTokenInput {
  userId: string
  clerkId: string
  sessionId: string
  locale: Locale
  scenario: ScenarioKind
  customTopic?: string
}

type RealtimeEnvironment = Record<string, string | undefined>

export function readRealtimeEnvironment(environment: RealtimeEnvironment = process.env) {
  return realtimeEnvironmentSchema.parse(environment)
}

export function resolveRealtimeWebsocketUrl(environment: RealtimeEnvironment = process.env) {
  const config = readRealtimeEnvironment(environment)
  if (config.REALTIME_PUBLIC_URL) return config.REALTIME_PUBLIC_URL

  const appUrl = new URL(config.NEXT_PUBLIC_APP_URL)
  appUrl.protocol = appUrl.protocol === 'https:' ? 'wss:' : 'ws:'
  appUrl.pathname = '/realtime'
  appUrl.search = ''
  appUrl.hash = ''
  return appUrl.toString()
}

export async function createRealtimeToken(
  input: RealtimeTokenInput,
  environment: RealtimeEnvironment = process.env,
) {
  const config = readRealtimeEnvironment(environment)
  const now = Math.floor(Date.now() / 1000)
  const expiresAt = now + REALTIME_TOKEN_TTL_SECONDS
  const secret = new TextEncoder().encode(config.REALTIME_TOKEN_SECRET)
  const token = await new SignJWT({
    clerkId: input.clerkId,
    sessionId: input.sessionId,
    locale: input.locale,
    scenario: input.scenario,
    ...(input.customTopic ? { customTopic: input.customTopic } : {}),
  })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setSubject(input.userId)
    .setIssuer(REALTIME_TOKEN_ISSUER)
    .setAudience(REALTIME_TOKEN_AUDIENCE)
    .setJti(crypto.randomUUID())
    .setIssuedAt(now)
    .setExpirationTime(expiresAt)
    .sign(secret)

  return { token, expiresAt: new Date(expiresAt * 1000) }
}
