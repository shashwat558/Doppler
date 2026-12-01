import type {
  ConversationAdapter,
  ConversationMessage,
  RecognitionAdapter,
  SpeechSynthesisAdapter,
} from './types.js'

export class FailoverRecognitionAdapter implements RecognitionAdapter {
  constructor(
    private readonly primary: RecognitionAdapter,
    private readonly fallback: RecognitionAdapter,
  ) {}

  async openTurn(input: Parameters<RecognitionAdapter['openTurn']>[0]) {
    try {
      return await this.primary.openTurn(input)
    } catch {
      return this.fallback.openTurn(input)
    }
  }
}

export class FailoverConversationAdapter implements ConversationAdapter {
  constructor(
    private readonly primary: ConversationAdapter,
    private readonly fallback: ConversationAdapter,
  ) {}

  async *reply(
    messages: ConversationMessage[],
    signal: AbortSignal,
    context: Parameters<ConversationAdapter['reply']>[2],
  ) {
    let emitted = false
    try {
      for await (const chunk of this.primary.reply(messages, signal, context)) {
        emitted = true
        yield chunk
      }
      return
    } catch (error) {
      if (emitted || signal.aborted) throw error
    }
    yield* this.fallback.reply(messages, signal, context)
  }
}

export class FailoverSpeechSynthesisAdapter implements SpeechSynthesisAdapter {
  readonly sampleRate: number

  constructor(
    private readonly primary: SpeechSynthesisAdapter,
    private readonly fallback: SpeechSynthesisAdapter,
  ) {
    if (primary.sampleRate !== fallback.sampleRate) {
      throw new Error('Speech synthesis adapters must use the same sample rate')
    }
    this.sampleRate = primary.sampleRate
  }

  async *synthesize(text: string, signal: AbortSignal) {
    let emitted = false
    try {
      for await (const audio of this.primary.synthesize(text, signal)) {
        emitted = true
        yield audio
      }
      return
    } catch (error) {
      if (emitted || signal.aborted) throw error
    }
    yield* this.fallback.synthesize(text, signal)
  }
}
