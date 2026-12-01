export class CircuitOpenError extends Error {
  constructor() {
    super('Provider circuit is open')
  }
}

export class CircuitBreaker {
  private failures = 0
  private openedUntil = 0

  constructor(
    private readonly failureThreshold = 3,
    private readonly resetAfterMs = 30_000,
  ) {}

  async run<Result>(operation: () => Promise<Result>): Promise<Result> {
    if (Date.now() < this.openedUntil) throw new CircuitOpenError()
    try {
      const result = await operation()
      this.failures = 0
      return result
    } catch (error) {
      this.failures += 1
      if (this.failures >= this.failureThreshold) this.openedUntil = Date.now() + this.resetAfterMs
      throw error
    }
  }
}

export async function retryWithJitter<Result>(
  operation: () => Promise<Result>,
  attempts = 2,
): Promise<Result> {
  let lastError: unknown
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      return await operation()
    } catch (error) {
      lastError = error
      if (attempt + 1 < attempts) {
        await new Promise((resolve) =>
          setTimeout(resolve, 100 * 2 ** attempt + Math.random() * 100),
        )
      }
    }
  }
  throw lastError
}

export function providerSignal(signal: AbortSignal, timeoutMs: number) {
  return AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)])
}
