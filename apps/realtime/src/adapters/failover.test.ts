import { describe, expect, it, vi } from 'vitest'

import { FailoverConversationAdapter, FailoverRecognitionAdapter } from './failover.js'
import type { ConversationAdapter, RecognitionAdapter } from './types.js'

describe('provider failover', () => {
  it('opens recognition with the fallback when the primary is unavailable', async () => {
    const turn = { write: vi.fn(), finish: vi.fn(), close: vi.fn() }
    const primary: RecognitionAdapter = { openTurn: vi.fn().mockRejectedValue(new Error('down')) }
    const fallback: RecognitionAdapter = { openTurn: vi.fn().mockResolvedValue(turn) }
    const adapter = new FailoverRecognitionAdapter(primary, fallback)

    await expect(
      adapter.openTurn({ signal: new AbortController().signal, onPartial: vi.fn() }),
    ).resolves.toBe(turn)
  })

  it('uses the conversation fallback only before output has started', async () => {
    const failed: ConversationAdapter = {
      reply: async function* () {
        await Promise.reject(new Error('down'))
        yield 'unreachable'
      },
    }
    const fallback: ConversationAdapter = {
      reply: async function* () {
        yield 'Fallback reply'
      },
    }
    const adapter = new FailoverConversationAdapter(failed, fallback)

    const output: string[] = []
    for await (const chunk of adapter.reply([], new AbortController().signal, {
      scenario: 'work_meeting',
    })) {
      output.push(chunk)
    }
    expect(output).toEqual(['Fallback reply'])
  })
})
