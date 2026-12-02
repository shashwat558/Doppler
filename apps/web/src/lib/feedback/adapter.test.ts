// @vitest-environment node

import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  CircuitBreakerTurnFeedbackAdapter,
  MockTurnFeedbackAdapter,
  StructuredTurnFeedbackAdapter,
} from './adapter'
import { readFeedbackEnvironment } from './config'

const input = {
  transcript: 'I go to the office yesterday.',
  scenario: 'work_meeting',
  locale: 'en' as const,
}

afterEach(() => vi.restoreAllMocks())

describe('turn feedback adapter', () => {
  it('produces schema-valid deterministic local feedback', async () => {
    await expect(new MockTurnFeedbackAdapter().generate(input)).resolves.toMatchObject({
      originalSentence: input.transcript,
      scores: { pronunciation: null },
    })
  })

  it('validates structured provider output and exact markup', async () => {
    const payload = {
      scores: { fluency: 6.5, grammar: 6, vocabulary: 6.5, pronunciation: null },
      originalSentence: input.transcript,
      correctedSentence: 'I went to the office yesterday.',
      originalMarkup: [
        { text: 'I ', kind: 'unchanged' },
        { text: 'go', kind: 'error' },
        { text: ' to the office yesterday.', kind: 'unchanged' },
      ],
      correctedMarkup: [
        { text: 'I ', kind: 'unchanged' },
        { text: 'went', kind: 'change' },
        { text: ' to the office yesterday.', kind: 'unchanged' },
      ],
      explanations: [
        {
          category: 'tense',
          before: 'go',
          after: 'went',
          explanation: 'Use past tense with yesterday.',
        },
      ],
      encouragement: 'Your meaning was easy to follow.',
    }
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: JSON.stringify(payload) }] } }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    )
    const adapter = new StructuredTurnFeedbackAdapter({
      url: 'https://feedback.example.test/v1beta/',
      apiKey: 'secret',
      model: 'feedback-model',
    })

    await expect(adapter.generate(input)).resolves.toEqual(payload)
    expect(fetch).toHaveBeenCalledOnce()
  })

  it('requires fallback feedback configuration in production', () => {
    expect(() =>
      readFeedbackEnvironment({
        NODE_ENV: 'production',
        FEEDBACK_PROVIDER: 'structured',
        FEEDBACK_LLM_URL: 'https://feedback.example.test/v1beta/',
        FEEDBACK_LLM_API_KEY: 'key',
        FEEDBACK_LLM_MODEL: 'model',
        FEEDBACK_JOB_SECRET: 'a-secret-with-at-least-thirty-two-characters',
        QSTASH_CURRENT_SIGNING_KEY: 'current',
        QSTASH_NEXT_SIGNING_KEY: 'next',
        NEXT_PUBLIC_APP_URL: 'https://speak.example.test',
      }),
    ).toThrow('fallback provider')
  })

  it('reuses the configured Gemini key for local structured feedback', () => {
    expect(
      readFeedbackEnvironment({
        LLM_PROVIDER: 'gemini',
        LLM_API_KEY: 'shared-key',
      }),
    ).toMatchObject({
      FEEDBACK_PROVIDER: 'structured',
      FEEDBACK_LLM_API_KEY: 'shared-key',
      FEEDBACK_LLM_MODEL: 'gemini-3.5-flash-lite',
      NEXT_PUBLIC_APP_URL: 'http://localhost:3000',
    })
  })

  it('opens the provider circuit after repeated failures', async () => {
    const generate = vi.fn().mockRejectedValue(new Error('provider unavailable'))
    let now = 1_000
    const adapter = new CircuitBreakerTurnFeedbackAdapter(
      { model: 'failing-model', generate },
      2,
      30_000,
      () => now,
    )

    await expect(adapter.generate(input)).rejects.toThrow('provider unavailable')
    await expect(adapter.generate(input)).rejects.toThrow('provider unavailable')
    await expect(adapter.generate(input)).rejects.toThrow('circuit is open')
    expect(generate).toHaveBeenCalledTimes(2)

    now += 30_001
    await expect(adapter.generate(input)).rejects.toThrow('provider unavailable')
    expect(generate).toHaveBeenCalledTimes(3)
  })
})
