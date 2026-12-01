import { z } from 'zod'
import { WebSocket } from 'ws'

import { CircuitBreaker, providerSignal, retryWithJitter } from './resilience.js'
import type { RecognitionAdapter, RecognitionResult, RecognitionTurn } from './types.js'

const recognitionMessageSchema = z.object({
  type: z.string().optional(),
  is_final: z.boolean().optional(),
  speech_final: z.boolean().optional(),
  request_id: z.string().optional(),
  channel: z
    .object({
      alternatives: z.array(z.object({ transcript: z.string() })).min(1),
    })
    .optional(),
  metadata: z.object({ request_id: z.string().optional() }).optional(),
})

interface StreamingRecognitionConfig {
  url: string
  apiKey: string
  model: string
}

export class StreamingRecognitionAdapter implements RecognitionAdapter {
  private readonly breaker = new CircuitBreaker()

  constructor(private readonly config: StreamingRecognitionConfig) {}

  async openTurn({ signal, onPartial }: Parameters<RecognitionAdapter['openTurn']>[0]) {
    return this.breaker.run(() => retryWithJitter(() => this.connect(signal, onPartial)))
  }

  private async connect(
    parentSignal: AbortSignal,
    onPartial: (text: string) => Promise<void>,
  ): Promise<RecognitionTurn> {
    const url = new URL(this.config.url)
    url.searchParams.set('model', this.config.model)
    url.searchParams.set('language', 'en')
    url.searchParams.set('encoding', 'linear16')
    url.searchParams.set('sample_rate', '16000')
    url.searchParams.set('channels', '1')
    url.searchParams.set('interim_results', 'true')
    url.searchParams.set('smart_format', 'true')
    url.searchParams.set('endpointing', '300')

    const signal = providerSignal(parentSignal, 5_000)
    const socket = new WebSocket(url, { headers: { Authorization: `Token ${this.config.apiKey}` } })
    await new Promise<void>((resolve, reject) => {
      const onOpen = () => {
        cleanup()
        resolve()
      }
      const onError = (error: Error) => {
        cleanup()
        reject(error)
      }
      const onAbort = () => {
        cleanup()
        socket.close()
        reject(signal.reason)
      }
      const cleanup = () => {
        socket.off('open', onOpen)
        socket.off('error', onError)
        signal.removeEventListener('abort', onAbort)
      }
      socket.once('open', onOpen)
      socket.once('error', onError)
      signal.addEventListener('abort', onAbort, { once: true })
    })

    const finalSegments: string[] = []
    let requestId: string | undefined
    let finishResolve: ((result: RecognitionResult) => void) | undefined
    let finishReject: ((error: Error) => void) | undefined
    let finishTimer: NodeJS.Timeout | undefined

    const resolveFinish = () => {
      if (!finishResolve) return
      if (finishTimer) clearTimeout(finishTimer)
      const resolve = finishResolve
      finishResolve = undefined
      finishReject = undefined
      resolve({
        text: finalSegments.join(' ').trim(),
        metadata: { requestId },
      })
    }

    socket.on('message', (data, isBinary) => {
      if (isBinary) return
      let message: unknown
      try {
        message = JSON.parse(data.toString())
      } catch {
        return
      }
      const parsed = recognitionMessageSchema.safeParse(message)
      if (!parsed.success) return
      requestId = parsed.data.request_id ?? parsed.data.metadata?.request_id ?? requestId
      const transcript = parsed.data.channel?.alternatives[0]?.transcript.trim()
      if (!transcript) {
        if (parsed.data.speech_final) resolveFinish()
        return
      }
      if (parsed.data.is_final) finalSegments.push(transcript)
      else void onPartial(transcript)
      if (parsed.data.speech_final || (finishResolve && parsed.data.is_final)) resolveFinish()
    })
    socket.on('error', (error) => finishReject?.(error))
    parentSignal.addEventListener('abort', () => socket.close(), { once: true })

    return {
      write: async (audio) => {
        if (socket.readyState !== WebSocket.OPEN) throw new Error('Recognition stream is not open')
        socket.send(audio, { binary: true })
      },
      finish: async () => {
        const result = new Promise<RecognitionResult>((resolve, reject) => {
          finishResolve = resolve
          finishReject = reject
          finishTimer = setTimeout(
            () => reject(new Error('Recognition finalization timed out')),
            5_000,
          )
        })
        socket.send(JSON.stringify({ type: 'Finalize' }))
        try {
          return await result
        } finally {
          if (finishTimer) clearTimeout(finishTimer)
          if (socket.readyState === WebSocket.OPEN) {
            socket.send(JSON.stringify({ type: 'CloseStream' }))
            socket.close()
          }
        }
      },
      close: async () => socket.close(),
    }
  }
}
