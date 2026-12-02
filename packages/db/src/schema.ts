import {
  bigint,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'
import type {
  FeedbackCategory,
  PronunciationWordScore,
  SessionFeedbackPayload,
  TurnFeedbackPayload,
} from '@avela/contracts'

/** Clerk owns identity, credentials, sessions, and verified contact methods. */
export const users = pgTable(
  'users',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    clerkId: text('clerk_id').notNull(),
    primaryEmail: text('primary_email'),
    displayName: text('display_name'),
    avatarUrl: text('avatar_url'),
    locale: text('locale').$type<'en' | 'es' | 'id'>().default('en').notNull(),
    countryCode: text('country_code'),
    ageBand: text('age_band').$type<'15-17' | '18+'>(),
    guardianConsentStatus: text('guardian_consent_status')
      .$type<'not_required' | 'pending' | 'verified' | 'revoked'>()
      .default('not_required')
      .notNull(),
    identityVersion: bigint('identity_version', { mode: 'number' }).default(0).notNull(),
    createdAt: timestamp('created_at', { mode: 'date', withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { mode: 'date', withTimezone: true }).defaultNow().notNull(),
    deletedAt: timestamp('deleted_at', { mode: 'date', withTimezone: true }),
  },
  (user) => [
    uniqueIndex('users_clerk_id_uidx').on(user.clerkId),
    index('users_active_created_at_idx').on(user.deletedAt, user.createdAt),
  ],
)

/** Durable inbox for webhook idempotency and auditability. */
export const identityWebhookEvents = pgTable('identity_webhook_events', {
  eventId: text('event_id').primaryKey(),
  eventType: text('event_type').notNull(),
  eventTimestamp: bigint('event_timestamp', { mode: 'number' }).notNull(),
  processedAt: timestamp('processed_at', { mode: 'date', withTimezone: true })
    .defaultNow()
    .notNull(),
})

export const practiceSessions = pgTable(
  'practice_sessions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    scenario: text('scenario')
      .$type<'job_interview' | 'work_meeting' | 'daily_conversation' | 'exam_speaking' | 'custom'>()
      .notNull(),
    customTopic: text('custom_topic'),
    locale: text('locale').$type<'en' | 'es' | 'id'>().notNull(),
    status: text('status')
      .$type<'created' | 'active' | 'completed' | 'abandoned'>()
      .default('created')
      .notNull(),
    idempotencyKey: text('idempotency_key').notNull(),
    lastEventSequence: bigint('last_event_sequence', { mode: 'number' }).default(0).notNull(),
    startedAt: timestamp('started_at', { mode: 'date', withTimezone: true }),
    endedAt: timestamp('ended_at', { mode: 'date', withTimezone: true }),
    createdAt: timestamp('created_at', { mode: 'date', withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { mode: 'date', withTimezone: true }).defaultNow().notNull(),
  },
  (session) => [
    uniqueIndex('practice_sessions_user_id_idempotency_key_uidx').on(
      session.userId,
      session.idempotencyKey,
    ),
    index('practice_sessions_user_id_created_at_idx').on(session.userId, session.createdAt),
    index('practice_sessions_status_updated_at_idx').on(session.status, session.updatedAt),
  ],
)

export const turns = pgTable(
  'turns',
  {
    id: uuid('id').primaryKey(),
    sessionId: uuid('session_id')
      .notNull()
      .references(() => practiceSessions.id, { onDelete: 'cascade' }),
    speaker: text('speaker').$type<'learner' | 'tutor'>().notNull(),
    position: integer('position').notNull(),
    transcript: text('transcript').notNull(),
    providerMetadata: jsonb('provider_metadata').$type<Record<string, unknown>>(),
    startedAt: timestamp('started_at', { mode: 'date', withTimezone: true }),
    endedAt: timestamp('ended_at', { mode: 'date', withTimezone: true }),
    createdAt: timestamp('created_at', { mode: 'date', withTimezone: true }).defaultNow().notNull(),
  },
  (turn) => [
    uniqueIndex('turns_session_id_position_uidx').on(turn.sessionId, turn.position),
    index('turns_session_id_created_at_idx').on(turn.sessionId, turn.createdAt),
  ],
)

export const turnFeedback = pgTable(
  'turn_feedback',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    turnId: uuid('turn_id')
      .notNull()
      .references(() => turns.id, { onDelete: 'cascade' }),
    status: text('status')
      .$type<'queued' | 'processing' | 'ready' | 'failed'>()
      .default('queued')
      .notNull(),
    fluencyScore: numeric('fluency_score', { precision: 2, scale: 1, mode: 'number' }),
    grammarScore: numeric('grammar_score', { precision: 2, scale: 1, mode: 'number' }),
    vocabularyScore: numeric('vocabulary_score', { precision: 2, scale: 1, mode: 'number' }),
    pronunciationScore: numeric('pronunciation_score', {
      precision: 2,
      scale: 1,
      mode: 'number',
    }),
    originalSentence: text('original_sentence'),
    correctedSentence: text('corrected_sentence'),
    originalMarkup: jsonb('original_markup').$type<TurnFeedbackPayload['originalMarkup']>(),
    correctedMarkup: jsonb('corrected_markup').$type<TurnFeedbackPayload['correctedMarkup']>(),
    explanations: jsonb('explanations').$type<TurnFeedbackPayload['explanations']>(),
    encouragement: text('encouragement'),
    providerModel: text('provider_model'),
    attempts: integer('attempts').default(0).notNull(),
    lastErrorCode: text('last_error_code'),
    requestedAt: timestamp('requested_at', { mode: 'date', withTimezone: true })
      .defaultNow()
      .notNull(),
    completedAt: timestamp('completed_at', { mode: 'date', withTimezone: true }),
    updatedAt: timestamp('updated_at', { mode: 'date', withTimezone: true }).defaultNow().notNull(),
  },
  (feedback) => [
    uniqueIndex('turn_feedback_turn_id_uidx').on(feedback.turnId),
    index('turn_feedback_status_requested_at_idx').on(feedback.status, feedback.requestedAt),
  ],
)

export const sessionFeedback = pgTable(
  'session_feedback',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    sessionId: uuid('session_id')
      .notNull()
      .references(() => practiceSessions.id, { onDelete: 'cascade' }),
    status: text('status')
      .$type<'queued' | 'processing' | 'ready' | 'failed'>()
      .default('queued')
      .notNull(),
    fluencyScore: numeric('fluency_score', { precision: 2, scale: 1, mode: 'number' }),
    grammarScore: numeric('grammar_score', { precision: 2, scale: 1, mode: 'number' }),
    vocabularyScore: numeric('vocabulary_score', { precision: 2, scale: 1, mode: 'number' }),
    pronunciationScore: numeric('pronunciation_score', {
      precision: 2,
      scale: 1,
      mode: 'number',
    }),
    turnsReviewed: integer('turns_reviewed'),
    strengths: jsonb('strengths').$type<SessionFeedbackPayload['strengths']>(),
    focusAreas: jsonb('focus_areas').$type<SessionFeedbackPayload['focusAreas']>(),
    summary: text('summary'),
    attempts: integer('attempts').default(0).notNull(),
    lastErrorCode: text('last_error_code'),
    requestedAt: timestamp('requested_at', { mode: 'date', withTimezone: true })
      .defaultNow()
      .notNull(),
    completedAt: timestamp('completed_at', { mode: 'date', withTimezone: true }),
    updatedAt: timestamp('updated_at', { mode: 'date', withTimezone: true }).defaultNow().notNull(),
  },
  (feedback) => [
    uniqueIndex('session_feedback_session_id_uidx').on(feedback.sessionId),
    index('session_feedback_status_requested_at_idx').on(feedback.status, feedback.requestedAt),
  ],
)

export const pronunciationAttempts = pgTable(
  'pronunciation_attempts',
  {
    id: uuid('id').primaryKey(),
    turnId: uuid('turn_id')
      .notNull()
      .references(() => turns.id, { onDelete: 'cascade' }),
    attemptNumber: integer('attempt_number').notNull(),
    status: text('status').$type<'processing' | 'ready' | 'failed'>().notNull(),
    referenceText: text('reference_text').notNull(),
    assessmentMethod: text('assessment_method').$type<'pronunciation' | 'transcript_match'>(),
    overallScore: numeric('overall_score', { precision: 2, scale: 1, mode: 'number' }),
    accuracyScore: numeric('accuracy_score', { precision: 5, scale: 2, mode: 'number' }),
    fluencyScore: numeric('fluency_score', { precision: 5, scale: 2, mode: 'number' }),
    completenessScore: numeric('completeness_score', {
      precision: 5,
      scale: 2,
      mode: 'number',
    }),
    wordScores: jsonb('word_scores').$type<PronunciationWordScore[]>(),
    providerModel: text('provider_model'),
    audioBytes: integer('audio_bytes'),
    lastErrorCode: text('last_error_code'),
    completedAt: timestamp('completed_at', { mode: 'date', withTimezone: true }),
    createdAt: timestamp('created_at', { mode: 'date', withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { mode: 'date', withTimezone: true }).defaultNow().notNull(),
  },
  (attempt) => [
    uniqueIndex('pronunciation_attempts_turn_id_attempt_number_uidx').on(
      attempt.turnId,
      attempt.attemptNumber,
    ),
    index('pronunciation_attempts_turn_id_created_at_idx').on(attempt.turnId, attempt.createdAt),
  ],
)

/** Transactional daily free-practice counter. Idempotent session retries do not increment it. */
export const dailyPracticeUsage = pgTable(
  'daily_practice_usage',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    usageDate: date('usage_date', { mode: 'string' }).notNull(),
    sessionsStarted: integer('sessions_started').default(0).notNull(),
    createdAt: timestamp('created_at', { mode: 'date', withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { mode: 'date', withTimezone: true }).defaultNow().notNull(),
  },
  (usage) => [
    uniqueIndex('daily_practice_usage_user_id_usage_date_uidx').on(usage.userId, usage.usageDate),
  ],
)

/** Queryable error facts derived from immutable structured turn feedback. */
export const feedbackErrors = pgTable(
  'feedback_errors',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    feedbackId: uuid('feedback_id')
      .notNull()
      .references(() => turnFeedback.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    turnId: uuid('turn_id')
      .notNull()
      .references(() => turns.id, { onDelete: 'cascade' }),
    ordinal: integer('ordinal').notNull(),
    category: text('category').$type<FeedbackCategory>().notNull(),
    before: text('before').notNull(),
    after: text('after').notNull(),
    explanation: text('explanation').notNull(),
    createdAt: timestamp('created_at', { mode: 'date', withTimezone: true }).defaultNow().notNull(),
  },
  (error) => [
    uniqueIndex('feedback_errors_feedback_id_ordinal_uidx').on(error.feedbackId, error.ordinal),
    index('feedback_errors_user_id_category_created_at_idx').on(
      error.userId,
      error.category,
      error.createdAt,
    ),
  ],
)

/** A traceable exercise generated only after the same category recurs. */
export const exerciseAssignments = pgTable(
  'exercise_assignments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    sourceTurnId: uuid('source_turn_id')
      .notNull()
      .references(() => turns.id, { onDelete: 'cascade' }),
    category: text('category').$type<FeedbackCategory>().notNull(),
    exerciseType: text('exercise_type').$type<'repeat_correction'>().notNull(),
    sourceText: text('source_text').notNull(),
    targetText: text('target_text').notNull(),
    status: text('status').$type<'assigned' | 'completed' | 'dismissed'>().notNull(),
    completedAt: timestamp('completed_at', { mode: 'date', withTimezone: true }),
    createdAt: timestamp('created_at', { mode: 'date', withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { mode: 'date', withTimezone: true }).defaultNow().notNull(),
  },
  (exercise) => [
    uniqueIndex('exercise_assignments_user_id_category_source_turn_id_uidx').on(
      exercise.userId,
      exercise.category,
      exercise.sourceTurnId,
    ),
    index('exercise_assignments_user_id_status_created_at_idx').on(
      exercise.userId,
      exercise.status,
      exercise.createdAt,
    ),
  ],
)
