// @vitest-environment node

import { describe, expect, it } from 'vitest'

import { buildSessionFeedback } from './session-summary'

describe('session feedback summary', () => {
  it('averages scores and ranks recurring correction categories', () => {
    const summary = buildSessionFeedback('en', [
      {
        fluencyScore: 7,
        grammarScore: 6,
        vocabularyScore: 7.5,
        pronunciationScore: null,
        explanations: [{ category: 'tense' }, { category: 'preposition' }],
      },
      {
        fluencyScore: 8,
        grammarScore: 7,
        vocabularyScore: 7.5,
        pronunciationScore: null,
        explanations: [{ category: 'tense' }],
      },
    ])

    expect(summary.scores).toMatchObject({ fluency: 7.5, grammar: 6.5, vocabulary: 7.5 })
    expect(summary.focusAreas[0]).toEqual({ category: 'tense', occurrences: 2 })
    expect(summary.turnsReviewed).toBe(2)
  })

  it('creates localized summary copy', () => {
    const summary = buildSessionFeedback('id', [
      {
        fluencyScore: 7,
        grammarScore: 7,
        vocabularyScore: 7,
        pronunciationScore: null,
        explanations: [],
      },
    ])
    expect(summary.summary).toContain('Dari 1 giliran')
  })
})
