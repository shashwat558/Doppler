import { pronunciationResultSchema, type PronunciationWordScore } from '@avela/contracts'
import { z } from 'zod'

import { pcmToWav } from './audio.js'
import type {
  PronunciationAssessmentAdapter,
  PronunciationAssessmentInput,
} from './pronunciation.js'
import { CircuitBreaker, providerSignal, retryWithJitter } from './resilience.js'

const responseSchema = z.object({
  results: z.object({
    channels: z
      .array(
        z.object({
          alternatives: z
            .array(
              z.object({
                transcript: z.string(),
                words: z.array(
                  z.object({
                    word: z.string().min(1),
                    start: z.number().nonnegative(),
                    end: z.number().nonnegative(),
                    confidence: z.number().min(0).max(1),
                  }),
                ),
              }),
            )
            .min(1),
        }),
      )
      .min(1),
  }),
})

interface DeepgramRepeatAssessmentConfig {
  url: string
  apiKey: string
  model: string
}

interface RecognizedWord {
  word: string
  start: number
  end: number
  confidence: number
}

const normalizedWord = (word: string) =>
  word
    .normalize('NFKC')
    .toLocaleLowerCase('en')
    .replaceAll('’', "'")
    .replace(/[^\p{L}\p{N}']/gu, '')

function referenceWords(referenceText: string) {
  return referenceText.match(/[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu) ?? []
}

export function alignTranscript(referenceText: string, recognized: RecognizedWord[]) {
  const expected = referenceWords(referenceText)
  const rows = expected.length + 1
  const columns = recognized.length + 1
  const common = Array.from({ length: rows }, () => Array<number>(columns).fill(0))
  for (let row = expected.length - 1; row >= 0; row -= 1) {
    const currentRow = common[row]
    const nextRow = common[row + 1]
    if (!currentRow || !nextRow) throw new Error('Could not build transcript alignment')
    for (let column = recognized.length - 1; column >= 0; column -= 1) {
      const matches =
        normalizedWord(expected[row] ?? '') === normalizedWord(recognized[column]?.word ?? '')
      currentRow[column] = matches
        ? (nextRow[column + 1] ?? 0) + 1
        : Math.max(nextRow[column] ?? 0, currentRow[column + 1] ?? 0)
    }
  }

  const anchors: Array<[number, number]> = []
  let expectedIndex = 0
  let recognizedIndex = 0
  while (expectedIndex < expected.length && recognizedIndex < recognized.length) {
    if (
      normalizedWord(expected[expectedIndex] ?? '') ===
      normalizedWord(recognized[recognizedIndex]?.word ?? '')
    ) {
      anchors.push([expectedIndex, recognizedIndex])
      expectedIndex += 1
      recognizedIndex += 1
    } else if (
      (common[expectedIndex + 1]?.[recognizedIndex] ?? 0) >=
      (common[expectedIndex]?.[recognizedIndex + 1] ?? 0)
    ) {
      expectedIndex += 1
    } else {
      recognizedIndex += 1
    }
  }

  const words: PronunciationWordScore[] = []
  let exactConfidenceTotal = 0
  let exactMatches = 0
  let previousExpected = -1
  let previousRecognized = -1
  for (const [anchorExpected, anchorRecognized] of [
    ...anchors,
    [expected.length, recognized.length] as const,
  ]) {
    const expectedGap = expected.slice(previousExpected + 1, anchorExpected)
    const recognizedGap = recognized.slice(previousRecognized + 1, anchorRecognized)
    const replacements = Math.min(expectedGap.length, recognizedGap.length)
    for (let index = 0; index < replacements; index += 1) {
      words.push({
        word: expectedGap[index] ?? '',
        score: 0,
        status: 'needs_practice',
        phonemes: [],
      })
    }
    for (const missing of expectedGap.slice(replacements)) {
      words.push({ word: missing, score: 0, status: 'omitted', phonemes: [] })
    }
    for (const extra of recognizedGap.slice(replacements)) {
      words.push({
        word: extra.word,
        score: Math.round(extra.confidence * 100),
        status: 'extra',
        phonemes: [],
      })
    }

    if (anchorExpected < expected.length && anchorRecognized < recognized.length) {
      const heardWord = recognized[anchorRecognized]
      const score = Math.round((heardWord?.confidence ?? 0) * 100)
      exactMatches += 1
      exactConfidenceTotal += heardWord?.confidence ?? 0
      words.push({
        word: expected[anchorExpected] ?? heardWord?.word ?? '',
        score,
        status: score >= 65 ? 'correct' : 'needs_practice',
        phonemes: [],
      })
    }
    previousExpected = anchorExpected
    previousRecognized = anchorRecognized
  }

  const accuracyScore =
    expected.length === 0
      ? 0
      : Math.round((exactConfidenceTotal / Math.max(expected.length, recognized.length)) * 100)
  const completenessScore =
    expected.length === 0 ? 0 : Math.round((exactMatches / expected.length) * 100)
  const longGaps = recognized.slice(1).filter((word, index) => {
    const previous = recognized[index]
    return previous ? word.start - previous.end > 0.8 : false
  }).length
  const fluencyScore = Math.max(0, Math.round(100 - longGaps * 15))
  const combinedScore = accuracyScore * 0.7 + completenessScore * 0.3

  return {
    words,
    accuracyScore,
    completenessScore,
    fluencyScore,
    overallScore: Math.min(9, Math.max(0, Math.round((combinedScore / 100) * 9 * 2) / 2)),
  }
}

/** ASR-based repeat matching. This does not claim phoneme-level pronunciation accuracy. */
export class DeepgramRepeatAssessmentAdapter implements PronunciationAssessmentAdapter {
  private readonly breaker = new CircuitBreaker()

  constructor(private readonly config: DeepgramRepeatAssessmentConfig) {}

  async assess(input: PronunciationAssessmentInput) {
    return this.breaker.run(() =>
      retryWithJitter(async () => {
        const url = new URL(this.config.url)
        url.protocol = 'https:'
        url.searchParams.set('model', this.config.model)
        url.searchParams.set('language', 'en')
        url.searchParams.set('smart_format', 'false')
        url.searchParams.set('mip_opt_out', 'true')
        const response = await fetch(url, {
          method: 'POST',
          headers: {
            Authorization: `Token ${this.config.apiKey}`,
            'Content-Type': 'audio/wav',
          },
          body: Buffer.from(pcmToWav(input.audio)),
          signal: providerSignal(input.signal, 15_000),
        })
        if (!response.ok) throw new Error(`Repeat matching provider returned ${response.status}`)
        const payload = responseSchema.parse(await response.json())
        const alternative = payload.results.channels[0]?.alternatives[0]
        if (!alternative || alternative.words.length === 0) {
          throw new Error('No speech was detected for repeat matching')
        }
        return {
          result: pronunciationResultSchema.parse({
            assessmentMethod: 'transcript_match',
            ...alignTranscript(input.referenceText, alternative.words),
          }),
          providerModel: `transcript-match:${this.config.model}`,
        }
      }),
    )
  }
}
