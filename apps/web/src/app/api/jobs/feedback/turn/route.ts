import {
  completeTurnFeedback,
  failTurnFeedback,
  getTurnFeedback,
  getTurnFeedbackInput,
  markTurnFeedbackProcessing,
} from '@avela/db'
import { NextResponse } from 'next/server'
import { z } from 'zod'

import { buildTurnFeedbackAdapter } from '@/lib/feedback/adapter'
import { verifyFeedbackJobRequest } from '@/lib/feedback/job-auth'

export const runtime = 'nodejs'

const jobSchema = z.object({ turnId: z.uuid() })

export async function POST(request: Request) {
  const body = await request.text()
  let claimed = false
  try {
    if (!(await verifyFeedbackJobRequest(request, body, '/api/jobs/feedback/turn'))) {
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

    const input = await getTurnFeedbackInput(job.data.turnId)
    if (!input) {
      return NextResponse.json(
        { error: 'Learner turn not found' },
        { status: 489, headers: { 'Upstash-NonRetryable-Error': 'true' } },
      )
    }
    const processing = await markTurnFeedbackProcessing(job.data.turnId)
    if (!processing) return NextResponse.json({ processed: true, duplicate: true })
    claimed = true
    const adapter = buildTurnFeedbackAdapter()
    const feedback = await adapter.generate(input)
    await completeTurnFeedback(job.data.turnId, feedback, adapter.model)
    return NextResponse.json({ processed: true })
  } catch (error) {
    if (claimed) await failTurnFeedback(job.data.turnId, 'generation_failed')
    console.error('Turn feedback generation failed', {
      turnId: job.data.turnId,
      error: error instanceof Error ? error.message : 'Unknown error',
    })
    return NextResponse.json({ error: 'Feedback generation failed' }, { status: 500 })
  }
}
