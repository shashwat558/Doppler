import { requestTurnFeedback } from '@avela/db'
import { Client } from '@upstash/qstash'

import type { RealtimeConfig } from './config.js'

export interface FeedbackDispatcher {
  enqueue(turnId: string): Promise<void>
}

export class DurableFeedbackDispatcher implements FeedbackDispatcher {
  private readonly client: Client | undefined
  private readonly destination: string

  constructor(private readonly config: RealtimeConfig) {
    this.client = config.QSTASH_TOKEN ? new Client({ token: config.QSTASH_TOKEN }) : undefined
    this.destination = new URL('/api/jobs/feedback/turn', config.APP_INTERNAL_URL).toString()
  }

  async enqueue(turnId: string) {
    await requestTurnFeedback(turnId)
    if (this.client) {
      await this.client.publishJSON({
        url: this.destination,
        body: { turnId },
        retries: 4,
        retryDelay: 'max(1000, pow(2, retried) * 1000)',
        contentBasedDeduplication: true,
      })
      return
    }
    if (this.config.NODE_ENV === 'production')
      throw new Error('Durable feedback queue is unavailable')

    const response = await fetch(this.destination, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.config.FEEDBACK_JOB_SECRET}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ turnId }),
    })
    if (!response.ok) throw new Error(`Local feedback job returned ${response.status}`)
  }
}
