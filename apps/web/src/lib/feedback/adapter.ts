import { turnFeedbackPayloadSchema, type TurnFeedbackPayload } from '@avela/contracts'
import { z } from 'zod'

import { readFeedbackEnvironment, type FeedbackEnvironment } from './config'

export interface TurnFeedbackInput {
  transcript: string
  scenario: string
  customTopic?: string | null
  locale: 'en' | 'es' | 'id'
}

export interface TurnFeedbackAdapter {
  readonly model: string
  generate(input: TurnFeedbackInput): Promise<TurnFeedbackPayload>
}

const providerResponseSchema = z.object({
  candidates: z
    .array(
      z.object({
        content: z.object({
          parts: z.array(z.object({ text: z.string().optional() })).min(1),
        }),
      }),
    )
    .min(1),
})

const modelFeedbackSchema = turnFeedbackPayloadSchema.safeExtend({
  scores: z.object({
    fluency: z.number().min(0).max(9).multipleOf(0.5),
    grammar: z.number().min(0).max(9).multipleOf(0.5),
    vocabulary: z.number().min(0).max(9).multipleOf(0.5),
    pronunciation: z.null(),
  }),
})

const responseJsonSchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    scores: {
      type: 'object',
      additionalProperties: false,
      properties: {
        fluency: { type: 'number', minimum: 0, maximum: 9, multipleOf: 0.5 },
        grammar: { type: 'number', minimum: 0, maximum: 9, multipleOf: 0.5 },
        vocabulary: { type: 'number', minimum: 0, maximum: 9, multipleOf: 0.5 },
        pronunciation: { type: 'null' },
      },
      required: ['fluency', 'grammar', 'vocabulary', 'pronunciation'],
    },
    originalSentence: { type: 'string' },
    correctedSentence: { type: 'string' },
    originalMarkup: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          text: { type: 'string' },
          kind: { type: 'string', enum: ['unchanged', 'error'] },
        },
        required: ['text', 'kind'],
      },
    },
    correctedMarkup: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          text: { type: 'string' },
          kind: { type: 'string', enum: ['unchanged', 'change'] },
        },
        required: ['text', 'kind'],
      },
    },
    explanations: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          category: {
            type: 'string',
            enum: [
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
            ],
          },
          before: { type: 'string' },
          after: { type: 'string' },
          explanation: { type: 'string' },
        },
        required: ['category', 'before', 'after', 'explanation'],
      },
    },
    encouragement: { type: 'string' },
  },
  required: [
    'scores',
    'originalSentence',
    'correctedSentence',
    'originalMarkup',
    'correctedMarkup',
    'explanations',
    'encouragement',
  ],
} as const

function required(value: string | undefined, name: string) {
  if (!value) throw new Error(`${name} is required`)
  return value
}

async function retryWithJitter<Result>(operation: () => Promise<Result>, attempts = 2) {
  let lastError: unknown
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      return await operation()
    } catch (error) {
      lastError = error
      if (attempt + 1 < attempts) {
        await new Promise((resolve) =>
          setTimeout(resolve, 150 * 2 ** attempt + Math.random() * 100),
        )
      }
    }
  }
  throw lastError
}

export class StructuredTurnFeedbackAdapter implements TurnFeedbackAdapter {
  constructor(private readonly config: { url: string; apiKey: string; model: string }) {}

  get model() {
    return this.config.model
  }

  async generate(input: TurnFeedbackInput) {
    return retryWithJitter(async () => {
      const url = new URL(
        `models/${encodeURIComponent(this.config.model)}:generateContent`,
        this.config.url.endsWith('/') ? this.config.url : `${this.config.url}/`,
      )
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': this.config.apiKey },
        body: JSON.stringify({
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: `Assess this spoken-English transcript for a learner in a ${input.scenario.replaceAll('_', ' ')} scenario${input.customTopic ? ` about ${input.customTopic}` : ''}. Return explanations in ${input.locale}. Preserve the exact transcript in originalSentence. Correct only genuine grammar or word-choice issues. Every markup array must concatenate exactly to its sentence. Score fluency, grammar, and vocabulary from 0 to 9 in 0.5 increments. Set pronunciation to null because no audio is provided. Keep each explanation under 240 characters. Transcript: ${JSON.stringify(input.transcript)}`,
                },
              ],
            },
          ],
          generationConfig: {
            temperature: 0.2,
            responseMimeType: 'application/json',
            responseJsonSchema,
          },
        }),
        signal: AbortSignal.timeout(20_000),
      })
      if (!response.ok) throw new Error(`Feedback provider returned ${response.status}`)
      const providerResponse = providerResponseSchema.parse(await response.json())
      const text = providerResponse.candidates[0]?.content.parts
        .map((part) => part.text ?? '')
        .join('')
      if (!text) throw new Error('Feedback provider returned no structured output')
      return modelFeedbackSchema.parse(JSON.parse(text))
    })
  }
}

export class MockTurnFeedbackAdapter implements TurnFeedbackAdapter {
  readonly model = 'deterministic-local-feedback'

  async generate(input: TurnFeedbackInput): Promise<TurnFeedbackPayload> {
    return {
      scores: { fluency: 6.5, grammar: 6.5, vocabulary: 6.5, pronunciation: null },
      originalSentence: input.transcript,
      correctedSentence: input.transcript,
      originalMarkup: [{ text: input.transcript, kind: 'unchanged' }],
      correctedMarkup: [{ text: input.transcript, kind: 'unchanged' }],
      explanations: [],
      encouragement: 'Your idea was clear. Keep building the answer with one more detail.',
    }
  }
}

class FailoverTurnFeedbackAdapter implements TurnFeedbackAdapter {
  constructor(
    private readonly primary: TurnFeedbackAdapter,
    private readonly fallback: TurnFeedbackAdapter,
  ) {}

  get model() {
    return `${this.primary.model}|${this.fallback.model}`
  }

  async generate(input: TurnFeedbackInput) {
    try {
      return await this.primary.generate(input)
    } catch {
      return this.fallback.generate(input)
    }
  }
}

export class CircuitBreakerTurnFeedbackAdapter implements TurnFeedbackAdapter {
  private consecutiveFailures = 0
  private openedUntil = 0

  constructor(
    private readonly delegate: TurnFeedbackAdapter,
    private readonly failureThreshold = 3,
    private readonly cooldownMs = 30_000,
    private readonly now: () => number = Date.now,
  ) {}

  get model() {
    return this.delegate.model
  }

  async generate(input: TurnFeedbackInput) {
    if (this.openedUntil > this.now()) throw new Error('Feedback provider circuit is open')
    try {
      const result = await this.delegate.generate(input)
      this.consecutiveFailures = 0
      this.openedUntil = 0
      return result
    } catch (error) {
      this.consecutiveFailures += 1
      if (this.consecutiveFailures >= this.failureThreshold) {
        this.openedUntil = this.now() + this.cooldownMs
      }
      throw error
    }
  }
}

let defaultAdapter: TurnFeedbackAdapter | undefined

function createTurnFeedbackAdapter(environment: FeedbackEnvironment): TurnFeedbackAdapter {
  if (environment.FEEDBACK_PROVIDER === 'mock') return new MockTurnFeedbackAdapter()
  const primary = new CircuitBreakerTurnFeedbackAdapter(
    new StructuredTurnFeedbackAdapter({
      url: required(environment.FEEDBACK_LLM_URL, 'FEEDBACK_LLM_URL'),
      apiKey: required(environment.FEEDBACK_LLM_API_KEY, 'FEEDBACK_LLM_API_KEY'),
      model: required(environment.FEEDBACK_LLM_MODEL, 'FEEDBACK_LLM_MODEL'),
    }),
  )
  if (!environment.FEEDBACK_LLM_FALLBACK_URL) return primary
  return new FailoverTurnFeedbackAdapter(
    primary,
    new CircuitBreakerTurnFeedbackAdapter(
      new StructuredTurnFeedbackAdapter({
        url: environment.FEEDBACK_LLM_FALLBACK_URL,
        apiKey: required(
          environment.FEEDBACK_LLM_FALLBACK_API_KEY,
          'FEEDBACK_LLM_FALLBACK_API_KEY',
        ),
        model: required(environment.FEEDBACK_LLM_FALLBACK_MODEL, 'FEEDBACK_LLM_FALLBACK_MODEL'),
      }),
    ),
  )
}

export function buildTurnFeedbackAdapter(environment?: FeedbackEnvironment): TurnFeedbackAdapter {
  if (environment) return createTurnFeedbackAdapter(environment)
  defaultAdapter ??= createTurnFeedbackAdapter(readFeedbackEnvironment())
  return defaultAdapter
}
