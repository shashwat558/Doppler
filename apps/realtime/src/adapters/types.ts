export interface RecognitionResult {
  text: string
  metadata?: Record<string, unknown>
}

export interface RecognitionTurn {
  write(audio: Uint8Array): Promise<void>
  finish(): Promise<RecognitionResult>
  close(): Promise<void>
}

export interface RecognitionAdapter {
  openTurn(input: {
    signal: AbortSignal
    onPartial: (text: string) => Promise<void>
  }): Promise<RecognitionTurn>
}

export interface ConversationMessage {
  role: 'learner' | 'tutor'
  text: string
}

export interface ConversationAdapter {
  reply(
    messages: ConversationMessage[],
    signal: AbortSignal,
    context: { scenario: string; customTopic?: string },
  ): AsyncIterable<string>
}

export interface SpeechSynthesisAdapter {
  readonly sampleRate: number
  synthesize(text: string, signal: AbortSignal): AsyncIterable<Uint8Array>
}
