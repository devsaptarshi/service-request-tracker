# How this backend works

This is a map of the project after it has been built. Follow it alongside the source code when explaining the API to someone else.

## 1. A request enters NestJS

`src/main.ts` creates the Nest application, adds the `/api` prefix, security headers, CORS, request validation, a consistent error filter, and the Swagger page. Global interceptors write audit records for successful mutations (unless a handler opts out with `@SkipAudit()`) and return a 504 if a handler exceeds 30 seconds. For example, the `GET /api/requests` URL is routed to `RequestsController.list()` in `src/requests/requests.controller.ts`.

The controller is intentionally thin: it reads the authenticated user and validated query/body values, then calls a service. The service owns the business rules and data access.

## 2. Authentication and permissions

`AuthModule` configures Nest's authentication package. `POST /api/auth/login` verifies the submitted password against its stored password hash and issues a short-lived bearer token plus a refresh token. Refresh tokens are stored in Redis, are rotated when used, and can be revoked for one session or for every session of a user.

For a protected request, the bearer provider verifies the token and `AuthUserService` reloads the current active user, branch memberships, and scopes. This means a deactivated user or a changed role takes effect without waiting for an access token to expire. `ScopesGuard` checks the route's `@Allow(...)` declaration against the user's scopes. `RoleScopes` defines the default scopes for associate, lead, and admin; team scopes are added by `PermissionsService` and cached briefly in Redis.

There are two distinct checks: scopes answer **what action** a user may perform; organization and branch filters answer **which tenant's data** they may see. Both must pass.

## 3. Tenant data and Prisma

`prisma/schema.prisma` defines organizations, branches, users, memberships, teams, service requests, comments, and audit logs. Prisma generates a typed client into `src/generated/prisma/`. `PrismaService` connects it to PostgreSQL through Prisma's PostgreSQL driver adapter.

Each authenticated user has one `organizationId` and a list of `branchIds`. Request and comment queries include the organization ID and (unless the user is an admin) the allowed branch IDs. Organization/branch composite foreign keys also prevent a request from referring to a branch, customer, or assignee in another tenant. Soft-deleted branches, users, and requests are excluded from normal access paths.

Request creation checks that the branch belongs to the user, computes an SLA due date from priority, and writes the request and its audit record in one database transaction. A partial unique index prevents a customer from opening a duplicate active request for the same category at one branch. Comments are linked to both the request and organization, and are audited in the same transaction as creation.

## 4. Redis has a few separate jobs

Redis is shared infrastructure, but the keys serve separate purposes:

- Permission-scope cache reduces repeated team membership lookups.
- Refresh-token records support rotation, replay detection, and revocation.
- Throttling counters enforce the API's per-client request limit across API instances.
- BullMQ stores queued escalation email jobs until a worker can process them.

The health route checks both PostgreSQL and Redis. If either check fails, the endpoint returns HTTP 503 so Compose can mark the API unhealthy.

## 5. Background work

The API records an escalation and emits a `service-request.escalated` event. An event listener turns its recipients into jobs in the `request-escalations` BullMQ queue. The worker process (`src/worker.ts`) is a separate Nest application context. `EscalationProcessor` reads queued jobs and sends mail through `MailerService`; BullMQ retries failures with exponential backoff. Mailpit is the local SMTP sink so no real email is sent during training.

The same worker runs `OverdueRequestsScheduler` once per day. `OverdueRequestsService` marks still-active requests whose `dueAt` has passed and writes audit rows for those changes in the same transaction.

## 6. Audit and failures

Request and comment services write audit rows in the same transaction as the state change. The global audit interceptor captures successful mutations in the organization, branch, user, and team areas. `GET /api/audit-logs` filters records to the caller's organization and requires the audit scope. `ApiExceptionFilter` returns a consistent error shape and hides internal error details from clients.

## 7. Where to look in the code

| Concern                                                  | Source                                                                                          |
| -------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| App setup and global modules                             | `src/main.ts`, `src/app.module.ts`                                                              |
| Auth and refresh tokens                                  | `src/auth/`                                                                                     |
| Feature routes and business rules                        | `src/organizations/`, `src/branches/`, `src/users/`, `src/permissions/`, `src/requests/`        |
| Database model, migration, demo data, repository helpers | `prisma/schema.prisma`, `prisma/migrations/`, `prisma/seed.ts`, `src/prisma/base.repository.ts` |
| Queue, worker, scheduled job                             | `src/jobs/`, `src/worker.ts`, `src/mailer/`                                                     |
| Health and consistent API errors                         | `src/health/`, `src/http/`                                                                      |
| Focused automated checks                                 | `src/**/*.spec.ts`                                                                              |

## 8. What the tests cover

The current Jest suite checks role-to-scope rules, guard decisions, branch visibility, request tenant filters and cursor validation, SLA/audit behavior on creation, and overdue-job audit writes. It is a focused unit suite; the Postman collection and Docker Compose health check are the hands-on integration smoke test.
