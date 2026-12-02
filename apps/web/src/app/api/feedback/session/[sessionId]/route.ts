import { getSessionFeedbackForIdentity } from '@avela/db'
import { auth } from '@clerk/nextjs/server'
import { NextResponse } from 'next/server'
import { z } from 'zod'

import { sessionFeedbackRowToResponse } from '@/lib/feedback/response'

export const runtime = 'nodejs'

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ sessionId: string }> },
) {
  const { userId: clerkId } = await auth()
  if (!clerkId) return NextResponse.json({ error: 'Authentication required' }, { status: 401 })

  const sessionId = z.uuid().safeParse((await params).sessionId)
  if (!sessionId.success) return NextResponse.json({ error: 'Invalid session' }, { status: 400 })
  const feedback = await getSessionFeedbackForIdentity(sessionId.data, clerkId)
  if (!feedback) return NextResponse.json({ error: 'Feedback not found' }, { status: 404 })
  return NextResponse.json(sessionFeedbackRowToResponse(feedback), {
    headers: { 'Cache-Control': 'no-store' },
  })
}
