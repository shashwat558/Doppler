import { afterEach, describe, expect, it, vi } from 'vitest'

import { AzurePronunciationAssessmentAdapter } from './azure-pronunciation.js'

afterEach(() => vi.restoreAllMocks())

describe('pronunciation assessment adapter', () => {
  it('sends bounded PCM as WAV and maps word and phoneme scores', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      Response.json({
        RecognitionStatus: 'Success',
        NBest: [
          {
            PronunciationAssessment: {
              AccuracyScore: 82,
              FluencyScore: 76,
              CompletenessScore: 100,
              PronScore: 84,
            },
            Words: [
              {
                Word: 'project',
                PronunciationAssessment: { AccuracyScore: 91, ErrorType: 'None' },
                Phonemes: [
                  {
                    Phoneme: 'p',
                    PronunciationAssessment: { AccuracyScore: 94 },
                  },
                ],
              },
              {
                Word: 'yesterday',
                PronunciationAssessment: { AccuracyScore: 48, ErrorType: 'Mispronunciation' },
              },
            ],
          },
        ],
      }),
    )
    const adapter = new AzurePronunciationAssessmentAdapter({
      apiKey: 'secret',
      region: 'centralindia',
    })

    const output = await adapter.assess({
      referenceText: 'Project yesterday',
      locale: 'en-IN',
      audio: new Uint8Array([0, 1, 2, 3]),
      signal: new AbortController().signal,
    })

    expect(output.result).toMatchObject({
      assessmentMethod: 'pronunciation',
      overallScore: 7.5,
      accuracyScore: 82,
      words: [
        { word: 'project', status: 'correct', phonemes: [{ phoneme: 'p', score: 94 }] },
        { word: 'yesterday', status: 'needs_practice' },
      ],
    })
    const [url, request] = fetchSpy.mock.calls[0] ?? []
    expect(String(url)).toContain('centralindia.stt.speech.microsoft.com')
    const headers = new Headers(request?.headers)
    const parameters = JSON.parse(
      Buffer.from(headers.get('Pronunciation-Assessment') ?? '', 'base64').toString('utf8'),
    ) as Record<string, unknown>
    expect(parameters).toMatchObject({
      ReferenceText: 'Project yesterday',
      GradingSystem: 'HundredMark',
      Granularity: 'Phoneme',
    })
    const body = request?.body as Buffer
    expect(body.subarray(0, 4).toString('ascii')).toBe('RIFF')
    expect(body.byteLength).toBe(48)
  })
})
