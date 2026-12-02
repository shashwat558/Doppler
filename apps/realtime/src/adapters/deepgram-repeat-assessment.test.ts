import { afterEach, describe, expect, it, vi } from 'vitest'

import { alignTranscript, DeepgramRepeatAssessmentAdapter } from './deepgram-repeat-assessment.js'

afterEach(() => vi.restoreAllMocks())

describe('repeat accuracy assessment', () => {
  it('aligns clear, replaced, missing, and extra words without calling them phonemes', () => {
    expect(
      alignTranscript('I finished the project yesterday', [
        { word: 'I', start: 0, end: 0.1, confidence: 0.99 },
        { word: 'finish', start: 0.1, end: 0.4, confidence: 0.91 },
        { word: 'project', start: 0.4, end: 0.8, confidence: 0.96 },
        { word: 'today', start: 0.8, end: 1.1, confidence: 0.88 },
        { word: 'actually', start: 1.1, end: 1.4, confidence: 0.8 },
      ]).words,
    ).toEqual([
      { word: 'I', score: 99, status: 'correct', phonemes: [] },
      { word: 'finished', score: 0, status: 'needs_practice', phonemes: [] },
      { word: 'the', score: 0, status: 'omitted', phonemes: [] },
      { word: 'project', score: 96, status: 'correct', phonemes: [] },
      { word: 'yesterday', score: 0, status: 'needs_practice', phonemes: [] },
      { word: 'actually', score: 80, status: 'extra', phonemes: [] },
    ])
  })

  it('returns a transcript-match result from final word confidence', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      Response.json({
        results: {
          channels: [
            {
              alternatives: [
                {
                  transcript: 'I finished the project',
                  words: [
                    { word: 'I', start: 0, end: 0.1, confidence: 0.99 },
                    { word: 'finished', start: 0.1, end: 0.5, confidence: 0.92 },
                    { word: 'the', start: 0.5, end: 0.6, confidence: 0.97 },
                    { word: 'project', start: 0.6, end: 1, confidence: 0.95 },
                  ],
                },
              ],
            },
          ],
        },
      }),
    )
    const adapter = new DeepgramRepeatAssessmentAdapter({
      url: 'wss://api.example.test/v1/listen',
      apiKey: 'secret',
      model: 'speech-model',
    })

    const output = await adapter.assess({
      referenceText: 'I finished the project',
      locale: 'en-IN',
      audio: new Uint8Array([0, 1, 2, 3]),
      signal: new AbortController().signal,
    })

    expect(output.result).toMatchObject({
      assessmentMethod: 'transcript_match',
      completenessScore: 100,
    })
    expect(output.result.words[0]).toMatchObject({ word: 'I', status: 'correct' })
    expect(String(fetchSpy.mock.calls[0]?.[0])).toContain('https://api.example.test/v1/listen')
    expect(String(fetchSpy.mock.calls[0]?.[0])).toContain('mip_opt_out=true')
  })
})
