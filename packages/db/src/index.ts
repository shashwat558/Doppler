import { and, desc, eq, inArray, lt, lte, sql } from 'drizzle-orm'
import type {
  PronunciationResult,
  SessionFeedbackPayload,
  TurnFeedbackPayload,
} from '@avela/contracts'
import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'

import * as schema from './schema.js'

const connectionString =
  process.env.DATABASE_URL ?? 'postgresql://postgres:postgres@localhost:5432/avela'
const client = postgres(connectionString, {
  max: process.env.NODE_ENV === 'production' ? 10 : 1,
  prepare: false,
  idle_timeout: 20,
  connect_timeout: 10,
})

export const db = drizzle(client, { schema })

export interface IdentityEvent {
  eventId: string
  eventType: 'user.created' | 'user.updated' | 'user.deleted'
  eventTimestamp: number
  user: {
    clerkId: string
    primaryEmail?: string | null
    displayName?: string | null
    avatarUrl?: string | null
  }
}

/** Apply an identity event once, without allowing stale deliveries to overwrite newer state. */
export async function applyIdentityEvent(event: IdentityEvent): Promise<'applied' | 'duplicate'> {
  return db.transaction(async (tx) => {
    const insertedEvents = await tx
      .insert(schema.identityWebhookEvents)
      .values({
        eventId: event.eventId,
        eventType: event.eventType,
        eventTimestamp: event.eventTimestamp,
      })
      .onConflictDoNothing()
      .returning({ eventId: schema.identityWebhookEvents.eventId })

    if (insertedEvents.length === 0) return 'duplicate'

    const commonValues = {
      clerkId: event.user.clerkId,
      identityVersion: event.eventTimestamp,
      updatedAt: new Date(),
    }

    if (event.eventType === 'user.deleted') {
      const deletedAt = new Date()
      await tx
        .insert(schema.users)
        .values({ ...commonValues, deletedAt })
        .onConflictDoUpdate({
          target: schema.users.clerkId,
          set: { identityVersion: event.eventTimestamp, updatedAt: new Date(), deletedAt },
          setWhere: lte(schema.users.identityVersion, event.eventTimestamp),
        })
      return 'applied'
    }

    await tx
      .insert(schema.users)
      .values({
        ...commonValues,
        primaryEmail: event.user.primaryEmail,
        displayName: event.user.displayName,
        avatarUrl: event.user.avatarUrl,
        deletedAt: null,
      })
      .onConflictDoUpdate({
        target: schema.users.clerkId,
        set: {
          primaryEmail: event.user.primaryEmail,
          displayName: event.user.displayName,
          avatarUrl: event.user.avatarUrl,
          identityVersion: event.eventTimestamp,
          updatedAt: new Date(),
          deletedAt: null,
        },
        setWhere: lte(schema.users.identityVersion, event.eventTimestamp),
      })

    return 'applied'
  })
}

export interface ApplicationIdentity {
  clerkId: string
  primaryEmail?: string | null
  displayName?: string | null
  avatarUrl?: string | null
  locale: 'en' | 'es' | 'id'
}

/** Ensure an authenticated Clerk user has an application row before a webhook arrives. */
export async function ensureApplicationUser(identity: ApplicationIdentity) {
  const [user] = await db
    .insert(schema.users)
    .values(identity)
    .onConflictDoUpdate({
      target: schema.users.clerkId,
      set: {
        primaryEmail: identity.primaryEmail,
        displayName: identity.displayName,
        avatarUrl: identity.avatarUrl,
        locale: identity.locale,
        updatedAt: new Date(),
        deletedAt: null,
      },
    })
    .returning({ id: schema.users.id, clerkId: schema.users.clerkId })

  if (!user) throw new Error('Failed to synchronize application identity')
  return user
}

export interface CreatePracticeSessionInput {
  userId: string
  idempotencyKey: string
  scenario: 'job_interview' | 'work_meeting' | 'daily_conversation' | 'exam_speaking' | 'custom'
  customTopic?: string
  locale: 'en' | 'es' | 'id'
}

export interface DailyPracticePolicy {
  maxSessions: number
  now?: Date
  resetUtcOffsetMinutes?: number
}

export class DailyPracticeLimitError extends Error {
  constructor(readonly resetAt: Date) {
    super('The daily free practice limit has been reached')
    this.name = 'DailyPracticeLimitError'
  }
}

function usageDateForOffset(now: Date, utcOffsetMinutes: number) {
  return new Date(now.getTime() + utcOffsetMinutes * 60_000).toISOString().slice(0, 10)
}

function nextUsageReset(now: Date, utcOffsetMinutes: number) {
  const shifted = new Date(now.getTime() + utcOffsetMinutes * 60_000)
  return new Date(
    Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate() + 1) -
      utcOffsetMinutes * 60_000,
  )
}

/** Create a session once for a user-controlled idempotency key. */
export async function createPracticeSession(
  input: CreatePracticeSessionInput,
  dailyPolicy?: DailyPracticePolicy,
) {
  return db.transaction(async (tx) => {
    if (dailyPolicy) {
      const now = dailyPolicy.now ?? new Date()
      const resetUtcOffsetMinutes = dailyPolicy.resetUtcOffsetMinutes ?? 0
      const usageDate = usageDateForOffset(now, resetUtcOffsetMinutes)
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtext(${`${input.userId}:${usageDate}`}))`,
      )

      const [existing] = await tx
        .select()
        .from(schema.practiceSessions)
        .where(
          and(
            eq(schema.practiceSessions.userId, input.userId),
            eq(schema.practiceSessions.idempotencyKey, input.idempotencyKey),
          ),
        )
      if (existing) return existing

      const [usage] = await tx
        .select({ sessionsStarted: schema.dailyPracticeUsage.sessionsStarted })
        .from(schema.dailyPracticeUsage)
        .where(
          and(
            eq(schema.dailyPracticeUsage.userId, input.userId),
            eq(schema.dailyPracticeUsage.usageDate, usageDate),
          ),
        )
      if ((usage?.sessionsStarted ?? 0) >= dailyPolicy.maxSessions) {
        throw new DailyPracticeLimitError(nextUsageReset(now, resetUtcOffsetMinutes))
      }

      await tx
        .insert(schema.dailyPracticeUsage)
        .values({ userId: input.userId, usageDate, sessionsStarted: 1 })
        .onConflictDoUpdate({
          target: [schema.dailyPracticeUsage.userId, schema.dailyPracticeUsage.usageDate],
          set: {
            sessionsStarted: sql`${schema.dailyPracticeUsage.sessionsStarted} + 1`,
            updatedAt: now,
          },
        })
    }

    const [created] = await tx
      .insert(schema.practiceSessions)
      .values(input)
      .onConflictDoNothing({
        target: [schema.practiceSessions.userId, schema.practiceSessions.idempotencyKey],
      })
      .returning()

    if (created) return created

    const [existing] = await tx
      .select()
      .from(schema.practiceSessions)
      .where(
        and(
          eq(schema.practiceSessions.userId, input.userId),
          eq(schema.practiceSessions.idempotencyKey, input.idempotencyKey),
        ),
      )

    if (!existing) throw new Error('Failed to create or find practice session')
    return existing
  })
}

export interface PersistTurnInput {
  id: string
  sessionId: string
  speaker: 'learner' | 'tutor'
  transcript: string
  providerMetadata?: Record<string, unknown>
  startedAt?: Date
  endedAt?: Date
}

/** Persist a final transcript once and allocate its stable position atomically. */
export async function persistFinalTurn(input: PersistTurnInput) {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${input.sessionId}))`)

    const [existing] = await tx.select().from(schema.turns).where(eq(schema.turns.id, input.id))
    if (existing) return existing

    const [position] = await tx
      .select({ value: sql<number>`coalesce(max(${schema.turns.position}), 0) + 1` })
      .from(schema.turns)
      .where(eq(schema.turns.sessionId, input.sessionId))

    const [turn] = await tx
      .insert(schema.turns)
      .values({ ...input, position: position?.value ?? 1 })
      .returning()

    if (!turn) throw new Error('Failed to persist final turn')
    return turn
  })
}

export async function markPracticeSessionActive(sessionId: string, sequence: number) {
  await db
    .update(schema.practiceSessions)
    .set({
      status: 'active',
      startedAt: sql`coalesce(${schema.practiceSessions.startedAt}, now())`,
      lastEventSequence: sequence,
      updatedAt: new Date(),
    })
    .where(eq(schema.practiceSessions.id, sessionId))
}

export async function completePracticeSession(sessionId: string, sequence: number) {
  await db
    .update(schema.practiceSessions)
    .set({
      status: 'completed',
      endedAt: new Date(),
      lastEventSequence: sequence,
      updatedAt: new Date(),
    })
    .where(eq(schema.practiceSessions.id, sessionId))
}

export async function requestTurnFeedback(turnId: string) {
  const [feedback] = await db
    .insert(schema.turnFeedback)
    .values({ turnId })
    .onConflictDoUpdate({
      target: schema.turnFeedback.turnId,
      set: { updatedAt: new Date() },
    })
    .returning()
  if (!feedback) throw new Error('Failed to request turn feedback')
  return feedback
}

export async function getTurnFeedbackInput(turnId: string) {
  const [result] = await db
    .select({
      turnId: schema.turns.id,
      transcript: schema.turns.transcript,
      scenario: schema.practiceSessions.scenario,
      customTopic: schema.practiceSessions.customTopic,
      locale: schema.practiceSessions.locale,
    })
    .from(schema.turns)
    .innerJoin(schema.practiceSessions, eq(schema.turns.sessionId, schema.practiceSessions.id))
    .where(and(eq(schema.turns.id, turnId), eq(schema.turns.speaker, 'learner')))
  return result
}

export async function markTurnFeedbackProcessing(turnId: string) {
  const [feedback] = await db
    .update(schema.turnFeedback)
    .set({
      status: 'processing',
      attempts: sql`${schema.turnFeedback.attempts} + 1`,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(schema.turnFeedback.turnId, turnId),
        inArray(schema.turnFeedback.status, ['queued', 'failed']),
        lt(schema.turnFeedback.attempts, 5),
      ),
    )
    .returning()
  return feedback
}

export async function completeTurnFeedback(
  turnId: string,
  feedback: TurnFeedbackPayload,
  providerModel: string,
) {
  return db.transaction(async (tx) => {
    const now = new Date()
    const [saved] = await tx
      .update(schema.turnFeedback)
      .set({
        status: 'ready',
        fluencyScore: feedback.scores.fluency,
        grammarScore: feedback.scores.grammar,
        vocabularyScore: feedback.scores.vocabulary,
        pronunciationScore: feedback.scores.pronunciation,
        originalSentence: feedback.originalSentence,
        correctedSentence: feedback.correctedSentence,
        originalMarkup: feedback.originalMarkup,
        correctedMarkup: feedback.correctedMarkup,
        explanations: feedback.explanations,
        encouragement: feedback.encouragement,
        providerModel,
        lastErrorCode: null,
        completedAt: now,
        updatedAt: now,
      })
      .where(eq(schema.turnFeedback.turnId, turnId))
      .returning()
    if (!saved) throw new Error('Feedback request was not found')

    const [owner] = await tx
      .select({ userId: schema.practiceSessions.userId })
      .from(schema.turns)
      .innerJoin(schema.practiceSessions, eq(schema.turns.sessionId, schema.practiceSessions.id))
      .where(eq(schema.turns.id, turnId))
    if (!owner) throw new Error('Feedback owner was not found')

    if (feedback.explanations.length > 0) {
      await tx
        .insert(schema.feedbackErrors)
        .values(
          feedback.explanations.map((explanation, ordinal) => ({
            feedbackId: saved.id,
            userId: owner.userId,
            turnId,
            ordinal,
            category: explanation.category,
            before: explanation.before,
            after: explanation.after,
            explanation: explanation.explanation,
            createdAt: now,
          })),
        )
        .onConflictDoNothing()
    }

    for (const category of new Set(feedback.explanations.map((item) => item.category))) {
      const [recurrence] = await tx
        .select({ value: sql<number>`count(distinct ${schema.feedbackErrors.turnId})::int` })
        .from(schema.feedbackErrors)
        .where(
          and(
            eq(schema.feedbackErrors.userId, owner.userId),
            eq(schema.feedbackErrors.category, category),
          ),
        )
      if ((recurrence?.value ?? 0) < 2) continue

      const [active] = await tx
        .select({ id: schema.exerciseAssignments.id })
        .from(schema.exerciseAssignments)
        .where(
          and(
            eq(schema.exerciseAssignments.userId, owner.userId),
            eq(schema.exerciseAssignments.category, category),
            eq(schema.exerciseAssignments.status, 'assigned'),
          ),
        )
        .limit(1)
      if (active) continue

      await tx
        .insert(schema.exerciseAssignments)
        .values({
          userId: owner.userId,
          sourceTurnId: turnId,
          category,
          exerciseType: 'repeat_correction',
          sourceText: feedback.originalSentence,
          targetText: feedback.correctedSentence,
          status: 'assigned',
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoNothing()
    }

    return saved
  })
}

export async function failTurnFeedback(turnId: string, errorCode: string) {
  await db
    .update(schema.turnFeedback)
    .set({ status: 'failed', lastErrorCode: errorCode, updatedAt: new Date() })
    .where(eq(schema.turnFeedback.turnId, turnId))
}

export async function getTurnFeedbackForIdentity(turnId: string, clerkId: string) {
  const [result] = await db
    .select({ feedback: schema.turnFeedback })
    .from(schema.turnFeedback)
    .innerJoin(schema.turns, eq(schema.turnFeedback.turnId, schema.turns.id))
    .innerJoin(schema.practiceSessions, eq(schema.turns.sessionId, schema.practiceSessions.id))
    .innerJoin(schema.users, eq(schema.practiceSessions.userId, schema.users.id))
    .where(and(eq(schema.turnFeedback.turnId, turnId), eq(schema.users.clerkId, clerkId)))
  return result?.feedback
}

export async function getTurnFeedback(turnId: string) {
  const [feedback] = await db
    .select()
    .from(schema.turnFeedback)
    .where(eq(schema.turnFeedback.turnId, turnId))
  return feedback
}

export async function requestSessionFeedback(sessionId: string) {
  const [feedback] = await db
    .insert(schema.sessionFeedback)
    .values({ sessionId })
    .onConflictDoUpdate({
      target: schema.sessionFeedback.sessionId,
      set: { updatedAt: new Date() },
    })
    .returning()
  if (!feedback) throw new Error('Failed to request session feedback')
  return feedback
}

export async function markSessionFeedbackProcessing(sessionId: string) {
  const [feedback] = await db
    .update(schema.sessionFeedback)
    .set({
      status: 'processing',
      attempts: sql`${schema.sessionFeedback.attempts} + 1`,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(schema.sessionFeedback.sessionId, sessionId),
        inArray(schema.sessionFeedback.status, ['queued', 'failed']),
        lt(schema.sessionFeedback.attempts, 5),
      ),
    )
    .returning()
  return feedback
}

export async function getSessionFeedbackInput(sessionId: string) {
  const [sessionRows, feedbackRows, learnerTurnRows] = await Promise.all([
    db
      .select({ locale: schema.practiceSessions.locale })
      .from(schema.practiceSessions)
      .where(eq(schema.practiceSessions.id, sessionId)),
    db
      .select({ feedback: schema.turnFeedback })
      .from(schema.turns)
      .innerJoin(schema.turnFeedback, eq(schema.turns.id, schema.turnFeedback.turnId))
      .where(
        and(
          eq(schema.turns.sessionId, sessionId),
          eq(schema.turns.speaker, 'learner'),
          eq(schema.turnFeedback.status, 'ready'),
        ),
      ),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(schema.turns)
      .where(and(eq(schema.turns.sessionId, sessionId), eq(schema.turns.speaker, 'learner'))),
  ])
  const session = sessionRows[0]
  if (!session) return
  return {
    locale: session.locale,
    totalTurns: learnerTurnRows[0]?.count ?? 0,
    feedback: feedbackRows.map((row) => row.feedback),
  }
}

export async function completeSessionFeedback(sessionId: string, feedback: SessionFeedbackPayload) {
  const [saved] = await db
    .update(schema.sessionFeedback)
    .set({
      status: 'ready',
      fluencyScore: feedback.scores.fluency,
      grammarScore: feedback.scores.grammar,
      vocabularyScore: feedback.scores.vocabulary,
      pronunciationScore: feedback.scores.pronunciation,
      turnsReviewed: feedback.turnsReviewed,
      strengths: feedback.strengths,
      focusAreas: feedback.focusAreas,
      summary: feedback.summary,
      lastErrorCode: null,
      completedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(schema.sessionFeedback.sessionId, sessionId))
    .returning()
  if (!saved) throw new Error('Session feedback request was not found')
  return saved
}

export async function failSessionFeedback(sessionId: string, errorCode: string) {
  await db
    .update(schema.sessionFeedback)
    .set({ status: 'failed', lastErrorCode: errorCode, updatedAt: new Date() })
    .where(eq(schema.sessionFeedback.sessionId, sessionId))
}

export async function getSessionFeedback(sessionId: string) {
  const [feedback] = await db
    .select()
    .from(schema.sessionFeedback)
    .where(eq(schema.sessionFeedback.sessionId, sessionId))
  return feedback
}

export async function getSessionFeedbackForIdentity(sessionId: string, clerkId: string) {
  const [result] = await db
    .select({ feedback: schema.sessionFeedback })
    .from(schema.sessionFeedback)
    .innerJoin(
      schema.practiceSessions,
      eq(schema.sessionFeedback.sessionId, schema.practiceSessions.id),
    )
    .innerJoin(schema.users, eq(schema.practiceSessions.userId, schema.users.id))
    .where(and(eq(schema.sessionFeedback.sessionId, sessionId), eq(schema.users.clerkId, clerkId)))
  return result?.feedback
}

export class PronunciationTargetUnavailableError extends Error {
  constructor() {
    super('The corrected sentence is not ready for pronunciation practice')
    this.name = 'PronunciationTargetUnavailableError'
  }
}

export class PronunciationAttemptLimitError extends Error {
  constructor() {
    super('The pronunciation retry limit has been reached')
    this.name = 'PronunciationAttemptLimitError'
  }
}

export interface StartPronunciationAttemptInput {
  id: string
  turnId: string
  sessionId: string
}

/** Reserve one of five attempts and resolve the trusted correction server-side. */
export async function startPronunciationAttempt(input: StartPronunciationAttemptInput) {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${input.turnId}))`)

    const [target] = await tx
      .select({
        referenceText: schema.turnFeedback.correctedSentence,
      })
      .from(schema.turnFeedback)
      .innerJoin(schema.turns, eq(schema.turnFeedback.turnId, schema.turns.id))
      .innerJoin(schema.practiceSessions, eq(schema.turns.sessionId, schema.practiceSessions.id))
      .where(
        and(
          eq(schema.turnFeedback.turnId, input.turnId),
          eq(schema.turnFeedback.status, 'ready'),
          eq(schema.turns.speaker, 'learner'),
          eq(schema.practiceSessions.id, input.sessionId),
        ),
      )

    if (!target?.referenceText) throw new PronunciationTargetUnavailableError()

    const [existing] = await tx
      .select()
      .from(schema.pronunciationAttempts)
      .where(eq(schema.pronunciationAttempts.id, input.id))
    if (existing) {
      if (existing.turnId !== input.turnId) throw new PronunciationTargetUnavailableError()
      return {
        isNew: false,
        attemptNumber: existing.attemptNumber,
        referenceText: target.referenceText,
      }
    }

    const [attemptCount] = await tx
      .select({ value: sql<number>`count(*)::int` })
      .from(schema.pronunciationAttempts)
      .where(eq(schema.pronunciationAttempts.turnId, input.turnId))
    const attemptNumber = (attemptCount?.value ?? 0) + 1
    if (attemptNumber > 5) throw new PronunciationAttemptLimitError()

    await tx.insert(schema.pronunciationAttempts).values({
      id: input.id,
      turnId: input.turnId,
      attemptNumber,
      status: 'processing',
      referenceText: target.referenceText,
    })

    return { isNew: true, attemptNumber, referenceText: target.referenceText }
  })
}

export async function completePronunciationAttempt(
  id: string,
  result: PronunciationResult,
  providerModel: string,
  audioBytes: number,
) {
  return db.transaction(async (tx) => {
    const [attempt] = await tx
      .update(schema.pronunciationAttempts)
      .set({
        status: 'ready',
        assessmentMethod: result.assessmentMethod,
        overallScore: result.overallScore,
        accuracyScore: result.accuracyScore,
        fluencyScore: result.fluencyScore,
        completenessScore: result.completenessScore,
        wordScores: result.words,
        providerModel,
        audioBytes,
        lastErrorCode: null,
        completedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(schema.pronunciationAttempts.id, id),
          eq(schema.pronunciationAttempts.status, 'processing'),
        ),
      )
      .returning()
    if (!attempt) throw new Error('Pronunciation attempt was not found or already completed')

    if (result.assessmentMethod === 'pronunciation') {
      await tx
        .update(schema.turnFeedback)
        .set({
          pronunciationScore: sql`greatest(coalesce(${schema.turnFeedback.pronunciationScore}, 0), ${result.overallScore})`,
          updatedAt: new Date(),
        })
        .where(eq(schema.turnFeedback.turnId, attempt.turnId))
    }
    return attempt
  })
}

export async function failPronunciationAttempt(id: string, errorCode: string, audioBytes: number) {
  await db
    .update(schema.pronunciationAttempts)
    .set({
      status: 'failed',
      audioBytes,
      lastErrorCode: errorCode,
      completedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(schema.pronunciationAttempts.id, id),
        eq(schema.pronunciationAttempts.status, 'processing'),
      ),
    )
}

export async function getLearningProgressForIdentity(
  clerkId: string,
  now = new Date(),
  resetUtcOffsetMinutes = 330,
) {
  const [user] = await db
    .select({ id: schema.users.id })
    .from(schema.users)
    .where(and(eq(schema.users.clerkId, clerkId), sql`${schema.users.deletedAt} is null`))
  if (!user) return

  const usageDate = usageDateForOffset(now, resetUtcOffsetMinutes)
  const [recentSessions, weakSpots, exercises, usage, totals] = await Promise.all([
    db
      .select({
        sessionId: schema.practiceSessions.id,
        scenario: schema.practiceSessions.scenario,
        endedAt: schema.practiceSessions.endedAt,
        fluency: schema.sessionFeedback.fluencyScore,
        grammar: schema.sessionFeedback.grammarScore,
        vocabulary: schema.sessionFeedback.vocabularyScore,
        pronunciation: schema.sessionFeedback.pronunciationScore,
      })
      .from(schema.sessionFeedback)
      .innerJoin(
        schema.practiceSessions,
        eq(schema.sessionFeedback.sessionId, schema.practiceSessions.id),
      )
      .where(
        and(
          eq(schema.practiceSessions.userId, user.id),
          eq(schema.sessionFeedback.status, 'ready'),
        ),
      )
      .orderBy(desc(schema.practiceSessions.endedAt))
      .limit(8),
    db
      .select({
        category: schema.feedbackErrors.category,
        occurrences: sql<number>`count(*)::int`,
        affectedTurns: sql<number>`count(distinct ${schema.feedbackErrors.turnId})::int`,
        lastSeenAt: sql<Date>`max(${schema.feedbackErrors.createdAt})`,
      })
      .from(schema.feedbackErrors)
      .where(eq(schema.feedbackErrors.userId, user.id))
      .groupBy(schema.feedbackErrors.category)
      .orderBy(desc(sql`count(*)`))
      .limit(5),
    db
      .select({
        id: schema.exerciseAssignments.id,
        category: schema.exerciseAssignments.category,
        exerciseType: schema.exerciseAssignments.exerciseType,
        sourceText: schema.exerciseAssignments.sourceText,
        targetText: schema.exerciseAssignments.targetText,
        createdAt: schema.exerciseAssignments.createdAt,
      })
      .from(schema.exerciseAssignments)
      .where(
        and(
          eq(schema.exerciseAssignments.userId, user.id),
          eq(schema.exerciseAssignments.status, 'assigned'),
        ),
      )
      .orderBy(desc(schema.exerciseAssignments.createdAt))
      .limit(3),
    db
      .select({ sessionsStarted: schema.dailyPracticeUsage.sessionsStarted })
      .from(schema.dailyPracticeUsage)
      .where(
        and(
          eq(schema.dailyPracticeUsage.userId, user.id),
          eq(schema.dailyPracticeUsage.usageDate, usageDate),
        ),
      ),
    db
      .select({
        completedSessions: sql<number>`count(*)::int`,
        practiceDays: sql<number>`count(distinct date(${schema.practiceSessions.endedAt}))::int`,
      })
      .from(schema.practiceSessions)
      .where(
        and(
          eq(schema.practiceSessions.userId, user.id),
          eq(schema.practiceSessions.status, 'completed'),
        ),
      ),
  ])

  return {
    recentSessions,
    weakSpots,
    exercises,
    usage: { usageDate, sessionsStarted: usage[0]?.sessionsStarted ?? 0 },
    totals: totals[0] ?? { completedSessions: 0, practiceDays: 0 },
  }
}

export async function completeExerciseForIdentity(exerciseId: string, clerkId: string) {
  return db.transaction(async (tx) => {
    const [owned] = await tx
      .select({ id: schema.exerciseAssignments.id })
      .from(schema.exerciseAssignments)
      .innerJoin(schema.users, eq(schema.exerciseAssignments.userId, schema.users.id))
      .where(
        and(
          eq(schema.exerciseAssignments.id, exerciseId),
          eq(schema.users.clerkId, clerkId),
          eq(schema.exerciseAssignments.status, 'assigned'),
        ),
      )
    if (!owned) return false

    await tx
      .update(schema.exerciseAssignments)
      .set({ status: 'completed', completedAt: new Date(), updatedAt: new Date() })
      .where(eq(schema.exerciseAssignments.id, exerciseId))
    return true
  })
}

export async function closeDatabaseConnection() {
  await client.end()
}

export { schema }
