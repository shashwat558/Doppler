import { describe, expect, it } from 'vitest'

import {
  healthResponseSchema,
  localeSchema,
  practiceSessionRequestSchema,
  pronunciationResultSchema,
  realtimeClientMessageSchema,
  realtimeServerEventSchema,
  scenarioKindSchema,
  turnFeedbackPayloadSchema,
} from './index.js'

describe('shared contracts', () => {
  it('accepts supported locales and scenario kinds', () => {
    expect(localeSchema.parse('id')).toBe('id')
    expect(scenarioKindSchema.parse('job_interview')).toBe('job_interview')
  })

  it('rejects malformed health responses', () => {
    expect(() => healthResponseSchema.parse({ status: 'healthy' })).toThrow()
  })

  it('requires a topic for a custom practice session', () => {
    expect(() => practiceSessionRequestSchema.parse({ scenario: 'custom', locale: 'en' })).toThrow()
    expect(
      practiceSessionRequestSchema.parse({
        scenario: 'custom',
        customTopic: 'Giving a project update',
        locale: 'en',
      }),
    ).toMatchObject({ customTopic: 'Giving a project update' })
  })

  it('validates versioned realtime messages and sequenced events', () => {
    expect(
      realtimeClientMessageSchema.parse({
        type: 'client.hello',
        protocolVersion: 1,
        token: 'signed-token',
      }),
    ).toMatchObject({ resumeAfter: 0 })

    expect(() =>
      realtimeServerEventSchema.parse({
        type: 'transcript.partial',
        sequence: 0,
        occurredAt: new Date().toISOString(),
        turnId: crypto.randomUUID(),
        text: 'Hello',
      }),
    ).toThrow()
  })

  it('rejects feedback markup that does not reconstruct its sentence', () => {
    expect(() =>
      turnFeedbackPayloadSchema.parse({
        scores: { fluency: 6.5, grammar: 6, vocabulary: 7, pronunciation: null },
        originalSentence: 'I go yesterday.',
        correctedSentence: 'I went yesterday.',
        originalMarkup: [{ text: 'Different text', kind: 'error' }],
        correctedMarkup: [
          { text: 'I ', kind: 'unchanged' },
          { text: 'went', kind: 'change' },
          { text: ' yesterday.', kind: 'unchanged' },
        ],
        explanations: [
          {
            category: 'tense',
            before: 'go',
            after: 'went',
            explanation: 'Use the past tense for a finished action yesterday.',
          },
        ],
        encouragement: 'Good clear timing word.',
      }),
    ).toThrow('Original markup')
  })

  it('validates bounded pronunciation results and retry messages', () => {
    const attemptId = crypto.randomUUID()
    const turnId = crypto.randomUUID()
    expect(
      realtimeClientMessageSchema.parse({
        type: 'pronunciation.start',
        attemptId,
        turnId,
        format: { encoding: 'linear16', sampleRate: 16_000, channels: 1 },
      }),
    ).toMatchObject({ attemptId, turnId })

    expect(
      pronunciationResultSchema.parse({
        assessmentMethod: 'pronunciation',
        overallScore: 8,
        accuracyScore: 89,
        fluencyScore: 85,
        completenessScore: 100,
        words: [{ word: 'Hello', score: 89, status: 'correct', phonemes: [] }],
      }),
    ).toMatchObject({ overallScore: 8 })

    expect(() =>
      pronunciationResultSchema.parse({
        assessmentMethod: 'pronunciation',
        overallScore: 9.2,
        accuracyScore: 101,
        fluencyScore: 85,
        completenessScore: 100,
        words: [{ word: 'Hello', score: 89, status: 'correct' }],
      }),
    ).toThrow()
  })
})
