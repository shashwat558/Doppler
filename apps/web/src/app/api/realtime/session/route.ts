import { localeSchema, practiceSessionRequestSchema } from '@avela/contracts'
import { createPracticeSession, DailyPracticeLimitError, ensureApplicationUser } from '@avela/db'
import { auth } from '@clerk/nextjs/server'
import { type NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'

import { createRealtimeToken, resolveRealtimeWebsocketUrl } from '@/lib/realtime-token'

export const runtime = 'nodejs'

const idempotencyKeySchema = z.uuid()
const dailySessionLimitSchema = z.coerce.number().int().min(1).max(20).default(1)
const dailyResetOffsetSchema = z.coerce.number().int().min(-720).max(840).default(330)

export async function POST(request: NextRequest) {
  try {
    const { userId: clerkId } = await auth()
    if (!clerkId) return NextResponse.json({ error: 'Authentication required' }, { status: 401 })

    const idempotencyKey = idempotencyKeySchema.safeParse(request.headers.get('idempotency-key'))
    if (!idempotencyKey.success) {
      return NextResponse.json(
        { error: 'A valid Idempotency-Key header is required' },
        { status: 400 },
      )
    }

    const body = practiceSessionRequestSchema.safeParse(await request.json())
    if (!body.success) {
      return NextResponse.json(
        { error: 'Invalid practice session', issues: z.flattenError(body.error).fieldErrors },
        { status: 400 },
      )
    }

    const locale = localeSchema.parse(body.data.locale)
    const user = await ensureApplicationUser({ clerkId, locale })
    const session = await createPracticeSession(
      {
        userId: user.id,
        idempotencyKey: idempotencyKey.data,
        scenario: body.data.scenario,
        customTopic: body.data.customTopic,
        locale,
      },
      {
        maxSessions: dailySessionLimitSchema.parse(process.env.FREE_DAILY_SESSION_LIMIT),
        resetUtcOffsetMinutes: dailyResetOffsetSchema.parse(
          process.env.FREE_DAILY_RESET_UTC_OFFSET_MINUTES,
        ),
      },
    )
    const { token, expiresAt } = await createRealtimeToken({
      userId: user.id,
      clerkId,
      sessionId: session.id,
      locale,
      scenario: body.data.scenario,
      customTopic: body.data.customTopic,
    })

    return NextResponse.json(
      {
        sessionId: session.id,
        token,
        websocketUrl: resolveRealtimeWebsocketUrl(),
        expiresAt: expiresAt.toISOString(),
      },
      { headers: { 'Cache-Control': 'no-store' } },
    )
  } catch (error) {
    if (error instanceof DailyPracticeLimitError) {
      return NextResponse.json(
        { error: 'Daily practice limit reached', code: 'daily_limit', resetAt: error.resetAt },
        { status: 429, headers: { 'Cache-Control': 'no-store' } },
      )
    }
    console.error('Realtime session creation failed', {
      error: error instanceof Error ? error.message : 'Unknown error',
    })
    return NextResponse.json({ error: 'Unable to start practice right now' }, { status: 500 })
  }
}
