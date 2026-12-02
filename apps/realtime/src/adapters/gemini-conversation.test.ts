import { afterEach, describe, expect, it, vi } from 'vitest'

import { GeminiConversationAdapter } from './gemini-conversation.js'

afterEach(() => vi.restoreAllMocks())

describe('Gemini conversation adapter', () => {
  it('streams only model text deltas from interaction events', async () => {
    const body = [
      'event: interaction.created',
      'data: {"event_type":"interaction.created"}',
      '',
      'event: step.delta',
      'data: {"event_type":"step.delta","delta":{"type":"thought_signature"}}',
      '',
      'event: step.delta',
      'data: {"event_type":"step.delta","delta":{"type":"text","text":"Nice work. "}}',
      '',
      'event: step.delta',
      'data: {"event_type":"step.delta","delta":{"type":"text","text":"What happened next?"}}',
      '',
      'event: done',
      'data: [DONE]',
      '',
    ].join('\n')
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(body, { status: 200 }))
    const adapter = new GeminiConversationAdapter({
      baseUrl: 'https://language.example.test/v1beta/',
      apiKey: 'secret',
      model: 'fast-model',
    })

    const deltas: string[] = []
    for await (const delta of adapter.reply(
      [{ role: 'learner', text: 'I completed the project.' }],
      new AbortController().signal,
      { scenario: 'work_meeting' },
    )) {
      deltas.push(delta)
    }

    expect(deltas).toEqual(['Nice work. ', 'What happened next?'])
    const request = fetchSpy.mock.calls[0]
    expect(String(request?.[0])).toBe('https://language.example.test/v1beta/interactions')
    const payload = JSON.parse(String((request?.[1] as RequestInit | undefined)?.body)) as Record<
      string,
      unknown
    >
    expect(payload).toMatchObject({ model: 'fast-model', stream: true, store: false })
    expect(payload.system_instruction).toContain('Mira')
  })
})
