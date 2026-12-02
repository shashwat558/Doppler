# Phase 5 — progress, weak spots, exercises, and daily access

Phase 5 turns saved feedback into a learner-facing practice history without adding another provider or service. PostgreSQL remains the source of truth, and the authenticated dashboard reads it directly from a Server Component.

## Progress model

- Ready session summaries provide the latest fluency, grammar, and vocabulary history on the existing 0–9 scale.
- Every structured feedback explanation is also normalized into `feedback_errors`, preserving its source feedback, turn, category, before/after text, and explanation.
- Weak spots group those facts by learner and category and count distinct affected turns. The dashboard never infers a weak spot from a single generated summary.
- All progress queries are ownership-scoped through the application user record. Deleted users cascade to derived progress and exercises.

## Personalised exercises

An exercise is assigned only when the same error category appears in at least two distinct learner turns. The assignment stores its source turn, original sentence, corrected target, and category. This makes every exercise explainable and avoids an extra language-model call.

Only one active assignment per category is shown at a time. Completing it is an authenticated server mutation. A later recurrence can create a new assignment from a newer correction.

## Daily free practice

The lean launch policy permits one new free practice session per learner per India-local calendar day. `daily_practice_usage` has a unique learner/date key, and session creation takes a transaction-scoped advisory lock before checking and incrementing the counter. Two concurrent requests therefore cannot both pass the cap.

Retries with the same idempotency key return the existing session and do not consume another allowance. The reset offset is configured as `FREE_DAILY_RESET_UTC_OFFSET_MINUTES=330` for the India launch. Phase 6 will resolve this policy from the learner's entitlement and billing country so paid plans can bypass the free cap.

## Failure behavior

- A reached cap returns HTTP 429 with a stable `daily_limit` code and reset timestamp.
- The practice screen releases the microphone and presents a localized, non-retryable daily-limit state.
- Progress can be rebuilt from durable feedback if derived rows ever need repair.
- Exercise generation is idempotent through database uniqueness constraints.

## Verification

Integration coverage creates simultaneous session requests and verifies exactly one succeeds. It also creates the same error category in two distinct turns, verifies the weak-spot count and traceable exercise, completes the exercise under the owning identity, and verifies it leaves the active list.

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

Phase 6 will add the pre-signup onboarding plan, country price book, paid entitlements, checkout, and idempotent subscription webhooks. The payment provider remains an owner-reviewed architecture decision before implementation.
