import { Receiver } from '@upstash/qstash'
import { timingSafeEqual } from 'node:crypto'

import { readFeedbackEnvironment } from './config'

function constantTimeEqual(left: string, right: string) {
  const leftBytes = Buffer.from(left)
  const rightBytes = Buffer.from(right)
  return leftBytes.length === rightBytes.length && timingSafeEqual(leftBytes, rightBytes)
}

export async function verifyFeedbackJobRequest(request: Request, body: string, path: string) {
  const config = readFeedbackEnvironment()
  const signature = request.headers.get('upstash-signature')
  if (signature && config.QSTASH_CURRENT_SIGNING_KEY && config.QSTASH_NEXT_SIGNING_KEY) {
    const receiver = new Receiver({
      currentSigningKey: config.QSTASH_CURRENT_SIGNING_KEY,
      nextSigningKey: config.QSTASH_NEXT_SIGNING_KEY,
      devMode: false,
    })
    const expectedUrl = new URL(path, config.NEXT_PUBLIC_APP_URL).toString()
    await receiver.verify({ signature, body, url: expectedUrl })
    return true
  }
  if (config.NODE_ENV === 'production') return false
  return constantTimeEqual(
    request.headers.get('authorization') ?? '',
    `Bearer ${config.FEEDBACK_JOB_SECRET}`,
  )
}
