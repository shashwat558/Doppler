import { eq, inArray } from 'drizzle-orm'
import { afterAll, describe, expect, it } from 'vitest'

import {
  applyIdentityEvent,
  closeDatabaseConnection,
  completePronunciationAttempt,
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
  PronunciationAttemptLimitError,
  requestTurnFeedback,
  requestSessionFeedback,
  schema,
  startPronunciationAttempt,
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

    const pronunciationAttemptId = crypto.randomUUID()
    const pronunciationAttempt = {
      id: pronunciationAttemptId,
      turnId: firstTurn.id,
      sessionId: firstSession.id,
    }
    await expect(startPronunciationAttempt(pronunciationAttempt)).resolves.toMatchObject({
      isNew: true,
      attemptNumber: 1,
      referenceText: firstTurn.transcript,
    })
    await expect(startPronunciationAttempt(pronunciationAttempt)).resolves.toMatchObject({
      isNew: false,
      attemptNumber: 1,
    })
    await completePronunciationAttempt(
      pronunciationAttemptId,
      {
        assessmentMethod: 'pronunciation',
        overallScore: 8,
        accuracyScore: 90,
        fluencyScore: 84,
        completenessScore: 100,
        words: [
          {
            word: 'Here',
            score: 90,
            status: 'correct',
            phonemes: [{ phoneme: 'h', score: 92 }],
          },
        ],
      },
      'test-assessment-model',
      32_000,
    )
    await expect(getTurnFeedbackForIdentity(firstTurn.id, sessionClerkId)).resolves.toMatchObject({
      pronunciationScore: 8,
    })

    const repeatAttemptId = crypto.randomUUID()
    await expect(
      startPronunciationAttempt({
        id: repeatAttemptId,
        turnId: firstTurn.id,
        sessionId: firstSession.id,
      }),
    ).resolves.toMatchObject({ attemptNumber: 2 })
    await completePronunciationAttempt(
      repeatAttemptId,
      {
        assessmentMethod: 'transcript_match',
        overallScore: 9,
        accuracyScore: 99,
        fluencyScore: 100,
        completenessScore: 100,
        words: [{ word: 'Here', score: 99, status: 'correct', phonemes: [] }],
      },
      'transcript-match:test-model',
      24_000,
    )
    await expect(getTurnFeedbackForIdentity(firstTurn.id, sessionClerkId)).resolves.toMatchObject({
      pronunciationScore: 8,
    })

    for (let attemptNumber = 3; attemptNumber <= 5; attemptNumber += 1) {
      await expect(
        startPronunciationAttempt({
          id: crypto.randomUUID(),
          turnId: firstTurn.id,
          sessionId: firstSession.id,
        }),
      ).resolves.toMatchObject({ attemptNumber })
    }
    await expect(
      startPronunciationAttempt({
        id: crypto.randomUUID(),
        turnId: firstTurn.id,
        sessionId: firstSession.id,
      }),
    ).rejects.toBeInstanceOf(PronunciationAttemptLimitError)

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
