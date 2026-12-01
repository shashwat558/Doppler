import { CircuitBreaker, providerSignal, retryWithJitter } from './resilience.js'
import type { SpeechSynthesisAdapter } from './types.js'

interface StreamingSpeechConfig {
  url: string
  apiKey: string
  model: string
}

export class StreamingSpeechAdapter implements SpeechSynthesisAdapter {
  readonly sampleRate = 24_000
  private readonly breaker = new CircuitBreaker()

  constructor(private readonly config: StreamingSpeechConfig) {}

  async *synthesize(text: string, parentSignal: AbortSignal) {
    const url = new URL(this.config.url)
    url.searchParams.set('model', this.config.model)
    url.searchParams.set('encoding', 'linear16')
    url.searchParams.set('container', 'none')
    url.searchParams.set('sample_rate', String(this.sampleRate))

    const response = await this.breaker.run(() =>
      retryWithJitter(async () => {
        const response = await fetch(url, {
          method: 'POST',
          headers: {
            Authorization: `Token ${this.config.apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ text }),
          signal: providerSignal(parentSignal, 15_000),
        })
        const body = response.body
        if (!response.ok || !body) {
          throw new Error(`Speech provider returned ${response.status}`)
        }
        return body
      }),
    )

    const reader = response.getReader()
    try {
      while (true) {
        const { done, value } = await reader.read()
        if (done) return
        if (value.byteLength > 0) yield value
      }
    } finally {
      reader.releaseLock()
    }
  }
}
