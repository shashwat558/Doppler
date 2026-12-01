// @vitest-environment node

import { describe, expect, it } from 'vitest'

import { feedbackRowToResponse } from './response'

describe('feedback response mapping', () => {
  it('maps ready persistence into the public contract', () => {
    const now = new Date()
    expect(
      feedbackRowToResponse({
        id: crypto.randomUUID(),
        turnId: crypto.randomUUID(),
        status: 'ready',
        fluencyScore: 7,
        grammarScore: 6.5,
        vocabularyScore: 7.5,
        pronunciationScore: null,
        originalSentence: 'I go yesterday.',
        correctedSentence: 'I went yesterday.',
        originalMarkup: [{ text: 'I go yesterday.', kind: 'error' }],
        correctedMarkup: [{ text: 'I went yesterday.', kind: 'change' }],
        explanations: [
          {
            category: 'tense',
            before: 'go',
            after: 'went',
            explanation: 'Use the past tense.',
          },
        ],
        encouragement: 'Clear idea.',
        providerModel: 'test',
        attempts: 1,
        lastErrorCode: null,
        requestedAt: now,
        completedAt: now,
        updatedAt: now,
      }),
    ).toMatchObject({ status: 'ready', feedback: { scores: { pronunciation: null } } })
  })
})
