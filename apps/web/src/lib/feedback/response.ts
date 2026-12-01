import { turnFeedbackResponseSchema, type TurnFeedbackResponse } from '@avela/contracts'
import type { schema } from '@avela/db'

type FeedbackRow = typeof schema.turnFeedback.$inferSelect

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
