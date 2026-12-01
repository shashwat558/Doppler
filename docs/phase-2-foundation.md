# Phase 2 — production foundation

This phase turns the approved architecture into a deployable monorepo without implementing the realtime conversation loop.

## Workspace ownership

| Workspace            | Responsibility                                                                        |
| -------------------- | ------------------------------------------------------------------------------------- |
| `apps/web`           | Localized Next.js PWA, public pages, authentication, and future learner UI            |
| `apps/realtime`      | Independently deployable stateless voice service; health/readiness only in this phase |
| `packages/contracts` | Runtime-validated types shared across service boundaries                              |
| `packages/db`        | Drizzle connection, application profile schema, and versioned SQL migrations          |
| `infra/terraform`    | India-first AWS network, compute, data, queue, and object-storage foundation          |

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

## Deployment order

1. Create the Terraform remote-state bucket, lock table, GitHub OIDC deployment role, DNS zone, and ACM certificate outside this application stack.
2. Apply staging with `enable_services=false` and `enable_data_services=false`. This creates the network, KMS key, storage, queues, ECR repositories, ECS cluster, and logs without starting paid compute/data services.
3. Push both `bootstrap` images, create application secrets in Secrets Manager, and pass their value ARNs through `web_secret_arns` and `realtime_secret_arns`.
4. Enable data services, run the migration from a controlled job, then enable ECS services.
5. Use the manual GitHub deployment workflow. It builds immutable commit-tagged images, registers new task revisions, deploys them, and waits for ECS stability. The ECS deployment circuit breaker rolls back a failed release.

Production requires an ACM certificate, two service tasks across availability zones, multi-AZ PostgreSQL, a cache replica, backups, deletion protection, private task networking, and autoscaling. Terraform refuses an HTTP-only production service.

The deployment environment must define `NEXT_PUBLIC_APP_URL` and `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` as GitHub environment variables because these public values are embedded in the browser bundle. Keep `CLERK_SECRET_KEY` and `CLERK_WEBHOOK_SIGNING_SECRET` in Secrets Manager and inject them only into the running web task; they must never be Docker build arguments.

## Phase boundary

Phase 3 will add the authenticated session-token endpoint, ordered realtime protocol, WebSocket upgrade route, Redis reconnect checkpoints, streaming ASR adapter contract, microphone UI, transcript events, tutor response streaming, interruption, and end-to-end lifecycle tests. It must not add scoring or pronunciation assessment yet.
