# Avela — product and system architecture (Phase 1)

Status: **approved for implementation**
Date: 2026-12-01
Tutor persona: **Mira** (working name; brand and trademark clearance required before launch)

## 1. Product contract

Avela helps non-native speakers become clearer, more confident English speakers through a repeated loop: **practice → feedback → improve → progress**. India is the primary launch market; other markets with substantial English-learning demand follow. The interface ships in English, Spanish, and Indonesian. Lessons and spoken conversation teach English. Brand, copy, metadata, and user-facing strings must not mention competing learning products.

### Learner journey

1. Before signup, a short quiz captures goal, self-reported level, native language, and available practice time. A rules-based plan is generated immediately; an account is required to save it or use microphone practice. The pre-signup quiz uses only short-lived, non-identifying state.
2. The learner selects interview, meeting, everyday conversation, exam-style practice, or a custom topic. They see microphone and recording consent separately. A 15–17-year-old in India cannot proceed to account creation or voice processing until the guardian-consent flow is satisfied (see §8).
3. During a session, partial transcripts appear as speech arrives. Final transcript revisions are explicit. Mira responds with short, level-appropriate speech, can be interrupted, and remembers the scenario and recent turns after reconnect.
4. Each completed learner turn receives 0–9 fluency, grammar, vocabulary, and pronunciation coaching scores. The original sentence marks only defensible errors; the corrected sentence highlights edits. Explanations name a category and give one actionable reason. If confidence is too low, the app asks for a repeat rather than inventing a correction.
5. The learner speaks the corrected sentence. Word and, where supported, phoneme assessment identify what to retry. Progress rewards intelligibility and improvement, not accent conformity. Retrying is optional and unlimited within the session's usage cap.
6. The session closes with a concise summary, trend, recurring mistakes, and one recommended exercise. Exercises link back to the underlying turn and error category.

The 0–9 scale is an **internal coaching rubric**, not an official exam score. Exam-style practice must avoid claims of official certification or score equivalence.

### Success measures

Primary: completed practice minutes per weekly active learner and 7/30-day return rate. Learning: repeat-attempt improvement, reduction in recurring error rate, and human-reviewed feedback agreement. Guardrails: accent-group score disparity, false correction rate, p95 time to first audio, failed sessions, and cost per completed practice minute. Funnel: quiz completion, first practice, paid conversion, and cancellation reason.

## 2. Architecture and ownership

```mermaid
flowchart LR
  Browser[Next.js PWA / audio client] --> Web[Next.js app / BFF]
  Browser <-->|WebSocket: audio + ordered events| RT[Stateless realtime service]
  Web --> PG[(PostgreSQL)]
  Web --> Redis[(Redis)]
  RT --> Redis
  RT --> ASR[Streaming ASR adapter]
  RT --> LLM[Conversation adapter]
  RT --> TTS[Streaming TTS adapter]
  RT --> Queue[(Durable queue)]
  Queue --> Workers[Feedback / pronunciation / report workers]
  Workers --> PG
  Workers --> S3[(Encrypted audio objects)]
  Workers --> Pron[Pronunciation adapter]
  Web --> Pay[Billing adapter / merchant of record]
  Pay --> Webhook[Verified webhook inbox]
  Webhook --> PG
```

**Frontend:** Next.js App Router, strict TypeScript, Tailwind, shadcn/ui, next-intl, Clerk, and a PWA shell. Clerk is the identity and session source of truth; PostgreSQL stores only application-owned learner data linked by an external identity ID. Public marketing pages are server rendered and SEO-focused. Audio capture, playback, and transcript interaction are isolated client components. WCAG AA, keyboard use, captions, reduced motion, and mobile-first layouts are release gates.

**Realtime:** A separate Node/TypeScript service and container, initially co-hosted with the web container but deployable independently when concurrency requires it. Begin with binary WebSocket audio plus JSON control events. Benchmark iOS Safari, network handoffs, and time to first audio; adopt WebRTC only if the evidence warrants a transport change. Audio is captured with browser-supported APIs and resampled/encoded only as needed by the selected provider. The service authenticates a short-lived session token, never trusts client-reported usage, and does not hold durable state locally.

**Data and jobs:** PostgreSQL is the source of truth; Drizzle owns migrations and query types. Redis holds short-lived session checkpoints, reconnect cursors, rate-limit counters, feature-flag snapshots, and minute/token reservations. A durable queue with retries and a dead-letter facility handles scoring, exercises, reports, email, export/deletion, and archival; the lean profile uses an HTTP queue and the scale profile uses SQS. S3-compatible storage holds encrypted audio with short-lived access URLs. An outbox table makes DB writes and job publication recoverable.

**Launch infrastructure (default through the first 10,000 registered learners):** One small Mumbai host runs only the Caddy TLS proxy, Next.js container, and realtime container. PostgreSQL, Redis, the durable HTTP queue, Clerk, and S3-compatible object storage are external managed services. The host contains no durable learner data and can be rebuilt from Terraform plus the deployment manifest. Immutable images, health-checked rollback, encrypted provider connections, daily database backups, provider-side object lifecycle rules, and hard spend limits are mandatory. A single host is an accepted early-stage availability tradeoff, not a high-availability claim.

**Scale infrastructure (deferred):** The existing ECS/Fargate, multi-AZ networking, managed PostgreSQL, managed Redis, SQS, S3, CDN, secrets manager, WAF, autoscaling, and blue/green design remains the migration target. PgBouncer, read replicas, partitioning, and multiple realtime replicas are introduced only in response to measured connection, storage, or concurrency pressure. The service and adapter boundaries remain unchanged, so the lean profile does not require an application rewrite.

Move off the lean profile when load tests or production telemetry show sustained host CPU above 60%, memory above 75%, p95 event-loop delay above 50 ms, p95 voice latency approaching its SLO, more than 50 concurrent voice sessions, or an availability requirement that a single host cannot satisfy. These are review triggers, not promises that one host supports exactly 50 sessions.

### Realtime protocol and session lifecycle

- The client creates a session with an idempotency key and receives a short-lived realtime token, `session_id`, and `resume_cursor`.
- Audio frames have sequence numbers and capture timestamps. Server events have monotonically increasing sequence numbers and types such as `transcript.partial`, `transcript.final`, `tutor.audio.chunk`, `turn.completed`, `feedback.pending`, `feedback.ready`, `usage.warning`, and `session.ended`.
- Only final ASR transcript revisions create durable learner turns. The tutor response has its own turn record. Persist turns before publishing work to the queue. Duplicate messages are ignored by `(session_id, event_id)` uniqueness.
- A reconnect presents the last acknowledged server sequence. Redis restores live context; PostgreSQL reconstructs durable context if the Redis checkpoint expired. Short-lived audio buffers may be lost, which is surfaced clearly; already committed turns are never lost.
- Voice activity detection and interruption stop tutor playback and generation. Backpressure bounds buffered audio. Heartbeats, idle timeout, and explicit close settle reserved usage.
- If feedback fails or exceeds its deadline, conversation continues and `feedback.pending` remains visible until a queued worker completes it. Provider failure never silently invents scores.

### Latency budget

Measure **end of learner speech → first audible tutor sample** separately from feedback completion. Initial engineering budget: endpoint detection 150 ms, ASR finalization 150 ms, conversation first text 200 ms, TTS first chunk 150 ms, network/playback 150 ms = **800 ms**. These are hypotheses, not guarantees. Instrument p50/p95/p99 by device, network, country, and provider. The p95 objective is under 800 ms only after benchmarking confirms it is feasible; otherwise publish a measured SLO before launch. Streaming overlap should reduce total latency. Feedback and pronunciation may arrive later and have separate SLOs.

## 3. Data model and access patterns

All IDs are UUID/ULID; timestamps are UTC. All tables with learner data have `user_id` or an explicit join path and deletion policy. Text and audio may contain sensitive personal data.

| Entity                                       | Essential fields                                                                            | Main index / constraint                               |
| -------------------------------------------- | ------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| `users`                                      | Clerk identity ID, locale, country, age band, consent state, created/deleted dates          | unique Clerk identity ID                              |
| `guardian_consents`                          | child user, guardian identity/verification reference, policy version, granted/revoked dates | unique active consent per child/purpose               |
| `learning_profiles`                          | goals, native language, level, plan version                                                 | unique user                                           |
| `learning_plans`, `scenarios`                | plan steps, exercise targets; scenario key, difficulty, locale                              | user + created date; scenario key                     |
| `sessions`                                   | user, scenario, status, start/end, usage, consent snapshot, resume checkpoint               | user + start date; idempotency key                    |
| `turns` (time-partitioned)                   | session, speaker, order, transcript final, ASR confidence, timing, provider/model versions  | unique session + order; session + time                |
| `transcript_revisions`                       | turn, revision number, text, confidence, timestamps                                         | unique turn + revision                                |
| `feedback`                                   | turn, rubric version, four scores, confidence, state, structured explanations               | unique turn + rubric version                          |
| `correction_spans`, `error_occurrences`      | original/corrected offsets, category, explanation, severity                                 | turn; user + category + time                          |
| `pronunciation_attempts`                     | turn, reference text, attempt number, word/phoneme results, audio ref                       | turn + attempt                                        |
| `audio_objects`                              | owner, session/turn, object key, consent purpose, retention/deletion dates                  | user + created date; unique object key                |
| `exercise_assignments`, `progress_snapshots` | source errors, exercise state; daily/weekly scores                                          | user + state; user + period                           |
| `usage_ledger`, `quota_reservations`         | minute/token amounts, provider cost, day, status                                            | unique idempotency key; user + day                    |
| `plans`, `subscriptions`, `entitlements`     | country/currency, provider IDs, period, state, rights                                       | unique provider subscription ID; user + active period |
| `payment_events`, `outbox_events`            | provider event ID, verified payload hash, processing state; job payload                     | unique provider + event ID; pending index             |
| `data_requests`, `audit_events`              | export/deletion workflow; actor, action, metadata                                           | user + created date                                   |

Partition `turns`, `feedback`/score history, and high-volume events monthly after usage justifies it; design keys and queries for partition pruning from the first migration. Archive old partitions to encrypted storage under the retention policy. Do not put raw transcripts or audio in application logs or analytics. Cache only derived counters and short-lived context, never make Redis the sole copy of a completed turn.

## 4. Provider contracts and fallback policy

Adapters return normalized data with provider/model version, latency, request ID, billable units, and confidence where available. Configure primary and fallback per region and feature. A per-provider kill switch and a per-feature flag can disable calls immediately. All calls have bounded deadlines, jittered retries only where safe, bulkheads/concurrency caps, and circuit breakers. Paid calls carry an internal idempotency key and usage reservation. Fallback use is recorded for cost and quality analysis.

| Capability                         | Initial candidate                                   | Fallback candidate                                                            | Validation before commitment                                                              |
| ---------------------------------- | --------------------------------------------------- | ----------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Streaming ASR                      | Deepgram Flux or Nova-3                             | Azure Speech                                                                  | Accent-group word error rate, partial stability, Indian latency, data terms               |
| Conversation + structured feedback | Low-latency text LLM behind a JSON-schema validator | Second model/vendor                                                           | Turn latency, correction accuracy, cost, schema compliance                                |
| Streaming TTS                      | Deepgram Aura-2/Flux TTS                            | Azure Speech                                                                  | First-chunk latency, voice quality, India network path                                    |
| Pronunciation                      | Azure Pronunciation Assessment                      | Second assessment provider or delayed human-readable retry guidance           | Scripted word/phoneme coverage, accent fairness, cost                                     |
| Billing                            | Polar provisionally                                 | Dodo only after legal/operational review; payment adapter permits another MoR | India merchant approval, INR, local methods, recurring checkout, payout and tax treatment |

Provider names belong in infrastructure code and internal configuration only. User-facing copy and metadata use Avela and Mira. Conversation prompts, transcript/feedback schemas, and score rubrics are versioned. LLM output is untrusted: validate with Zod/JSON Schema, check span offsets against the transcript, constrain score ranges, and retry or queue on invalid output. No provider directly changes entitlements.

### Billing decision gate

The requested options are Dodo Payments or Polar. **Polar is the provisional integration target**, because its documented subscription lifecycle and webhook events support the product. However, its official materials identify Stripe as an underlying processing partner, so it does not satisfy a strict requirement to avoid Stripe anywhere in the payment chain. Its India-local checkout capabilities, merchant eligibility, and payout path must be confirmed directly before Phase 6. Dodo claims India/local-method support, but an Enforcement Directorate release dated 2026-12-01 describes an investigation involving Dodo. This is an unresolved legal/operational risk, not a finding about the outcome. Do not connect production payments to Dodo until independent legal review and merchant onboarding resolve it. Keep checkout, webhook normalization, subscription state, and entitlement logic behind an adapter. If neither candidate passes, return for an architecture decision before implementation.

Webhook handling verifies the raw-body signature and timestamp, stores the provider event ID in a unique inbox row, acknowledges only after durable receipt, and processes entitlements transactionally. Replayed or out-of-order events trigger a provider-state fetch and state-machine reconciliation. This provides effectively-once entitlement effects despite at-least-once webhook delivery.

## 5. Usage, pricing, and cost model

Start with a conservative **free daily minute cap** and a server-enforced per-user daily token/voice cost ceiling; the exact values are feature flags until actual cost and retention data exist. Paid plans can be marketed as unlimited practice only with fair-use and abuse protections clearly disclosed; no technical system can promise unbounded provider spend. Country pricing is derived from a reviewed price book, not IP address alone; checkout confirms country and currency. Never trust client price, plan, or entitlement state.

Illustrative one-minute model, in USD, before discounts and tax:

| Component                              | Assumption                                                                             |        Estimated cost |
| -------------------------------------- | -------------------------------------------------------------------------------------- | --------------------: |
| ASR                                    | 24 seconds of learner speech at $0.0065/audio minute                                   |               $0.0026 |
| TTS                                    | 500 tutor characters at $0.030/1,000 characters                                        |               $0.0150 |
| Conversation + feedback LLM            | Example planning allowance; must benchmark actual token counts and current model price |         $0.003–$0.010 |
| Pronunciation                          | Example planning allowance for one retry on some turns; obtain quote                   |         $0.002–$0.010 |
| Infrastructure, storage, queue, egress | Early planning allowance; load-dependent                                               |         $0.003–$0.010 |
| **Illustrative total**                 | Excludes payment fees, support, retries, tax, and unused capacity                      | **$0.026–$0.048/min** |

ASR and TTS rates use [Deepgram's published price list](https://deepgram.com/pricing), checked 2026-12-01. These are planning inputs, not contracted rates. Cost dashboards must use actual provider billable units and reconcile invoices. Before setting prices, model median and p95 minutes per payer, free-to-paid conversion, failed payment and refund rates, fallback traffic, and 10× burst headroom. With no budget yet, Phase 2–4 should run on minimal environments and sandbox/test credentials; production-grade infrastructure is designed here and provisioned in stages.

## 6. Reliability, observability, and release gates

- **Core SLOs:** completed session rate, time to first tutor audio, transcript finalization lag, reconnect success, and feedback completion delay. Define numeric p95/p99 targets from Phase 3 benchmarks and alert on error-budget burn.
- **Overload:** stop nonessential reports and exercise jobs first, queue feedback, use fallback providers or shorter tutor replies, then show a recoverable voice-unavailable state. Never silently continue billing minutes while audio is broken.
- **Capacity:** per-user and per-IP limits; daily minute/token/cost ledger with atomic reservations; provider concurrency caps; alert and migrate when lean-profile thresholds are crossed; autoscale the later profile on active sessions, CPU, and queue age. Load-test to 10× forecast peak before launch and publish measured bottlenecks and hard limits.
- **Observability:** OpenTelemetry traces across web, realtime, queue, and providers; structured logs without sensitive content; Sentry for client/server errors; Grafana or equivalent dashboards for SLOs, costs, and provider health. Trace IDs link a session without exposing content.
- **Recovery:** the launch profile accepts a replaceable single compute host but requires managed database restore capability, tested backups/restores, queue dead-letter replay, idempotent workers, deployment rollback, and a provider-failure drill. Multi-AZ compute becomes mandatory when the availability target justifies the scale profile. Set RPO/RTO only after restore tests.
- **Quality gates:** strict TypeScript, lint, accessibility checks, scoring/parser unit tests, session lifecycle integration tests, Playwright core-loop tests including microphone permission errors, Safari/iOS manual/device tests, and k6 load tests. Use synthetic audio and provider stubs in CI; separate contracted-provider smoke tests.

## 7. Security and privacy

Threat model the audio path, auth/session tokens, prompt injection, arbitrary custom topics, webhooks, and object access. Validate all external input with Zod and server-side authorization. Use short-lived signed realtime tokens, least-privilege IAM, managed secrets, TLS, encryption at rest with managed keys, private buckets, short-lived object URLs, CSP, CSRF protections where applicable, WAF, dependency scanning, and audit events for entitlement and deletion actions.

Consent for microphone access and consent for retaining audio are separate. A learner can practice without long-term audio retention if the selected pronunciation workflow allows transient processing. Default retention is **30 days for opted-in raw audio** and **one year for transcripts/feedback**, subject to legal review and user settings. Deletion removes audio, transcripts, derived progress, and cached state through a tracked workflow; retain only records legally required for payment/tax and document that exception. Export includes transcript, scores, corrections, attempts, and audio references/files where available. Provider data retention and training terms are a contract-selection criterion.

## 8. Age policy and India-first compliance

The owner chose **15+**. India's Digital Personal Data Protection Act defines a child as under 18 and requires verifiable parental consent before processing a child's personal data; it also restricts tracking/behavioural monitoring and targeted advertising of children. Therefore a 15–17-year-old India flow needs age gating, verified guardian consent before account/voice processing, guardian withdrawal, separate purpose records, no targeted ads, and a conservative analytics design. The pre-signup quiz for an unverified minor must remain non-identifying and transient. The implementation details require qualified India legal review before launch. Other countries need a jurisdiction policy table rather than a global assumption that 15 is sufficient.

The Act and final Rules have phased commencement, so the launch checklist must recheck the operative requirements and dates. The [Act](https://www.meity.gov.in/static/uploads/2024/02/Digital-Personal-Data-Protection-Act-2023.pdf) and [2025 Rules](https://www.meity.gov.in/static/uploads/2025/11/53450e6e5dc0bfa85ebd78686cadad39.pdf) are the primary planning references. This section is a product design constraint, not a legal opinion.

## 9. Risks and decisions

| Risk                                    | Mitigation / decision gate                                                                                                         |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Accent-biased ASR or scoring            | Evaluation set across Indian and other learner accents; human calibration; suppress low-confidence corrections; monitor score gaps |
| Tutor hallucination or harmful feedback | Schema validation, narrow rubric, scenario safety rules, sampled human review, user report control                                 |
| Under-800 ms latency infeasible         | Measure full path on India networks and iOS; overlap streaming; revise transport/provider only with benchmark evidence             |
| Provider outage or cost spike           | Adapters, circuit breakers, fallback, quotas, hard provider caps, feature kill switches, asynchronous feedback                     |
| Minor consent complexity                | Guardian verification before data processing; legal review; country policy table; launch gate                                      |
| India payment availability              | Polar checkout/merchant validation; Dodo legal review; no production billing until candidate passes                                |
| Audio privacy and deletion              | Opt-in retention, object ownership, lifecycle rules, deletion workflow, provider contract review                                   |
| Scale assumptions unknown               | Instrument first cohorts, size from actual concurrency, load-test 10× forecast before launch                                       |

### Architecture decisions for owner review

1. India-first, 15+ with verified guardian consent for Indian users under 18.
2. Separate Next.js app and stateless realtime TypeScript service; WebSocket first, benchmark before transport lock.
3. PostgreSQL/Drizzle, Redis, a durable HTTP queue, and encrypted object storage; one Mumbai host initially, with ECS/Fargate and SQS retained as the measured scale-up path.
4. Provider adapters with measured selection; no hard dependency on a single ASR/LLM/TTS vendor.
5. Polar as a **provisional** billing target, with India checkout and Stripe-dependency acceptance unresolved; Dodo held pending the current investigation and legal review.
6. Consent-based audio retention with default 30 days, plus user export and deletion.

The owner approved the lean launch profile on 2026-12-01. Phase 5 sets the launch free cap to one new session per India-local day; Phase 6 will add paid entitlement overrides. Exact payment method, prices, and SLO numbers still depend on validation in later phases.

## 10. Delivery plan

| Phase           | Reviewable output                                                             | Exit evidence                                            |
| --------------- | ----------------------------------------------------------------------------- | -------------------------------------------------------- |
| 1. Architecture | This spec, diagrams, data model, cost and risk model                          | Owner review of decisions                                |
| 2. Foundation   | Monorepo, CI, IaC baseline, auth, i18n, design system, landing/PWA shell      | Staging deploy and quality gates                         |
| 3. Voice        | Scenario flow, consent, live transcript, spoken tutor, interruption/reconnect | Desktop and iOS Safari end-to-end tests                  |
| 4. Feedback     | Scores, corrections, explanations, say-it-again assessment                    | Parsing, lifecycle, and core-loop tests                  |
| 5. Progress     | History, weak spots, exercises, daily caps                                    | Traceable exercise generation and concurrent quota tests |
| 6. Commerce     | Pre-signup quiz/plan, local price book, paywall, subscriptions                | Billing sandbox and duplicate-webhook tests              |
| 7. Hardening    | Telemetry, dashboards, chaos/load/security and restore drills                 | 10× forecast load report and incident evidence           |
| 8. Launch       | Runbooks, deletion/export, SEO/blog scaffold, support and launch checklist    | Formal launch readiness review                           |

## Primary source notes

- [Deepgram speech pricing](https://deepgram.com/pricing)
- [Azure pronunciation assessment capabilities](https://learn.microsoft.com/azure/ai-services/speech-service/how-to-pronunciation-assessment)
- [Polar subscriptions](https://polar.sh/features/subscriptions), [webhook event types](https://polar.sh/docs/api-reference/webhooks/endpoints/create), and [payment processing partner disclosure](https://polar.sh/legal/payment-processor-partners)
- [Dodo investigation release, Enforcement Directorate, 2026-12-01](https://www.enforcementdirectorate.gov.in/media/press-release-documents/bc358125-9559-4c50-a8b3-b849aa59b1a5_Draft%20Press%20release_1.pdf)
- [India Digital Personal Data Protection Act](https://www.meity.gov.in/static/uploads/2024/02/Digital-Personal-Data-Protection-Act-2023.pdf) and [2025 Rules](https://www.meity.gov.in/static/uploads/2025/11/53450e6e5dc0bfa85ebd78686cadad39.pdf)
