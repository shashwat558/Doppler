import { describe, expect, it } from 'vitest'

import { MemorySessionEventStore } from './session-store.js'

describe('session event store', () => {
  it('assigns monotonic sequences and replays after a checkpoint', async () => {
    const store = new MemorySessionEventStore()
    const sessionId = crypto.randomUUID()
    const first = await store.append(sessionId, {
      type: 'pong',
      occurredAt: new Date().toISOString(),
      sentAt: 1,
    })
    const second = await store.append(sessionId, {
      type: 'pong',
      occurredAt: new Date().toISOString(),
      sentAt: 2,
    })

    expect([first.sequence, second.sequence]).toEqual([1, 2])
    await expect(store.replayAfter(sessionId, 1)).resolves.toEqual([second])
  })
})
