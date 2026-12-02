import { pronunciationResultSchema } from '@avela/contracts'
import { z } from 'zod'

import { CircuitBreaker, providerSignal, retryWithJitter } from './resilience.js'
import type {
  PronunciationAssessmentAdapter,
  PronunciationAssessmentInput,
} from './pronunciation.js'

const scoreSchema = z.number().min(0).max(100)
const assessmentSchema = z.object({
  AccuracyScore: scoreSchema,
  FluencyScore: scoreSchema.optional(),
  CompletenessScore: scoreSchema.optional(),
  PronScore: scoreSchema.optional(),
  ErrorType: z.string().optional(),
})
const responseSchema = z.object({
  RecognitionStatus: z.string(),
  NBest: z
    .array(
      z.object({
        PronunciationAssessment: assessmentSchema,
        Words: z.array(
          z.object({
            Word: z.string().min(1),
            PronunciationAssessment: assessmentSchema,
            Phonemes: z
              .array(
                z.object({
                  Phoneme: z.string().min(1).optional(),
                  PronunciationAssessment: assessmentSchema,
                }),
              )
              .optional(),
          }),
        ),
      }),
    )
    .min(1),
})

interface AzurePronunciationConfig {
  apiKey: string
  region: string
}

function pcmToWav(pcm: Uint8Array, sampleRate = 16_000) {
  const headerLength = 44
  const wav = new Uint8Array(headerLength + pcm.byteLength)
  const view = new DataView(wav.buffer)
  const writeText = (offset: number, value: string) => {
    for (let index = 0; index < value.length; index += 1) {
      view.setUint8(offset + index, value.charCodeAt(index))
    }
  }
  writeText(0, 'RIFF')
  view.setUint32(4, 36 + pcm.byteLength, true)
  writeText(8, 'WAVE')
  writeText(12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  writeText(36, 'data')
  view.setUint32(40, pcm.byteLength, true)
  wav.set(pcm, headerLength)
  return wav
}

function normalizedScore(score: number) {
  return Math.min(9, Math.max(0, Math.round((score / 100) * 9 * 2) / 2))
}

/** Scripted short-audio assessment with word and available phoneme detail. */
export class AzurePronunciationAssessmentAdapter implements PronunciationAssessmentAdapter {
  private readonly breaker = new CircuitBreaker()

  constructor(private readonly config: AzurePronunciationConfig) {}

  async assess(input: PronunciationAssessmentInput) {
    return this.breaker.run(() =>
      retryWithJitter(async () => {
        const url = new URL(
          `https://${this.config.region}.stt.speech.microsoft.com/speech/recognition/conversation/cognitiveservices/v1`,
        )
        url.searchParams.set('format', 'detailed')
        url.searchParams.set('language', input.locale)
        url.searchParams.set('X-ConnectionId', crypto.randomUUID().replaceAll('-', ''))
        const parameters = Buffer.from(
          JSON.stringify({
            ReferenceText: input.referenceText,
            GradingSystem: 'HundredMark',
            Granularity: 'Phoneme',
            Dimension: 'Comprehensive',
            EnableMiscue: true,
          }),
        ).toString('base64')
        const response = await fetch(url, {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'audio/wav; codecs=audio/pcm; samplerate=16000',
            'Ocp-Apim-Subscription-Key': this.config.apiKey,
            'Pronunciation-Assessment': parameters,
          },
          body: Buffer.from(pcmToWav(input.audio)),
          signal: providerSignal(input.signal, 15_000),
        })
        if (!response.ok) throw new Error(`Pronunciation provider returned ${response.status}`)
        const payload = responseSchema.parse(await response.json())
        if (payload.RecognitionStatus !== 'Success') {
          throw new Error(`Pronunciation recognition returned ${payload.RecognitionStatus}`)
        }
        const best = payload.NBest[0]
        if (!best) throw new Error('Pronunciation provider returned no assessment')
        const overall = best.PronunciationAssessment
        const result = pronunciationResultSchema.parse({
          overallScore: normalizedScore(overall.PronScore ?? overall.AccuracyScore),
          accuracyScore: overall.AccuracyScore,
          fluencyScore: overall.FluencyScore ?? overall.AccuracyScore,
          completenessScore: overall.CompletenessScore ?? 100,
          words: best.Words.map((word) => {
            const score = word.PronunciationAssessment.AccuracyScore
            const errorType = word.PronunciationAssessment.ErrorType?.toLowerCase()
            return {
              word: word.Word,
              score,
              status:
                errorType === 'omission'
                  ? ('omitted' as const)
                  : score >= 60
                    ? ('correct' as const)
                    : ('needs_practice' as const),
              phonemes: (word.Phonemes ?? []).flatMap((phoneme) =>
                phoneme.Phoneme
                  ? [
                      {
                        phoneme: phoneme.Phoneme,
                        score: phoneme.PronunciationAssessment.AccuracyScore,
                      },
                    ]
                  : [],
              ),
            }
          }),
        })
        return { result, providerModel: `pronunciation-assessment:${input.locale}` }
      }),
    )
  }
}
