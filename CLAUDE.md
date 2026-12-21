# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

@AGENTS.md

The working agreement above holds scope, deliverables, documentation and coding conventions.

## Commands

```sh
npm ci
npm run dev               # regenerates Prisma client + Swagger, then tsx watch
npm run typecheck         # covers src/ only; test/ is not typechecked
npm run build && npm start
npm run format            # Prettier; format:check to verify. There is no linter.
npm run db:validate
npm run db:generate
```

There are two test runners with separate scripts, and `npm test` does **not** run the Vitest suites:

```sh
npm test                  # node:test, test/*.test.ts (env loading, response contract)
npm run test:unit         # Vitest, test/units (no database)
npm run test:integration  # Vitest, test/integration (needs the test database)
```

Single test:

```sh
NODE_ENV=test node --import tsx --test test/env.test.ts
NODE_ENV=test npx vitest run test/units/register/register.service.test.ts -t "returns 409"
```

Direct invocations skip the npm `pre*` hooks, so run `npm run db:generate && npm run swagger` first on a fresh checkout or after changing the schema or route annotations.

Integration tests need the test database running and migrated. The fixtures refuse to run against anything but local `keyloop_test`.

```sh
docker compose -p keyloop-test --env-file .env.test up -d --wait postgres
NODE_ENV=test npx prisma migrate deploy
```

For development use `-p keyloop-dev --env-file .env.development` and `NODE_ENV=development`.

## Architecture

Request flow: `routes/` → `validateDto(schema)` → `controllers/` → `services/` → `models/` → Prisma.

- **Validation:** Zod schemas in `src/lib/types/*.type.ts` wrap input as `{ body }`. `validateDto` replaces `request.body` with the parsed and transformed result. It only handles the body.
- **Errors:** services throw `AppError(error_code, status_code, message, details?)`. Express 5 forwards async rejections to `errorHandler`, so controllers need no try/catch. Responses go through `successResponse` / `failResponse`.
- **Database errors:** models translate expected Prisma constraint violations into domain results (e.g. `null` for a duplicate phone, read from `error.meta.driverAdapterError` because of the `pg` driver adapter). Services map connectivity errors (`isDatabaseUnavailable`) to 503.
- **Prisma client:** obtain it through `getPrismaClient()` in `src/infra/prisma.ts`. It is created lazily, so the API starts without a database.
- **Configuration:** `src/config/env.ts` loads exactly one env file based on `NODE_ENV`. In development and test it builds the database URL from the `POSTGRES_*` variables and ignores `DATABASE_URL`. `prisma.config.ts` uses the same loader.
- **Generated code:** `src/infra/prisma-client/` and `src/generated/swagger.json` are gitignored build outputs. `app.ts` imports the Swagger JSON, so the app does not load without it.
- **ESM:** relative imports in TypeScript use the `.js` extension.

## Authentication

`POST /api/auth/login` issues a one-hour HS256 JWT (`jose`) with `sub` and `roles`; it needs `JWT_SECRET` (32+ characters). Protect routes with `requireAuth`, then optionally `requireRole(...)`; the identity is in `res.locals.auth`. Failed logins are limited per IP and phone number by an in-memory counter.

## Database

`schema.prisma` cannot express much of what the migrations enforce: `GENERATED ALWAYS AS IDENTITY`, check constraints, the normalized service-name index, and the three GiST exclusion constraints that stop overlapping non-canceled appointments per bay, per technician and per vehicle plate (half-open `[)` ranges ending at the earlier of `scheduled_end_at` and `completed_at`). Review any newly generated migration so it does not drop or lose these. The composite foreign keys on `appointments` keep the bay and technician in the appointment's dealership.

## Booking rules

Booking, cancellation, start and completion are implemented. Suggested alternative times are future development, not implemented. Before changing booking, read `docs/system-design/drafts/BOOKING-WORKFLOW-VI.md` (workshop hours, technician selection order, per-dealership lock during assignment). Entries marked `Chưa chốt` are still open.

`DISCUSSION.md`, `SCENARIOS-VI.md`, `KEYLOOP-JOB.md` and `docs/system-design/drafts/SYSTEM-DESIGN-VI.md` are gitignored local files, so they may be absent from a clone.
