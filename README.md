# Service Request Tracker API

The Service Request Tracker includes a requester portal, a service desk and the Week 1 backend. It is a multi-tenant API built with NestJS 12, TypeScript, Prisma, PostgreSQL, and Redis. Each organization is a tenant; users and requests are further restricted to their branch memberships and role scopes.

## React frontends and capstone

Open the [requester portal](http://localhost:3000/portal/) to file and follow branch requests or the [service desk](http://localhost:3000/desk/) to assign, escalate and close them. Docker builds both React and TypeScript entry points with Vite after strict type checking. For frontend development run `npm ci --prefix web` followed by `npm run dev --prefix web` while the API is running on port 3000.

The [capstone walkthrough and 30/60/90-day plan](docs/capstone.md) includes the browser check. The [production release instructions](deploy/README.md) cover TLS, migrations, administrator provisioning and recovery.

## Run the complete stack

Requirements: Docker Desktop (or Docker Engine with Compose). The Compose stack starts PostgreSQL, Redis, Mailpit, applies Prisma migrations, seeds demo data, and starts the API and background worker.

```sh
docker compose up --build --wait
```

The API is at <http://localhost:3000>, health at <http://localhost:3000/api/health>, and Swagger at <http://localhost:3000/api/docs>. Mailpit is at <http://localhost:8025>.

Health returns HTTP 200 when both PostgreSQL and Redis answer their checks:

```json
{
  "status": "ok",
  "dependencies": { "database": "ok", "redis": "ok" }
}
```

Stop the stack with `Ctrl+C`, or run `docker compose down`. Add `--volumes` to remove local database and Redis data.

### Seeded demo accounts

All demo users belong to the `Acme Training` organization. The lead and associate have Head Office membership; the admin can access both branches.

| Role      | Email                     | Password                |
| --------- | ------------------------- | ----------------------- |
| Admin     | `admin@acme.local`     | `AcmeAdmin2026!`     |
| Lead      | `lead@acme.local`      | `AcmeLead2026!`      |
| Associate | `associate@acme.local` | `AcmeAssociate2026!` |

These credentials are for local training only. Change them before using any non-local environment.

## Try the API

Import [`postman/service-request-tracker.postman_collection.json`](postman/service-request-tracker.postman_collection.json) into Postman. Run **Health**, then **Login as associate**. Login saves the access and refresh tokens in collection variables. The sample request ID is prefilled. Use lead/admin credentials when assigning, approving, or escalating.

Example login and authenticated request:

```sh
curl -sS http://localhost:3000/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"associate@acme.local","password":"AcmeAssociate2026!"}'

curl -sS http://localhost:3000/api/requests \
  -H 'Authorization: Bearer <accessToken>'
```

## Main routes

All paths below are prefixed by `/api`.

| Area           | Routes                                                                                                                                              | Access                                                                                                |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Health         | `GET /health`                                                                                                                                       | Public; checks PostgreSQL and Redis                                                                   |
| Authentication | `POST /auth/login`, `/auth/refresh`, `/auth/logout`; `GET /auth/me`; `POST /auth/logout-all`                                                        | Login/refresh/logout are public; other routes need a bearer access token                              |
| Organization   | `GET /organizations/current`, `PATCH /organizations/current`                                                                                        | Current tenant only; update requires admin scope                                                      |
| Branches       | `GET/POST /branches`, `GET/PATCH/DELETE /branches/:id`                                                                                              | Scoped to the caller's organization and branch membership; writes require admin scope                 |
| Users          | `GET/POST /users`, `PATCH/DELETE /users/:id`                                                                                                        | Tenant and branch scoped; `user:manage` for writes, `role:grant` to assign/modify lead or admin roles |
| Teams          | `GET/POST /teams`, `PATCH /teams/:id`, `PUT /teams/:id/members`                                                                                     | `team:manage`; teams can only grant non-administrative scopes, which are added to role scopes         |
| Requests       | `POST /requests`, `GET /requests`, `GET /requests/:id`, `PATCH /requests/:id/status`, `PATCH /requests/:id/assignee`, `POST /requests/:id/escalate` | Tenant and branch scoped; lead/admin scopes for assignment, approval, and escalation                  |
| Comments       | `GET/POST /requests/:id/comments`                                                                                                                   | Visible request branches only                                                                         |
| Audit          | `GET /audit-logs`                                                                                                                                   | Admin and lead audit scope; entries are tenant scoped                                                 |

### Authorization model

One model: **scopes** (`src/permissions/scopes.ts`). A role only seeds default scopes (`role-scopes.ts`); teams add more, restricted to `TEAM_GRANTABLE_SCOPES`. `ScopesGuard` is global and fail-closed, and denials are written to the audit log. Branch visibility comes from the `branch:all` scope (admins) or branch memberships, always through `BranchAccessService`. Request status changes need `request:update` (on requests assigned to you, or any with `request:manage`); resolving, closing or reopening needs `request:approve`; escalation needs `request:escalate` and is idempotent (repeat it to re-queue emails).

Requests receive a due date from their priority (low 48h, normal 24h, high 8h, urgent 2h). Leads or admins approve resolution/closure. Escalations are queued to branch leads, with organization admins used as a fallback; Mailpit captures the local email. The worker also flags overdue requests nightly at 00:00 UTC.

## Local development

Requirements: Node.js 24 (20+ is suitable for the training brief), pnpm 10, and Docker. Install dependencies, start the backing services, apply migrations, and seed the database:

```sh
corepack enable
corepack prepare pnpm@10.34.9 --activate
cp .env.example .env
pnpm install
docker compose up postgres redis mailpit -d
pnpm db:deploy
pnpm db:seed
pnpm start:dev
```

In another terminal, run the separate queue/cron worker with `pnpm build && node dist/worker.js`. `.env.example` documents the required local values; copy it to `.env` and adjust credentials if needed. The Compose stack is the easiest way to run the complete API and worker together.

## Development commands

```sh
pnpm build          # SWC compilation plus TypeScript type-check
pnpm lint           # ESLint
pnpm format         # Prettier
pnpm format:check   # Prettier check
pnpm test           # Jest unit tests for services and guards
pnpm test:e2e       # real PostgreSQL + Redis: 401/403/200, cross-tenant block, uniqueness, escalation (needs the compose postgres/redis up)
pnpm typecheck:test # type-check specs (not covered by the build)
pnpm db:generate    # Regenerate the Prisma client
pnpm db:migrate     # Create and apply a development migration
pnpm db:deploy      # Apply checked-in migrations
pnpm db:seed        # Seed local demo data
```

After `pnpm install`, Husky enables the pre-commit hook, which runs `pnpm lint`
and `pnpm test`.

## Project guide

- [`docs/architecture-walkthrough.md`](docs/architecture-walkthrough.md) explains how a request travels through the code and how each infrastructure component is used.
- [`docs/week-1-daily-log.md`](docs/week-1-daily-log.md) records the completed project work and leaves reflection prompts for the trainee.
- [`docs/team-workflow.md`](docs/team-workflow.md) describes the feature → `develop` → `main` branch flow.
- `src/` contains feature modules; `prisma/schema.prisma` and `prisma/migrations/` define the relational data model and schema history.

Compose publishes every port on `127.0.0.1` only and Redis requires a password. If something else already uses 5432/6379/3000, set `POSTGRES_PORT`, `REDIS_PORT` or `API_PORT` when running compose. Compose runs with `NODE_ENV=development`; in production the app refuses a JWT secret shorter than 48 characters or the example value, hides Swagger, and honours `TRUST_PROXY` (number of reverse proxies in front of it).

The e2e suite recreates a throwaway `*_e2e` database each run. Point it elsewhere with `DATABASE_URL` / `REDIS_URL` (Redis DB 15 is used by default).

The database and Redis credentials in Compose and `.env.example` are intentionally simple local-development defaults. Do not expose them to a network or reuse them for a deployed service.
