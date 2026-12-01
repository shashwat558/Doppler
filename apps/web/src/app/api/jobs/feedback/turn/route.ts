import {
  completeTurnFeedback,
  failTurnFeedback,
  getTurnFeedback,
  getTurnFeedbackInput,
  markTurnFeedbackProcessing,
} from '@avela/db'
import { Receiver } from '@upstash/qstash'
import { timingSafeEqual } from 'node:crypto'
import { NextResponse } from 'next/server'
import { z } from 'zod'

import { buildTurnFeedbackAdapter } from '@/lib/feedback/adapter'
import { readFeedbackEnvironment } from '@/lib/feedback/config'

export const runtime = 'nodejs'

const jobSchema = z.object({ turnId: z.uuid() })

function constantTimeEqual(left: string, right: string) {
  const leftBytes = Buffer.from(left)
  const rightBytes = Buffer.from(right)
  return leftBytes.length === rightBytes.length && timingSafeEqual(leftBytes, rightBytes)
}

async function verifyJobRequest(request: Request, body: string) {
  const config = readFeedbackEnvironment()
  const signature = request.headers.get('upstash-signature')
  if (signature && config.QSTASH_CURRENT_SIGNING_KEY && config.QSTASH_NEXT_SIGNING_KEY) {
    const receiver = new Receiver({
      currentSigningKey: config.QSTASH_CURRENT_SIGNING_KEY,
      nextSigningKey: config.QSTASH_NEXT_SIGNING_KEY,
      devMode: false,
    })
    const expectedUrl = new URL('/api/jobs/feedback/turn', config.NEXT_PUBLIC_APP_URL).toString()
    await receiver.verify({ signature, body, url: expectedUrl })
    return true
  }
  if (config.NODE_ENV === 'production') return false
  const authorization = request.headers.get('authorization')
  return constantTimeEqual(authorization ?? '', `Bearer ${config.FEEDBACK_JOB_SECRET}`)
}

export async function POST(request: Request) {
  const body = await request.text()
  try {
    if (!(await verifyJobRequest(request, body))) {
      return NextResponse.json({ error: 'Invalid job signature' }, { status: 401 })
    }
  } catch {
    return NextResponse.json({ error: 'Invalid job signature' }, { status: 401 })
  }

  let parsedBody: unknown
  try {
    parsedBody = JSON.parse(body)
  } catch {
    parsedBody = null
  }
  const job = jobSchema.safeParse(parsedBody)
  if (!job.success) {
    return NextResponse.json(
      { error: 'Invalid feedback job' },
      { status: 489, headers: { 'Upstash-NonRetryable-Error': 'true' } },
    )
  }

  try {
    const existing = await getTurnFeedback(job.data.turnId)
    if (!existing) {
      return NextResponse.json(
        { error: 'Feedback request not found' },
        { status: 489, headers: { 'Upstash-NonRetryable-Error': 'true' } },
      )
    }
    if (existing.status === 'ready') return NextResponse.json({ processed: true, duplicate: true })

    const claimed = await markTurnFeedbackProcessing(job.data.turnId)
    if (!claimed) return NextResponse.json({ processed: true, duplicate: true })
    const input = await getTurnFeedbackInput(job.data.turnId)
    if (!input) {
      return NextResponse.json(
        { error: 'Learner turn not found' },
        { status: 489, headers: { 'Upstash-NonRetryable-Error': 'true' } },
      )
    }
    const adapter = buildTurnFeedbackAdapter()
    const feedback = await adapter.generate(input)
    await completeTurnFeedback(job.data.turnId, feedback, adapter.model)
    return NextResponse.json({ processed: true })
  } catch (error) {
    await failTurnFeedback(job.data.turnId, 'generation_failed')
    console.error('Turn feedback generation failed', {
      turnId: job.data.turnId,
      error: error instanceof Error ? error.message : 'Unknown error',
    })
    return NextResponse.json({ error: 'Feedback generation failed' }, { status: 500 })
  }
}
