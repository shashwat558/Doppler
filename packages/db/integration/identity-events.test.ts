import { eq, inArray } from 'drizzle-orm'
import { afterAll, describe, expect, it } from 'vitest'

import {
  applyIdentityEvent,
  closeDatabaseConnection,
  completeSessionFeedback,
  completeTurnFeedback,
  createPracticeSession,
  db,
  ensureApplicationUser,
  getTurnFeedbackForIdentity,
  getTurnFeedbackInput,
  getSessionFeedbackForIdentity,
  getSessionFeedbackInput,
  markSessionFeedbackProcessing,
  markTurnFeedbackProcessing,
  persistFinalTurn,
  requestTurnFeedback,
  requestSessionFeedback,
  schema,
} from '../src/index.js'

const clerkId = `user_test_${crypto.randomUUID()}`
const sessionClerkId = `user_session_test_${crypto.randomUUID()}`
const eventIds: string[] = []

function eventId() {
  const id = `evt_test_${crypto.randomUUID()}`
  eventIds.push(id)
  return id
}

afterAll(async () => {
  await db.delete(schema.users).where(inArray(schema.users.clerkId, [clerkId, sessionClerkId]))
  await db
    .delete(schema.identityWebhookEvents)
    .where(inArray(schema.identityWebhookEvents.eventId, eventIds))
  await closeDatabaseConnection()
})

describe('identity webhook inbox', () => {
  it('applies each delivery once and rejects stale profile state', async () => {
    const firstEventId = eventId()
    await expect(
      applyIdentityEvent({
        eventId: firstEventId,
        eventType: 'user.created',
        eventTimestamp: 200,
        user: { clerkId, primaryEmail: 'first@example.invalid' },
      }),
    ).resolves.toBe('applied')

    await expect(
      applyIdentityEvent({
        eventId: firstEventId,
        eventType: 'user.created',
        eventTimestamp: 200,
        user: { clerkId, primaryEmail: 'duplicate@example.invalid' },
      }),
    ).resolves.toBe('duplicate')

    await applyIdentityEvent({
      eventId: eventId(),
      eventType: 'user.updated',
      eventTimestamp: 300,
      user: { clerkId, primaryEmail: 'latest@example.invalid' },
    })
    await applyIdentityEvent({
      eventId: eventId(),
      eventType: 'user.updated',
      eventTimestamp: 100,
      user: { clerkId, primaryEmail: 'stale@example.invalid' },
    })

    const [user] = await db.select().from(schema.users).where(eq(schema.users.clerkId, clerkId))
    expect(user?.primaryEmail).toBe('latest@example.invalid')
    expect(user?.identityVersion).toBe(300)
  })

  it('soft-deletes the application profile', async () => {
    await applyIdentityEvent({
      eventId: eventId(),
      eventType: 'user.deleted',
      eventTimestamp: 400,
      user: { clerkId },
    })

    const [user] = await db.select().from(schema.users).where(eq(schema.users.clerkId, clerkId))
    expect(user?.deletedAt).toBeInstanceOf(Date)
    expect(user?.identityVersion).toBe(400)
  })

  it('creates practice sessions and final turns idempotently', async () => {
    const user = await ensureApplicationUser({
      clerkId: sessionClerkId,
      displayName: 'Session Learner',
      locale: 'en',
    })
    const idempotencyKey = crypto.randomUUID()
    const input = {
      userId: user.id,
      idempotencyKey,
      scenario: 'work_meeting' as const,
      locale: 'en' as const,
    }

    const firstSession = await createPracticeSession(input)
    const retrySession = await createPracticeSession(input)
    expect(retrySession.id).toBe(firstSession.id)

    const turnId = crypto.randomUUID()
    const firstTurn = await persistFinalTurn({
      id: turnId,
      sessionId: firstSession.id,
      speaker: 'learner',
      transcript: 'Here is my project update.',
    })
    const retryTurn = await persistFinalTurn({
      id: turnId,
      sessionId: firstSession.id,
      speaker: 'learner',
      transcript: 'This duplicate must not overwrite the original.',
    })
    const tutorTurn = await persistFinalTurn({
      id: crypto.randomUUID(),
      sessionId: firstSession.id,
      speaker: 'tutor',
      transcript: 'What happened next?',
    })

    expect(retryTurn.transcript).toBe(firstTurn.transcript)
    expect(tutorTurn.position).toBe(firstTurn.position + 1)

    await requestTurnFeedback(firstTurn.id)
    const processing = await markTurnFeedbackProcessing(firstTurn.id)
    expect(processing?.attempts).toBe(1)
    await expect(markTurnFeedbackProcessing(firstTurn.id)).resolves.toBeUndefined()
    expect(await getTurnFeedbackInput(firstTurn.id)).toMatchObject({
      transcript: firstTurn.transcript,
      scenario: 'work_meeting',
    })
    await completeTurnFeedback(
      firstTurn.id,
      {
        scores: { fluency: 7, grammar: 7.5, vocabulary: 7, pronunciation: null },
        originalSentence: firstTurn.transcript,
        correctedSentence: firstTurn.transcript,
        originalMarkup: [{ text: firstTurn.transcript, kind: 'unchanged' }],
        correctedMarkup: [{ text: firstTurn.transcript, kind: 'unchanged' }],
        explanations: [],
        encouragement: 'Clear and direct.',
      },
      'test-model',
    )
    await expect(getTurnFeedbackForIdentity(firstTurn.id, sessionClerkId)).resolves.toMatchObject({
      status: 'ready',
      fluencyScore: 7,
    })

    await requestSessionFeedback(firstSession.id)
    expect((await getSessionFeedbackInput(firstSession.id))?.totalTurns).toBe(1)
    expect((await markSessionFeedbackProcessing(firstSession.id))?.attempts).toBe(1)
    await completeSessionFeedback(firstSession.id, {
      scores: { fluency: 7, grammar: 7.5, vocabulary: 7, pronunciation: null },
      turnsReviewed: 1,
      strengths: ['grammar'],
      focusAreas: [],
      summary: 'One clear turn with strong grammar.',
    })
    await expect(
      getSessionFeedbackForIdentity(firstSession.id, sessionClerkId),
    ).resolves.toMatchObject({ status: 'ready', turnsReviewed: 1 })
  })
})
