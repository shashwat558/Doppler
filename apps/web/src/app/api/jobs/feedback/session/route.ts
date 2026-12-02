import {
  completeSessionFeedback,
  failSessionFeedback,
  getSessionFeedback,
  getSessionFeedbackInput,
  markSessionFeedbackProcessing,
} from '@avela/db'
import { NextResponse } from 'next/server'
import { z } from 'zod'

import { verifyFeedbackJobRequest } from '@/lib/feedback/job-auth'
import { buildSessionFeedback } from '@/lib/feedback/session-summary'

export const runtime = 'nodejs'

const jobSchema = z.object({ sessionId: z.uuid() })

export async function POST(request: Request) {
  const body = await request.text()
  try {
    if (!(await verifyFeedbackJobRequest(request, body, '/api/jobs/feedback/session'))) {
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
      { error: 'Invalid session feedback job' },
      { status: 489, headers: { 'Upstash-NonRetryable-Error': 'true' } },
    )
  }

  let claimed = false
  try {
    const existing = await getSessionFeedback(job.data.sessionId)
    if (!existing) {
      return NextResponse.json(
        { error: 'Session feedback request not found' },
        { status: 489, headers: { 'Upstash-NonRetryable-Error': 'true' } },
      )
    }
    if (existing.status === 'ready') return NextResponse.json({ processed: true, duplicate: true })

    const input = await getSessionFeedbackInput(job.data.sessionId)
    if (!input || input.totalTurns === 0) {
      return NextResponse.json(
        { error: 'No learner turns found' },
        { status: 489, headers: { 'Upstash-NonRetryable-Error': 'true' } },
      )
    }
    if (input.feedback.length < input.totalTurns) {
      return NextResponse.json(
        { error: 'Turn feedback is still processing' },
        { status: 503, headers: { 'Retry-After': '3' } },
      )
    }

    const processing = await markSessionFeedbackProcessing(job.data.sessionId)
    if (!processing) return NextResponse.json({ processed: true, duplicate: true })
    claimed = true
    const feedback = buildSessionFeedback(input.locale, input.feedback)
    await completeSessionFeedback(job.data.sessionId, feedback)
    return NextResponse.json({ processed: true })
  } catch (error) {
    if (claimed) await failSessionFeedback(job.data.sessionId, 'summary_failed')
    console.error('Session feedback generation failed', {
      sessionId: job.data.sessionId,
      error: error instanceof Error ? error.message : 'Unknown error',
    })
    return NextResponse.json({ error: 'Session feedback generation failed' }, { status: 500 })
  }
}
