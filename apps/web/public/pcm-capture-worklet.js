class PcmCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super()
    this.phase = 0
    this.targetSampleRate = 16000
  }

  process(inputs) {
    const input = inputs[0]?.[0]
    if (!input) return true

    const output = []
    for (const sample of input) {
      this.phase += this.targetSampleRate
      if (this.phase >= sampleRate) {
        this.phase -= sampleRate
        const clamped = Math.max(-1, Math.min(1, sample))
        output.push(clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff)
      }
    }
    if (output.length > 0) {
      const pcm = Int16Array.from(output)
      this.port.postMessage(pcm.buffer, [pcm.buffer])
    }
    return true
  }
}

registerProcessor('pcm-capture', PcmCaptureProcessor)
