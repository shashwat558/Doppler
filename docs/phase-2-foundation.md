# Phase 2 — production foundation

This phase turns the approved architecture into a deployable monorepo without implementing the realtime conversation loop.

## Workspace ownership

| Workspace            | Responsibility                                                                        |
| -------------------- | ------------------------------------------------------------------------------------- |
| `apps/web`           | Localized Next.js PWA, public pages, authentication, and future learner UI            |
| `apps/realtime`      | Independently deployable stateless voice service; health/readiness only in this phase |
| `packages/contracts` | Runtime-validated types shared across service boundaries                              |
| `packages/db`        | Drizzle connection, application profile schema, and versioned SQL migrations          |
| `deploy/lean`        | Default single-host runtime, TLS proxy, rollback deployment, and secret template      |
| `infra/lean`         | Minimal Mumbai host, static IP, snapshots, and restricted firewall                    |
| `infra/terraform`    | Deferred multi-AZ scale profile; not approved for initial provisioning                |

## Local setup

1. Install Node.js 22 and pnpm 10.
2. Run `pnpm install`.
3. Run `pnpm dlx clerk@latest init` from `apps/web`, or copy `.env.example` to `apps/web/.env.local` and add Clerk development keys.
4. Start PostgreSQL and Redis with `pnpm dev:services`.
5. Apply the application identity schema with `pnpm db:migrate`.
6. Run `pnpm dev`.

Run `pnpm test:integration` after the database migration to verify webhook idempotency, event ordering, and soft deletion against PostgreSQL.

The public app is available at `http://localhost:3000/en`, with `/es` and `/id` locale variants. The realtime foundation listens on port 4000. Configure the allowed sign-in methods in the Clerk dashboard.

Clerk owns credentials, verified contact methods, sessions, and account recovery. The local `users` table stores application-only fields and a stable `clerk_id` link. A signed webhook at `/api/webhooks/clerk` synchronizes profile changes and soft deletion. Its durable inbox makes redelivery idempotent, while `identity_version` prevents an older event from replacing newer state. Configure the endpoint for `user.created`, `user.updated`, and `user.deleted`, then set `CLERK_WEBHOOK_SIGNING_SECRET`.

## Lean deployment order

1. Create the managed PostgreSQL, Redis, HTTP queue, and object-storage resources in regions closest to India. Keep their free tiers only for the private pilot; upgrade before promising an uptime SLA.
2. Query the current Lightsail blueprint/bundle catalog and price, review `infra/lean`, then apply it. No resource is created merely by this repository existing.
3. Point the application domain at the static IP and create `/opt/avela/runtime.env` from the secret template with mode `0600`.
4. Configure the GitHub `production` environment described in `deploy/lean/README.md` and run “Deploy lean production”. Images are commit-addressed; the workflow checks HTTPS health and rolls back to the previous image set on failure.
5. Apply database migrations as a separate controlled job before deploying code that depends on a new schema.

The deployment environment defines `NEXT_PUBLIC_APP_URL` and `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` as GitHub variables because these public values are embedded in the browser bundle. Runtime secrets are stored only in the host's restricted `runtime.env`; they are never Docker build arguments or workflow artifacts.

As of 2026-12-01, the selected entry path can start with a small Mumbai Lightsail instance, while current free tiers provide limited PostgreSQL, Redis, queue, and object-storage capacity. Free tiers have no production SLA and can suspend, archive, throttle, or change limits. Configure usage alerts and upgrade before public traffic makes those limits unsafe. Current assumptions must be rechecked immediately before provisioning:

- AWS Lightsail Linux pricing and Mumbai availability: <https://aws.amazon.com/lightsail/pricing/> and <https://docs.aws.amazon.com/lightsail/latest/userguide/understanding-regions-and-availability-zones-in-amazon-lightsail.html>
- Managed PostgreSQL limits: <https://neon.com/pricing>
- Redis and queue limits: <https://upstash.com/pricing/redis> and <https://upstash.com/pricing/qstash>
- S3-compatible object storage pricing: <https://developers.cloudflare.com/r2/pricing/>

The deferred `infra/terraform` profile keeps both service and data flags disabled in committed configuration. Enabling it requires a new architecture and cost review.

## Phase boundary

Phase 3 will add the authenticated session-token endpoint, ordered realtime protocol, WebSocket upgrade route, Redis reconnect checkpoints, streaming ASR adapter contract, microphone UI, transcript events, tutor response streaming, interruption, and end-to-end lifecycle tests. It must not add scoring or pronunciation assessment yet.
