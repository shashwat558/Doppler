# Phase 3 — realtime conversation and live transcript

Phase 3 delivers the conversation path without feedback scoring. An authenticated learner can choose a scenario, grant microphone access, speak in 16 kHz mono PCM, see partial and final transcripts, receive Mira's streamed text and voice response, interrupt the response, and reconnect without losing completed turns.

## Request path

```text
Browser                Next.js web               Realtime service          External adapters
   | POST session          |                            |                          |
   | Clerk + idempotency   |                            |                          |
   |<-- scoped JWT + WS ---|                            |                          |
   |---------------- client.hello + checkpoint ------->| verify short-lived JWT  |
   |---------------- PCM audio frames ---------------->|------ streaming ASR ---->|
   |<------- ordered partial/final transcript ---------|                          |
   |                                                   |------ streamed LLM ----->|
   |<------------- tutor text deltas ------------------|                          |
   |                                                   |------ streaming TTS ---->|
   |<---------------- raw PCM voice -------------------|                          |
```

The session JWT expires after two minutes and contains only the internal user id, Clerk id, session id, locale, and selected scenario. It is sent in the first WebSocket message rather than the URL, keeping credentials out of proxy access logs. Reconnects request a new token with the original idempotency key and replay only events after the browser's last sequence.

## Durable state

- PostgreSQL stores one idempotent `practice_sessions` row and ordered final learner/tutor `turns`.
- Redis assigns event sequence numbers atomically and retains the latest 500 session events for 24 hours.
- The browser sends only live audio in Phase 3. Audio retention and user-deletable object storage remain disabled until their consent and lifecycle policy are implemented.
- Conversation history is reconstructed from final transcript events after a reconnect. An interrupted, unfinished audio turn is intentionally restarted rather than replayed.

## Provider boundary and degradation

Speech recognition, conversation generation, and speech synthesis implement separate interfaces. Production configuration rejects mock adapters and requires primary plus fallback endpoints. Each remote path has a timeout, jittered retry before streaming begins, and a circuit breaker. Failover occurs only before output is emitted, preventing duplicate transcript, text, or audio fragments.

If speech synthesis fails, the text reply remains usable. If recognition fails, the current turn can be retried without ending the session. Turn persistence errors are logged while the active conversation continues; the phase 7 observability work will add alerting and durable repair jobs.

## Browser behavior

- Microphone permission is requested from an explicit learner action with a clear consent explanation.
- An AudioWorklet downsamples input to 16 kHz PCM and avoids container differences across Chromium and Safari.
- The output audio context is unlocked by the same user action for iOS playback restrictions.
- The interface is keyboard accessible, mobile-first, and localized in English, Spanish, and Indonesian.
- Unexpected disconnects use capped exponential backoff and a server checkpoint. Four failed reconnects end in a clear recoverable state.

## Local verification

1. Start PostgreSQL and Redis with `pnpm dev:services`.
2. Apply migrations with `pnpm db:migrate`.
3. Add the Clerk keys and `REALTIME_TOKEN_SECRET` to the local environment.
4. Leave the three provider selectors as `mock` for a no-cost deterministic local loop, or configure the neutral streaming endpoint variables in `.env.example`.
5. Run `pnpm dev`, sign in, and open `/{locale}/practice`.

Automated coverage validates protocol schemas, short-lived tokens, idempotent database writes, provider failover, microphone permission errors, a complete authenticated WebSocket turn, monotonically ordered events, and reconnect replay. The repository-wide lint, typecheck, unit tests, database integration tests, and production build are the phase exit gates.

## Phase boundary

Phase 4 will add schema-validated feedback scores, marked corrections and explanations, plus the "say it again" pronunciation assessment. It must reuse the durable session/turn model and must not move scoring onto the latency-critical audio path.
