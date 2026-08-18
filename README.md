# WorkLog

**A self-hosted, task-based timesheet and payroll tool that ties time tracking to GitHub issues.**

[![CI](https://github.com/kiana-moh/WorkLog/actions/workflows/ci.yml/badge.svg)](https://github.com/kiana-moh/WorkLog/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

<!-- Replace with a real screenshot: see docs/screenshots/README -->
![WorkLog admin dashboard](docs/screenshots/dashboard.png)

## Why WorkLog

Spreadsheet timesheets record clock-in and clock-out but not what the time was spent on, so there is no visibility into cost per project. WorkLog makes every time entry task-based and ties it to a GitHub issue, so an admin can see hours and cost per issue, per person, and per day.

## Features

- Task-based time tracking — start and finish work on a task, not just clock in and out.
- GitHub issue integration — log time against real issues, with a read-only sync of the org's open issues.
- Per-employee payroll — pay computed from clocked time, with a configurable daily overtime threshold and admin approval.
- Admin dashboards — spend per day, spend per issue, and hours per employee.
- Weekly calendar with click-to-edit clock-in/out and task times.
- Full audit trail on every time edit.
- Microsoft Entra ID single sign-on with role-based access.
- Self-hostable via Docker, with no cloud dependency.

### Engineering

- Money is stored and computed as integer cents; no floating-point value ever touches money.
- All business logic lives in a framework-independent, unit-tested service layer (222 tests).
- Data-integrity invariants are enforced at the database — partial unique indexes and check constraints — not only in application code.
- Every payroll-affecting edit is written with an append-only audit record in the same transaction.

## Getting started

To run WorkLog locally or deploy it, follow the setup instructions below. The sections that follow this introduction are the full operator's guide — deployment, TLS, backups, and CI.

---

# Worklog

Self-hosted internal timesheet and payroll-visibility tool for your company It
handles payroll data, so correctness and data integrity take priority over
speed of delivery.

**Stack:** Next.js 14 (App Router), TypeScript (strict), Tailwind CSS, Prisma
ORM, PostgreSQL 16, NextAuth v5 (Microsoft Entra ID). Runs on-premise via Docker
Compose.

## Prerequisites

- Node.js 20
- Docker + Docker Compose

## Local development

```bash
cp .env.example .env      # then fill in real values
docker compose up --build
```

The app is served at **http://localhost:3100** (host port 3100 maps to the
container's 3000). It fails to boot with a clear error if any required
environment variable is missing or malformed — see `src/lib/env.ts` and
`.env.example`.

The Postgres data persists in the named volume `worklog_pgdata`.

### Database and migrations

Migrations are committed under `prisma/migrations/` and applied with Prisma
Migrate. Never use `prisma db push` beyond throwaway local experiments.

```bash
npm run db:migrate        # prisma migrate dev — create/apply during development
npm run db:studio         # Prisma Studio
```

Production (and CI) apply migrations with `npx prisma migrate deploy`, which runs
the committed files in order and never generates new ones.

> The generated Prisma client lives in `src/generated/prisma/` and is
> **gitignored**. Run `npx prisma generate` after cloning and after any schema
> change — `prisma migrate dev` does **not** regenerate it. `tsc` fails without
> it.

### First admin

Everyone signs in via Entra as an `EMPLOYEE`. To grant the first administrator,
have them sign in once (creating their user row), then promote them:

```bash
npm run bootstrap:admin -- <their-email>
```

## Production deployment (on-premise, LAN-only)

Worklog runs on the internal Ubuntu server **your-server** (static
`203.0.113.10`), reachable only inside your network or over the existing VPN.
**Nothing is exposed to the public internet.** The box is shared with other
Docker workloads, so the stack is namespaced under its own project (`worklog`)
and network (`worklog_net`), every service is resource-limited, and only Nginx
binds a host port.

### Architecture

```
LAN / VPN ──HTTPS──▶ nginx ──HTTP (private net)──▶ app (Next.js) ──▶ db (Postgres 16)
                      (only LAN-reachable service)        ▲
                                                          │ internal cron endpoints
                                              cron (supercronic) ── nightly sync / overtime / backup
                                                          │
                                                      backups volume  (point at separate storage)
```

The compose stack is three files:

| File | Role |
| ---- | ---- |
| `docker-compose.yml` | Base: `db` + `app`, no host ports, no secrets. |
| `docker-compose.override.yml` | **Dev only** (auto-loaded): host ports `3100`/`5432`, `env_file: .env`. |
| `docker-compose.prod.yml` | Prod: adds `nginx`, `cron`, one-shot `migrate`, resource limits, log rotation, `worklog_net`, `env_file: .env.production`. |

### Config values (fill/confirm before deploying)

Set these in `.env.production` (copy from `.env.production.example`):

| Value | Meaning |
| ----- | ------- |
| `WORKLOG_HOST` | Internal hostname, e.g. `worklog.example.internal`. Used for the cert CN/SAN, `NEXTAUTH_URL`, and the Entra redirect URI. |
| `WORKLOG_IP` | `203.0.113.10` (confirmed static; pinned by the box's `99-static.yaml`). |
| `NGINX_HTTPS_PORT` / `NGINX_HTTP_PORT` | Host ports for Nginx. **Confirm they are free first** — the box is crowded: `ss -tlnp | grep -E ':(80\|443)\b'`. If taken, pick free alternates and record them here. |

### First-time deploy

1. **Internal DNS.** Add `WORKLOG_HOST → 203.0.113.10` to your internal DNS,
   or add hosts-file entries on the four client machines as a fallback:
   ```
   203.0.113.10  worklog.example.internal
   ```
   The box's IP is already pinned in its netplan `99-static.yaml`.

2. **Confirm host ports are free** (the box is busy):
   ```bash
   ss -tlnp | grep -E ':(80|443)\b'    # if 80/443 are taken, set NGINX_*_PORT
   ```

3. **Fill `.env.production`:**
   ```bash
   cp .env.production.example .env.production
   chmod 600 .env.production
   # Generate strong secrets:
   openssl rand -base64 48    # -> NEXTAUTH_SECRET
   openssl rand -base64 32    # -> CRON_SECRET
   # Set a strong POSTGRES_PASSWORD, the Entra AZURE_AD_* values, GITHUB_TOKEN,
   # WORKLOG_HOST and NEXTAUTH_URL (https://WORKLOG_HOST).
   ```

4. **Generate the self-signed TLS certificate** (see [TLS](#tls-certificate)):
   ```bash
   WORKLOG_HOST=worklog.example.internal ./scripts/gen-selfsigned-cert.sh
   ```

5. **Bring up the stack.** Migrations apply automatically first (the one-shot
   `migrate` service runs `prisma migrate deploy` — never `migrate dev` — and the
   app waits for it to finish):
   ```bash
   docker compose --env-file .env.production \
     -f docker-compose.yml -f docker-compose.prod.yml -p worklog \
     up -d --build
   ```

6. **Create the first admin** (after they have signed in once via Entra):
   ```bash
   docker compose --env-file .env.production \
     -f docker-compose.yml -f docker-compose.prod.yml -p worklog \
     run --rm -e DATABASE_URL="postgresql://$POSTGRES_USER:$POSTGRES_PASSWORD@db:5432/$POSTGRES_DB?schema=public" \
     migrate npm run bootstrap:admin -- <their-email>
   ```
   (The `migrate` image carries the app source and `tsx`, so it can run the
   bootstrap script against the in-network database.)

### Entra ID (Azure AD) configuration for production

In your Entra tenant's app registration:

1. **Add the production redirect URI** (Authentication → Web → Redirect URIs):
   ```
   https://WORKLOG_HOST/api/auth/callback/microsoft-entra-id
   ```
2. Confirm **`NEXTAUTH_URL=https://WORKLOG_HOST`** in `.env.production` (must be
   `https` and match the hostname exactly, or callbacks will not resolve).
3. On the **Enterprise Application**, set **Assignment required = Yes** and assign
   the **Worklog Users** group. This is the outer access gate — it is
   especially important here because anyone on the LAN can reach the host, so
   reaching the login page must not imply being able to sign in.

### TLS certificate

The proxy terminates HTTPS. Generate a self-signed cert (RSA 2048, SAN covers the
hostname **and** the IP, which modern browsers require):

```bash
WORKLOG_HOST=worklog.example.internal ./scripts/gen-selfsigned-cert.sh
# writes docker/nginx/certs/worklog.crt and worklog.key
```

**Suppress browser warnings on the four client machines** by installing
`docker/nginx/certs/worklog.crt` into each machine's trusted roots:

- **Windows:** `certutil -addstore -f Root worklog.crt` (elevated), or
  Manage Computer Certificates → Trusted Root Certification Authorities → Import.
- **macOS:** Keychain Access → System → import → set to *Always Trust*.
- **Linux:** copy to `/usr/local/share/ca-certificates/worklog.crt` and run
  `sudo update-ca-certificates`.

**Installing a real certificate later** (internal CA or Let's Encrypt DNS-01)
requires replacing **exactly two files** — nothing else changes:

```
docker/nginx/certs/worklog.crt      # full chain
docker/nginx/certs/worklog.key      # private key
```
Then `docker compose ... restart nginx`. The `location /.well-known/
acme-challenge/` block in `docker/nginx/default.conf` is reserved for HTTP-01 if
you go that route.

### Backups and restore

The `cron` service dumps the database nightly (**02:30** business time) with
`pg_dump -Fc` (compressed, custom format) to the `worklog_backups` volume,
keeping the newest `BACKUP_RETENTION_DAILY` (default **14**) and pruning older.

> **Point backups at separate physical storage.** A dump on the same disk as the
> database does not survive that disk failing. In `docker-compose.prod.yml`,
> replace the `worklog_backups` named volume on the `cron` service with a bind
> mount to a second disk or NAS path, e.g. `- /mnt/backups/worklog:/backups`
> (the target must be writable by uid `1001`, the cron user).

**Run a backup on demand:**
```bash
docker compose ... -p worklog exec cron bash /app/scripts/cron/backup-db.sh
```

**Restore a dump** (DESTRUCTIVE — overwrites the target; refuses without
`--confirm`):
```bash
docker compose ... -p worklog exec \
  -e PGPASSWORD="$POSTGRES_PASSWORD" cron \
  bash /app/scripts/restore-backup.sh \
    --file /backups/worklog-YYYYMMDDTHHMMSSZ.dump \
    --database "$POSTGRES_DB" --host db --user "$POSTGRES_USER" --confirm
```

**Verify a backup actually restores** (a backup that has never been restored is
not a backup). This dumps the live DB, restores it into a throwaway Postgres, and
compares per-table row counts:
```bash
PROJECT=worklog ./scripts/verify-restore-roundtrip.sh
# ends with "RESTORE VERIFICATION: PASS" when every table's count matches
```

### Reading logs

Logs use the `json-file` driver with rotation (`max-size: 10m`, `max-file: 5`),
so they cannot fill the disk.

```bash
docker compose ... -p worklog logs -f app        # app
docker compose ... -p worklog logs -f nginx      # proxy / TLS
docker compose ... -p worklog logs -f cron       # scheduled jobs (start/finish/outcome)
docker compose ... -p worklog logs migrate       # last migration run
```

### Forcing a GitHub sync

The issue cache refreshes automatically nightly (**02:00** business time). To
refresh immediately:

- **In-app:** any signed-in user can use **Refresh from GitHub** in the task
  picker (or an admin on the **GitHub sync** page). It is rate-limited to one
  refresh per user per minute and is read-only.
- **From the shell** (triggers the same internal job the cron uses):
  ```bash
  docker compose ... -p worklog exec cron bash /app/scripts/cron/sync-github-issues.sh
  ```

### Updating to a new version

Deploys are a **manual command on the box** — there is no deploy automation
reaching into the network.

```bash
git pull
docker compose --env-file .env.production \
  -f docker-compose.yml -f docker-compose.prod.yml -p worklog \
  up -d --build          # rebuilds images; the migrate service runs
                         # `prisma migrate deploy` before the app starts
```

`prisma migrate deploy` (never `migrate dev`) applies committed migrations in
order. Take a backup first (or rely on the nightly one) before a schema change.

## Continuous integration

Every push (any branch) and every pull request to `master` runs
`.github/workflows/ci.yml`. There is **no deploy automation** — updating the
on-premise machine remains a manual `docker compose up --build`. CI runs three
jobs, all of which must pass:

| Job            | What it checks |
| -------------- | -------------- |
| **verify**     | `npm ci`, `npx prisma generate`, `npx tsc --noEmit`, `npm run lint`, `npx vitest run`. |
| **migrations** | Applies committed migrations to a fresh `postgres:16` with `prisma migrate deploy`, confirms `prisma migrate status` is up to date, and asserts the four Step-2 integrity invariants survived (the two partial unique indexes and the two `CHECK` constraints). |
| **docker-build** | Builds the production Docker image with **no secrets present**, catching any regression where a module reads `env` at import time and breaks the secret-less build. The image is not pushed anywhere. |

### Running the checks locally

```bash
npm ci
npx prisma generate       # required before typecheck (client is gitignored)
npx tsc --noEmit          # typecheck
npm run lint              # ESLint (next lint)
npm test                  # vitest (non-watch in CI; use `npx vitest run` to force it)
docker compose up --build # exercises the production image build end to end
```

### Branch protection

A workflow file cannot enforce that checks pass before a merge — that is a
GitHub repository setting. A repository admin must enable it:

1. **Settings → Branches → Add branch ruleset** (or classic branch protection)
   for `master`.
2. **Require status checks to pass before merging**, and select:
   - `Verify (typecheck, lint, test)`
   - `Migrations apply cleanly`
   - `Docker image builds (no secrets)`
3. Recommended: **Require a pull request before merging** and **Require branches
   to be up to date before merging**.

Until this is enabled, CI reports status but does not block merges.

## Dependencies

`.github/dependabot.yml` opens weekly dependency-update pull requests, grouped
into one PR for npm and one for GitHub Actions to keep review load low.
