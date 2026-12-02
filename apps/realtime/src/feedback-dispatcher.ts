import { requestSessionFeedback, requestTurnFeedback } from '@avela/db'
import { Client } from '@upstash/qstash'

import type { RealtimeConfig } from './config.js'

export interface FeedbackDispatcher {
  enqueue(turnId: string): Promise<void>
  enqueueSession(sessionId: string): Promise<void>
}

export class DurableFeedbackDispatcher implements FeedbackDispatcher {
  private readonly client: Client | undefined

  constructor(private readonly config: RealtimeConfig) {
    this.client = config.QSTASH_TOKEN ? new Client({ token: config.QSTASH_TOKEN }) : undefined
  }

  async enqueue(turnId: string) {
    await requestTurnFeedback(turnId)
    await this.dispatch('/api/jobs/feedback/turn', { turnId })
  }

  async enqueueSession(sessionId: string) {
    await requestSessionFeedback(sessionId)
    await this.dispatch('/api/jobs/feedback/session', { sessionId }, '5s')
  }

  private async dispatch(path: string, body: Record<string, string>, delay?: `${bigint}s`) {
    const destination = new URL(path, this.config.APP_INTERNAL_URL).toString()
    if (this.client) {
      await this.client.publishJSON({
        url: destination,
        body,
        retries: 4,
        retryDelay: 'max(1000, pow(2, retried) * 1000)',
        contentBasedDeduplication: true,
        ...(delay ? { delay } : {}),
      })
      return
    }
    if (this.config.NODE_ENV === 'production')
      throw new Error('Durable feedback queue is unavailable')

    for (let attempt = 0; attempt < 5; attempt += 1) {
      if (delay || attempt > 0) {
        await new Promise((resolve) => setTimeout(resolve, attempt === 0 ? 5_000 : 1_500))
      }
      const response = await fetch(destination, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.config.FEEDBACK_JOB_SECRET}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
      })
      if (response.ok) return
      if (response.status !== 503) {
        throw new Error(`Local feedback job returned ${response.status}`)
      }
    }
    throw new Error('Local feedback job did not become ready')
  }
}
