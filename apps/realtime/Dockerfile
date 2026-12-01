FROM node:22-alpine AS builder
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
RUN corepack enable
WORKDIR /app
COPY . .
RUN if [ -f pnpm-lock.yaml ]; then pnpm install --frozen-lockfile; else pnpm install --no-frozen-lockfile; fi
RUN pnpm --filter @avela/contracts build && pnpm --filter @avela/realtime build && pnpm deploy --filter @avela/realtime --prod /release

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
RUN addgroup --system --gid 1001 nodejs && adduser --system --uid 1001 realtime
COPY --from=builder --chown=realtime:nodejs /release ./
USER realtime
EXPOSE 4000
CMD ["node", "dist/index.js"]
