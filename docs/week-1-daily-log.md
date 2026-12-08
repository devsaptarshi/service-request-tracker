# Week 1 project log

## Day 1 — TypeScript, tooling, and team workflow

**Project work completed:** Created the NestJS TypeScript API with SWC build and `@app/*` path aliases; added ESLint/Prettier and Docker Compose; added PostgreSQL/Prisma and Redis; implemented `/api/health` and documented how to run it.

## Days 2–5 — Service Request Tracker backend

**Project work completed:** Added organizations, branches, users, role/team scopes, JWT access and rotating refresh tokens, tenant-scoped service requests and comments, assignment/status/escalation workflows, audit logs, Redis throttling, a BullMQ email worker, an overdue-request scheduler, Prisma migration and seed data, Jest tests, Swagger, and a Postman collection.

## Build and verification record

- TypeScript/SWC build: passed.
- Jest: 30 tests passed across 8 suites.
- Docker Compose full-stack verification: migrations and seed completed; API and worker start; health, seeded login, comments, request creation, lead status changes, escalation email, audit reads, the database duplicate rule, cross-tenant assignment rejection, and idempotent overdue processing were verified.

## Reflection prompts

- The part of the request lifecycle I can explain most clearly:
- A design choice I want to discuss with my buddy:
- One thing I would improve next:
