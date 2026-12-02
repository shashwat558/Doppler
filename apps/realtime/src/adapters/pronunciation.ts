import { pronunciationResultSchema, type PronunciationResult } from '@avela/contracts'

export interface PronunciationAssessmentInput {
  referenceText: string
  locale: string
  audio: Uint8Array
  signal: AbortSignal
}

export interface PronunciationAssessmentOutput {
  result: PronunciationResult
  providerModel: string
}

export interface PronunciationAssessmentAdapter {
  assess(input: PronunciationAssessmentInput): Promise<PronunciationAssessmentOutput>
}

export class FailoverPronunciationAssessmentAdapter implements PronunciationAssessmentAdapter {
  constructor(
    private readonly primary: PronunciationAssessmentAdapter,
    private readonly fallback: PronunciationAssessmentAdapter,
  ) {}

  async assess(input: PronunciationAssessmentInput) {
    try {
      return await this.primary.assess(input)
    } catch (primaryError) {
      if (input.signal.aborted) throw primaryError
      return this.fallback.assess(input)
    }
  }
}

/** Deterministic local adapter. It exercises the full flow without claiming acoustic accuracy. */
export class MockPronunciationAssessmentAdapter implements PronunciationAssessmentAdapter {
  async assess(input: PronunciationAssessmentInput): Promise<PronunciationAssessmentOutput> {
    if (input.signal.aborted) throw input.signal.reason
    if (input.audio.byteLength === 0) throw new Error('No pronunciation audio was received')

    const words = input.referenceText
      .split(/\s+/u)
      .map((word) => word.replace(/^\P{L}+|\P{L}+$/gu, ''))
      .filter(Boolean)
      .map((word) => ({
        word,
        score: 88,
        status: 'correct' as const,
        phonemes: [],
      }))

    return {
      result: pronunciationResultSchema.parse({
        assessmentMethod: 'transcript_match',
        overallScore: 8,
        accuracyScore: 88,
        fluencyScore: 86,
        completenessScore: 100,
        words,
      }),
      providerModel: 'deterministic-local-assessment',
    }
  }
}
