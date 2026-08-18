# syntax=docker/dockerfile:1

# ---- deps: install exact dependencies from the lockfile (cached layer) ----
FROM node:20-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

# ---- builder: generate Prisma client and build Next.js ----
FROM node:20-alpine AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN npx prisma generate
RUN npm run build

# ---- runner: minimal production image serving the standalone output ----
FROM node:20-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0
RUN addgroup --system --gid 1001 nodejs \
    && adduser --system --uid 1001 nextjs
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
# Standalone output does NOT bundle /public — copy it so static assets (the
# logo mark and other files under /public) are actually served at runtime.
COPY --from=builder --chown=nextjs:nodejs /app/public ./public
USER nextjs
EXPOSE 3000
CMD ["node", "server.js"]

# ---- migrate: one-shot `prisma migrate deploy` runner (used on deploy) ----
# Reuses the builder layer (which already has the CLI, schema, migrations and a
# generated client) so migrations apply with the exact same Prisma version the
# app was built against. The prod compose runs this to completion before the app
# starts. It always uses `migrate deploy` (never `migrate dev`).
FROM builder AS migrate
ENV NODE_ENV=production
CMD ["npx", "prisma", "migrate", "deploy"]

# ---- cron: scheduled jobs (issue sync, overtime eval, db backup) ----
# Deliberately node-free and tiny: the jobs are shell scripts that curl the
# app's internal cron endpoints and run pg_dump. supercronic provides
# container-friendly cron (logs to stdout; no privileged cron daemon). Runs as a
# non-root user.
FROM alpine:3.21 AS cron
ENV SUPERCRONIC_VERSION=v0.2.49 \
    SUPERCRONIC_SHA1SUM=e63c11a9726b775a6a11801e81af4f3fb926aa68
# postgresql16-client matches the postgres:16 server (pg_dump/pg_restore/psql);
# tzdata lets $TZ resolve so cron fires at 02:00 APP_TIMEZONE; tini reaps PID 1.
RUN apk add --no-cache bash curl tzdata postgresql16-client tini \
    && addgroup -S -g 1001 appcron \
    && adduser -S -u 1001 -G appcron cronuser
RUN curl -fsSLO "https://github.com/aptible/supercronic/releases/download/${SUPERCRONIC_VERSION}/supercronic-linux-amd64" \
    && echo "${SUPERCRONIC_SHA1SUM}  supercronic-linux-amd64" | sha1sum -c - \
    && chmod +x supercronic-linux-amd64 \
    && mv supercronic-linux-amd64 /usr/local/bin/supercronic
WORKDIR /app
COPY scripts/cron/ ./scripts/cron/
COPY scripts/restore-backup.sh ./scripts/restore-backup.sh
COPY docker/crontab ./crontab
RUN chmod +x ./scripts/cron/*.sh ./scripts/restore-backup.sh \
    && mkdir -p /backups \
    && chown -R cronuser:appcron /backups /app
USER cronuser
ENTRYPOINT ["/sbin/tini", "--"]
# -passthrough-logs sends each job's stdout/stderr straight to the container log.
CMD ["supercronic", "-passthrough-logs", "/app/crontab"]
