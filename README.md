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
