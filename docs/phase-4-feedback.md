# Phase 4 — feedback and deliberate retry

Phase 4 moves scoring off the realtime conversation path while keeping feedback attached to the exact learner turn. Every completed learner turn receives schema-validated scores, marked corrections, short explanations, and a corrected sentence to repeat. Session completion produces a durable aggregate summary.

## Processing path

```text
Learner turn              Durable job                 Web app                  Retry service
    | persist transcript      |                          |                          |
    | create queued feedback  |                          |                          |
    | publish idempotent job ->| generate + validate     |                          |
    |                         | save ready result ------>| poll owned turn          |
    |<-------------------------- conversation continues |                          |
    | choose "say it again" -------------------------->| reserve attempt          |
    |--------------------------- 16 kHz PCM --------------------------------------->|
    |<-------------------------- word/phoneme result + 0–9 score ------------------|
```

The conversation never waits for feedback generation. Queue or scoring failures leave the session usable, transition the feedback row to a retryable state, and can be retried without creating a second paid generation.

## Structured feedback

- Public contracts accept 0–9 scores in 0.5 increments for fluency, grammar, vocabulary, and pronunciation.
- Text-only generation must set pronunciation to `null`; the score is populated only by an audio assessment.
- Original markup must concatenate exactly to the stored transcript. Corrected markup must concatenate exactly to the corrected sentence.
- Explanations use a bounded category vocabulary so recurring mistakes can become Phase 5 weak spots and exercises.
- Model responses are constrained by a JSON schema and validated again before persistence.
- Provider calls use a timeout, jittered retries, a circuit breaker, and a configured fallback in production.

## Durable jobs and idempotency

`turn_feedback` has one row per learner turn. A database compare-and-set claims only queued or failed work, limits generation attempts, and makes duplicate queue deliveries harmless. Managed-queue signatures are verified against the public callback URL. Local bearer dispatch is allowed only outside production.

`session_feedback` has one row per session. Its job waits until every learner turn has ready feedback, then computes score averages, strengths, and recurring categories without another model call. This reduces cost and keeps the summary mathematically consistent with the visible turn cards.

## Pronunciation retries

The browser reuses the consented microphone stream and sends a separate `pronunciation.start` / binary PCM / `pronunciation.stop` exchange. The server resolves the corrected sentence from PostgreSQL; it never accepts reference text supplied by the browser.

Each turn allows at most five reserved attempts and each recording is capped at 15 seconds. Attempts store the trusted reference sentence, normalized 0–9 overall score, 0–100 accuracy/fluency/completeness measures, word scores, optional phoneme scores, provider model, and audio byte count. Raw retry audio is not retained in this phase.

The local deterministic adapter verifies the complete workflow but deliberately does not claim acoustic accuracy. Production configuration rejects it. The approved production adapter sends the bounded recording to a scripted short-audio assessment endpoint and maps its comprehensive full-text, word, and available phoneme scores into the public contract. A separately configured region/key pair provides failover.

## Privacy and access

- Feedback read routes require the authenticated identity to own the parent session.
- Job routes require a valid queue signature and reject malformed payloads as non-retryable.
- Reference text is derived from an owned session and a ready learner-turn correction.
- Retry audio is bounded in memory, sent only to the assessment adapter, and discarded after the result.
- No raw audio object is created until the retention, consent, encryption, deletion, and lifecycle work is explicitly enabled.

## Verification

Automated coverage validates exact correction markup, bounded pronunciation contracts, structured provider output, circuit opening, durable claims, identity-scoped reads, session aggregation, attempt idempotency, the five-attempt cap, a full authenticated retry exchange, and localized message completeness.

The phase exit commands are:

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm test:integration
pnpm format:check
pnpm build
```

## Phase boundary

Phase 5 will use the durable category history and assessment attempts for progress charts, weak-spot ranking, targeted exercise generation, and daily usage limits. It must not begin until Phase 4 passes a real-provider pronunciation acceptance test.
