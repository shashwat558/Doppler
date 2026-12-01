import { getTurnFeedbackForIdentity } from '@avela/db'
import { auth } from '@clerk/nextjs/server'
import { NextResponse } from 'next/server'
import { z } from 'zod'

import { feedbackRowToResponse } from '@/lib/feedback/response'

export const runtime = 'nodejs'

export async function GET(_request: Request, { params }: { params: Promise<{ turnId: string }> }) {
  const { userId: clerkId } = await auth()
  if (!clerkId) return NextResponse.json({ error: 'Authentication required' }, { status: 401 })

  const turnId = z.uuid().safeParse((await params).turnId)
  if (!turnId.success) return NextResponse.json({ error: 'Invalid turn' }, { status: 400 })
  const feedback = await getTurnFeedbackForIdentity(turnId.data, clerkId)
  if (!feedback) return NextResponse.json({ error: 'Feedback not found' }, { status: 404 })
  return NextResponse.json(feedbackRowToResponse(feedback), {
    headers: { 'Cache-Control': 'no-store' },
  })
}
