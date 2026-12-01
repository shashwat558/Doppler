# Lean deployment

This is the default launch profile through the first 10,000 registered learners, provided measured concurrency remains within one host's tested capacity. It runs the web app, realtime service, and TLS proxy on one small Mumbai host. PostgreSQL, Redis, the durable HTTP queue, and object storage remain managed external services so the host is disposable.

## Host bootstrap

1. Apply `infra/lean` only after reviewing the plan and current Lightsail bundle price.
2. Point the application domain's A record at the Terraform `static_ip` output.
3. Copy this directory to `/opt/avela` on the host.
4. Copy `runtime.env.example` to `runtime.env`, fill the secrets, then run `chmod 600 runtime.env`.
5. Configure the GitHub `production` environment variables and secrets described below.

The deployment workflow uploads `compose.yaml` and `Caddyfile`, pulls immutable commit-tagged images, checks both container health and the public HTTPS endpoint, and restores the previous image set if the check fails. Database migrations remain a separate controlled step.

## GitHub environment configuration

Variables: `APP_DOMAIN`, `ACME_EMAIL`, `NEXT_PUBLIC_APP_URL`, and `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`.

Secrets: `DEPLOY_HOST`, `DEPLOY_USER`, `DEPLOY_SSH_PRIVATE_KEY`, `DEPLOY_SSH_KNOWN_HOSTS`, `GHCR_READ_USERNAME`, and `GHCR_READ_TOKEN`.

The GHCR token needs package-read access only. Restrict SSH at the Lightsail firewall to known operator and GitHub runner ranges when operationally possible. Never commit `runtime.env`.

## Scaling trigger

Move services off this profile when load tests or production telemetry show any of: sustained host CPU above 60%, memory above 75%, p95 event-loop delay above 50 ms, p95 voice turn latency approaching the SLO, more than 50 concurrent voice sessions, or availability requirements that one host cannot meet. Scale the realtime service first; migrate to `infra/terraform` only after an explicit architecture review.
