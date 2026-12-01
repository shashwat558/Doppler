import type {
  ConversationAdapter,
  RecognitionAdapter,
  RecognitionTurn,
  SpeechSynthesisAdapter,
} from './types.js'

export class MockRecognitionAdapter implements RecognitionAdapter {
  constructor(private readonly transcript: string) {}

  async openTurn({ signal, onPartial }: Parameters<RecognitionAdapter['openTurn']>[0]) {
    let bytesReceived = 0
    const turn: RecognitionTurn = {
      write: async (audio) => {
        if (signal.aborted) throw signal.reason
        bytesReceived += audio.byteLength
        if (bytesReceived === audio.byteLength) await onPartial(this.transcript.slice(0, 18))
      },
      finish: async () => ({ text: this.transcript, metadata: { adapter: 'mock' } }),
      close: async () => {},
    }
    return turn
  }
}

export class MockConversationAdapter implements ConversationAdapter {
  async *reply(
    _messages: Parameters<ConversationAdapter['reply']>[0],
    signal: AbortSignal,
    _context: Parameters<ConversationAdapter['reply']>[2],
  ) {
    void _context
    for (const chunk of ['That sounds useful. ', 'Can you tell me a little more about it?']) {
      if (signal.aborted) return
      yield chunk
    }
  }
}

export class MockSpeechSynthesisAdapter implements SpeechSynthesisAdapter {
  readonly sampleRate = 24_000

  async *synthesize(_text: string, signal: AbortSignal) {
    if (signal.aborted) return
    yield new Uint8Array(0)
  }
}
