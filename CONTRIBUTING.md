# Contributing to WorkLog

Thanks for your interest in improving WorkLog. This document covers how to set
up, test, and submit changes.

## Local setup

See the **Prerequisites** and setup sections in the [README](README.md) for
running the stack locally (Node.js 20, Docker Compose, `.env` from
`.env.example`). This file does not duplicate those steps.

## Before you open a pull request

Run all three checks locally and make sure they pass:

```bash
npm test            # vitest — the full service-layer test suite
npm run lint        # eslint (next lint)
npx tsc --noEmit    # TypeScript, strict mode
```

If you changed the Prisma schema, include the generated migration
(`prisma/migrations/...`) in the same PR.

## Branch and PR flow

1. Branch from `main` (or fork and branch).
2. Keep changes focused; one logical change per PR.
3. Open a pull request against `main` and fill in the PR checklist.
4. **CI must pass before a PR can be merged** — the GitHub Actions workflow
   (`.github/workflows/ci.yml`) runs typecheck, lint, tests, and a Docker build.

## Code style and conventions

WorkLog keeps a strict separation between business logic and the framework.
Match the existing patterns:

- **Business logic lives in the service layer** (`src/lib/services/*`). Services
  are framework-free factories with injected repository ports (`ports.ts`) and
  are unit-tested with in-memory fakes. New behavior belongs here, with tests.
- **Route handlers are thin** (`src/app/api/**/route.ts`): authenticate via the
  guard (`requireUser` / `requireAdmin`), validate input with a Zod schema, call
  a service, and map errors with `toErrorResponse`. No business logic in routes.
- **Money is integer cents**, always — never floats. Use the helpers in
  `money.ts`.
- **Day/period bucketing** goes through `workDateFor(instant, APP_TIMEZONE)`;
  never hardcode a timezone.
- **Every payroll-affecting mutation** is written with its audit record in the
  same transaction (via the unit of work).
- **Tests are colocated** as `*.test.ts` next to the code they cover.
- **Never commit secrets or company-specific values.** Only `.env.example` /
  `.env.production.example` (generic placeholders) are tracked; real config
  stays in gitignored `.env` files.
