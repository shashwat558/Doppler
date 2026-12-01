# Avela

Avela is an AI spoken-English tutor for deliberate, real-world practice. Mira, the tutor, helps learners practise, understand corrections, retry difficult sentences, and track progress.

## Development

Requirements: Node.js 22+, pnpm 10+, and Docker for local services.

```bash
pnpm install
(cd apps/web && pnpm dlx clerk@latest init)
pnpm dev:services
pnpm db:migrate
pnpm dev
```

The web app runs at `http://localhost:3000`; the realtime service health endpoint runs at `http://localhost:4000/health`.

## Commands

- `pnpm build` — production builds for every workspace
- `pnpm lint` — ESLint
- `pnpm typecheck` — strict TypeScript checks
- `pnpm test` — unit tests
- `pnpm format:check` — formatting check

The approved architecture is in [docs/architecture.md](docs/architecture.md). Environment and deployment details are in [docs/phase-2-foundation.md](docs/phase-2-foundation.md).
