import { z } from 'zod'

export const localeSchema = z.enum(['en', 'es', 'id'])
export type Locale = z.infer<typeof localeSchema>

export const healthResponseSchema = z.object({
  status: z.enum(['ok', 'degraded']),
  service: z.string().min(1),
  version: z.string().min(1),
})

export type HealthResponse = z.infer<typeof healthResponseSchema>

export const scenarioKindSchema = z.enum([
  'job_interview',
  'work_meeting',
  'daily_conversation',
  'exam_speaking',
  'custom',
])

export type ScenarioKind = z.infer<typeof scenarioKindSchema>

export const practiceSessionRequestSchema = z
  .object({
    scenario: scenarioKindSchema,
    customTopic: z.string().trim().min(3).max(160).optional(),
    locale: localeSchema,
  })
  .superRefine((value, context) => {
    if (value.scenario === 'custom' && !value.customTopic) {
      context.addIssue({
        code: 'custom',
        message: 'A custom topic is required for a custom scenario.',
        path: ['customTopic'],
      })
    }
  })

export type PracticeSessionRequest = z.infer<typeof practiceSessionRequestSchema>

export const practiceSessionResponseSchema = z.object({
  sessionId: z.uuid(),
  token: z.string().min(1),
  websocketUrl: z.string().url(),
  expiresAt: z.string().datetime(),
})

export type PracticeSessionResponse = z.infer<typeof practiceSessionResponseSchema>

export const realtimeTokenClaimsSchema = z.object({
  sub: z.uuid(),
  clerkId: z.string().min(1),
  sessionId: z.uuid(),
  locale: localeSchema,
  scenario: scenarioKindSchema,
  customTopic: z.string().min(3).max(160).optional(),
})

export type RealtimeTokenClaims = z.infer<typeof realtimeTokenClaimsSchema>

export const audioFormatSchema = z.object({
  encoding: z.literal('linear16'),
  sampleRate: z.literal(16_000),
  channels: z.literal(1),
})

export type AudioFormat = z.infer<typeof audioFormatSchema>

const clientHelloSchema = z.object({
  type: z.literal('client.hello'),
  protocolVersion: z.literal(1),
  token: z.string().min(1),
  resumeAfter: z.number().int().nonnegative().default(0),
})

const audioStartSchema = z.object({
  type: z.literal('audio.start'),
  turnId: z.uuid(),
  format: audioFormatSchema,
})

const audioStopSchema = z.object({
  type: z.literal('audio.stop'),
  turnId: z.uuid(),
})

const pronunciationStartSchema = z.object({
  type: z.literal('pronunciation.start'),
  attemptId: z.uuid(),
  turnId: z.uuid(),
  format: audioFormatSchema,
})

const pronunciationStopSchema = z.object({
  type: z.literal('pronunciation.stop'),
  attemptId: z.uuid(),
})

const tutorInterruptSchema = z.object({
  type: z.literal('tutor.interrupt'),
})

const sessionEndSchema = z.object({
  type: z.literal('session.end'),
})

const pingSchema = z.object({
  type: z.literal('ping'),
  sentAt: z.number().int().nonnegative(),
})

export const realtimeClientMessageSchema = z.discriminatedUnion('type', [
  clientHelloSchema,
  audioStartSchema,
  audioStopSchema,
  pronunciationStartSchema,
  pronunciationStopSchema,
  tutorInterruptSchema,
  sessionEndSchema,
  pingSchema,
])

export type RealtimeClientMessage = z.infer<typeof realtimeClientMessageSchema>

const sequencedEventSchema = z.object({
  sequence: z.number().int().positive(),
  occurredAt: z.string().datetime(),
})

const scoreSchema = z.number().min(0).max(9).multipleOf(0.5)

export const pronunciationPhonemeScoreSchema = z.object({
  phoneme: z.string().min(1).max(16),
  score: z.number().min(0).max(100),
})

export const pronunciationWordScoreSchema = z.object({
  word: z.string().min(1).max(80),
  score: z.number().min(0).max(100),
  status: z.enum(['correct', 'needs_practice', 'omitted', 'extra']),
  phonemes: z.array(pronunciationPhonemeScoreSchema).max(32).default([]),
})

export type PronunciationWordScore = z.infer<typeof pronunciationWordScoreSchema>

export const pronunciationResultSchema = z.object({
  assessmentMethod: z.enum(['pronunciation', 'transcript_match']),
  overallScore: scoreSchema,
  accuracyScore: z.number().min(0).max(100),
  fluencyScore: z.number().min(0).max(100),
  completenessScore: z.number().min(0).max(100),
  words: z.array(pronunciationWordScoreSchema).min(1).max(80),
})

export type PronunciationResult = z.infer<typeof pronunciationResultSchema>

export const realtimeServerEventSchema = z.discriminatedUnion('type', [
  sequencedEventSchema.extend({
    type: z.literal('connection.ready'),
    sessionId: z.uuid(),
    resumed: z.boolean(),
  }),
  sequencedEventSchema.extend({
    type: z.literal('transcript.partial'),
    turnId: z.uuid(),
    text: z.string(),
  }),
  sequencedEventSchema.extend({
    type: z.literal('transcript.final'),
    turnId: z.uuid(),
    text: z.string(),
  }),
  sequencedEventSchema.extend({
    type: z.literal('tutor.text.delta'),
    turnId: z.uuid(),
    text: z.string(),
  }),
  sequencedEventSchema.extend({
    type: z.literal('tutor.text.final'),
    turnId: z.uuid(),
    text: z.string(),
  }),
  sequencedEventSchema.extend({
    type: z.literal('tutor.audio.start'),
    turnId: z.uuid(),
    format: z.object({
      encoding: z.literal('linear16'),
      sampleRate: z.number().int().positive(),
      channels: z.literal(1),
    }),
  }),
  sequencedEventSchema.extend({
    type: z.literal('tutor.audio.end'),
    turnId: z.uuid(),
  }),
  sequencedEventSchema.extend({
    type: z.literal('turn.completed'),
    userTurnId: z.uuid(),
    tutorTurnId: z.uuid(),
  }),
  sequencedEventSchema.extend({
    type: z.literal('pronunciation.started'),
    attemptId: z.uuid(),
    turnId: z.uuid(),
    attemptNumber: z.number().int().min(1).max(5),
    referenceText: z.string().min(1),
  }),
  sequencedEventSchema.extend({
    type: z.literal('pronunciation.result'),
    attemptId: z.uuid(),
    turnId: z.uuid(),
    attemptNumber: z.number().int().min(1).max(5),
    result: pronunciationResultSchema,
  }),
  sequencedEventSchema.extend({
    type: z.literal('session.ended'),
  }),
  sequencedEventSchema.extend({
    type: z.literal('pong'),
    sentAt: z.number().int().nonnegative(),
  }),
  sequencedEventSchema.extend({
    type: z.literal('error'),
    code: z.enum([
      'invalid_message',
      'not_ready',
      'turn_mismatch',
      'asr_unavailable',
      'tutor_unavailable',
      'tts_unavailable',
      'pronunciation_unavailable',
      'pronunciation_limit',
      'pronunciation_target_unavailable',
      'session_expired',
      'internal_error',
    ]),
    message: z.string().min(1),
    recoverable: z.boolean(),
  }),
])

export type RealtimeServerEvent = z.infer<typeof realtimeServerEventSchema>

export const feedbackCategorySchema = z.enum([
  'tense',
  'agreement',
  'article',
  'preposition',
  'word_choice',
  'word_order',
  'clarity',
  'fluency',
  'vocabulary',
  'other',
])

export type FeedbackCategory = z.infer<typeof feedbackCategorySchema>

export const feedbackScoresSchema = z.object({
  fluency: scoreSchema,
  grammar: scoreSchema,
  vocabulary: scoreSchema,
  pronunciation: scoreSchema.nullable(),
})

const originalMarkupSegmentSchema = z.object({
  text: z.string().min(1),
  kind: z.enum(['unchanged', 'error']),
})

const correctedMarkupSegmentSchema = z.object({
  text: z.string().min(1),
  kind: z.enum(['unchanged', 'change']),
})

export const feedbackExplanationSchema = z.object({
  category: feedbackCategorySchema,
  before: z.string().min(1),
  after: z.string().min(1),
  explanation: z.string().min(1).max(240),
})

export const turnFeedbackPayloadSchema = z
  .object({
    scores: feedbackScoresSchema,
    originalSentence: z.string().min(1),
    correctedSentence: z.string().min(1),
    originalMarkup: z.array(originalMarkupSegmentSchema).min(1).max(40),
    correctedMarkup: z.array(correctedMarkupSegmentSchema).min(1).max(40),
    explanations: z.array(feedbackExplanationSchema).max(8),
    encouragement: z.string().min(1).max(180),
  })
  .superRefine((feedback, context) => {
    if (
      feedback.originalMarkup.map((segment) => segment.text).join('') !== feedback.originalSentence
    ) {
      context.addIssue({
        code: 'custom',
        path: ['originalMarkup'],
        message: 'Original markup must reconstruct the original sentence.',
      })
    }
    if (
      feedback.correctedMarkup.map((segment) => segment.text).join('') !==
      feedback.correctedSentence
    ) {
      context.addIssue({
        code: 'custom',
        path: ['correctedMarkup'],
        message: 'Corrected markup must reconstruct the corrected sentence.',
      })
    }
  })

export type TurnFeedbackPayload = z.infer<typeof turnFeedbackPayloadSchema>

export const turnFeedbackResponseSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('queued'), turnId: z.uuid() }),
  z.object({ status: z.literal('processing'), turnId: z.uuid() }),
  z.object({ status: z.literal('failed'), turnId: z.uuid(), retryable: z.boolean() }),
  z.object({
    status: z.literal('ready'),
    turnId: z.uuid(),
    feedback: turnFeedbackPayloadSchema,
  }),
])

export type TurnFeedbackResponse = z.infer<typeof turnFeedbackResponseSchema>

export const sessionFeedbackPayloadSchema = z.object({
  scores: feedbackScoresSchema,
  turnsReviewed: z.number().int().positive(),
  strengths: z.array(z.enum(['fluency', 'grammar', 'vocabulary', 'pronunciation'])).max(4),
  focusAreas: z
    .array(z.object({ category: feedbackCategorySchema, occurrences: z.number().int().positive() }))
    .max(5),
  summary: z.string().min(1).max(320),
})

export type SessionFeedbackPayload = z.infer<typeof sessionFeedbackPayloadSchema>

export const sessionFeedbackResponseSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('queued'), sessionId: z.uuid() }),
  z.object({ status: z.literal('processing'), sessionId: z.uuid() }),
  z.object({ status: z.literal('failed'), sessionId: z.uuid(), retryable: z.boolean() }),
  z.object({
    status: z.literal('ready'),
    sessionId: z.uuid(),
    feedback: sessionFeedbackPayloadSchema,
  }),
])

export type SessionFeedbackResponse = z.infer<typeof sessionFeedbackResponseSchema>
