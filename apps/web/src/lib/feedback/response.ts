import {
  sessionFeedbackResponseSchema,
  turnFeedbackResponseSchema,
  type SessionFeedbackResponse,
  type TurnFeedbackResponse,
} from '@avela/contracts'
import type { schema } from '@avela/db'

type FeedbackRow = typeof schema.turnFeedback.$inferSelect
type SessionFeedbackRow = typeof schema.sessionFeedback.$inferSelect

export function feedbackRowToResponse(feedback: FeedbackRow): TurnFeedbackResponse {
  if (feedback.status !== 'ready') {
    return turnFeedbackResponseSchema.parse({
      status: feedback.status,
      turnId: feedback.turnId,
      ...(feedback.status === 'failed' ? { retryable: feedback.attempts < 5 } : {}),
    })
  }

  return turnFeedbackResponseSchema.parse({
    status: 'ready',
    turnId: feedback.turnId,
    feedback: {
      scores: {
        fluency: feedback.fluencyScore,
        grammar: feedback.grammarScore,
        vocabulary: feedback.vocabularyScore,
        pronunciation: feedback.pronunciationScore,
      },
      originalSentence: feedback.originalSentence,
      correctedSentence: feedback.correctedSentence,
      originalMarkup: feedback.originalMarkup,
      correctedMarkup: feedback.correctedMarkup,
      explanations: feedback.explanations,
      encouragement: feedback.encouragement,
    },
  })
}

export function sessionFeedbackRowToResponse(
  feedback: SessionFeedbackRow,
): SessionFeedbackResponse {
  if (feedback.status !== 'ready') {
    return sessionFeedbackResponseSchema.parse({
      status: feedback.status,
      sessionId: feedback.sessionId,
      ...(feedback.status === 'failed' ? { retryable: feedback.attempts < 5 } : {}),
    })
  }
  return sessionFeedbackResponseSchema.parse({
    status: 'ready',
    sessionId: feedback.sessionId,
    feedback: {
      scores: {
        fluency: feedback.fluencyScore,
        grammar: feedback.grammarScore,
        vocabulary: feedback.vocabularyScore,
        pronunciation: feedback.pronunciationScore,
      },
      turnsReviewed: feedback.turnsReviewed,
      strengths: feedback.strengths,
      focusAreas: feedback.focusAreas,
      summary: feedback.summary,
    },
  })
}
