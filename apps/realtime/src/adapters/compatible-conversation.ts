import { z } from 'zod'

import { CircuitBreaker, providerSignal, retryWithJitter } from './resilience.js'
import type { ConversationAdapter, ConversationMessage } from './types.js'

const streamChunkSchema = z.object({
  choices: z.array(z.object({ delta: z.object({ content: z.string().optional() }) })).min(1),
})

interface CompatibleConversationConfig {
  baseUrl: string
  apiKey: string
  model: string
}

export class CompatibleConversationAdapter implements ConversationAdapter {
  private readonly breaker = new CircuitBreaker()

  constructor(private readonly config: CompatibleConversationConfig) {}

  async *reply(
    messages: ConversationMessage[],
    parentSignal: AbortSignal,
    context: Parameters<ConversationAdapter['reply']>[2],
  ) {
    const response = await this.breaker.run(() =>
      retryWithJitter(async () => {
        const signal = providerSignal(parentSignal, 15_000)
        const response = await fetch(new URL('chat/completions', this.config.baseUrl), {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${this.config.apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            model: this.config.model,
            stream: true,
            temperature: 0.7,
            messages: [
              {
                role: 'system',
                content: `You are Mira, a patient spoken-English tutor. Continue a ${context.scenario.replaceAll('_', ' ')} conversation naturally${context.customTopic ? ` about ${context.customTopic}` : ''}. Keep replies under 45 words, ask one useful follow-up question, and never give scoring or corrections during this phase.`,
              },
              ...messages.map((message) => ({
                role: message.role === 'learner' ? 'user' : 'assistant',
                content: message.text,
              })),
            ],
          }),
          signal,
        })
        const body = response.body
        if (!response.ok || !body) {
          throw new Error(`Conversation provider returned ${response.status}`)
        }
        return body
      }),
    )

    const reader = response.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    try {
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        const lines = buffer.split('\n')
        buffer = lines.pop() ?? ''
        for (const line of lines) {
          const payload = line.trim().replace(/^data:\s*/, '')
          if (!payload || payload === '[DONE]') continue
          const parsed = streamChunkSchema.safeParse(JSON.parse(payload))
          const content = parsed.success ? parsed.data.choices[0]?.delta.content : undefined
          if (content) yield content
        }
      }
    } finally {
      reader.releaseLock()
    }
  }
}
