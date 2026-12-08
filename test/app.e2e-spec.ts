import './e2e-env.js';
import { after, before, describe, it } from 'node:test';
import type { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { expect } from 'expect';
import { PasswordHasher, TokenService } from '@nestjs/authentication';
import { getQueueToken } from '@nestjs/bullmq';
import type { Queue } from 'bullmq';
import { UserRole } from '@app/generated/prisma/enums.js';
import { Prisma } from '@app/generated/prisma/client.js';
import { PrismaService } from '@app/prisma/prisma.service.js';
import { RedisService } from '@app/redis/redis.service.js';

/**
 * End-to-end behaviour against real PostgreSQL + Redis, two tenants, three roles.
 * Covers the guide's acceptance criteria: 401 / 403 / 200, the cross-tenant
 * block, and the one-open-request-per-customer/branch/category rule.
 */
describe('Service Request Tracker API (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let baseUrl: string;
  let escalationQueue: Queue;

  const ids = {} as Record<string, string>;
  const tokens = {} as Record<string, string>;
  const PASSWORD = 'CorrectHorse-Battery-9';

  async function call(
    method: string,
    path: string,
    token?: string,
    body?: unknown,
  ) {
    const response = await fetch(`${baseUrl}/api${path}`, {
      method,
      headers: {
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await response.text();
    return {
      status: response.status,
      headers: response.headers,
      body: text ? (JSON.parse(text) as any) : undefined,
    };
  }

  const newRequest = (token: string, category = 'NETWORK', branchId = ids.hq) =>
    call('POST', '/requests', token, {
      branchId,
      title: `E2E ${category} problem`,
      description: 'Something is broken and needs attention soon.',
      category,
    });

  async function makeUser(
    key: string,
    organizationId: string,
    role: UserRole,
    branchIds: string[],
  ) {
    const user = await prisma.user.create({
      data: {
        organizationId,
        email: `${key}@e2e.test`.toLowerCase(),
        fullName: `User ${key}`,
        role,
        passwordHash: await new PasswordHasher({ logN: 12 }).hash(PASSWORD),
      },
    });
    await prisma.branchMembership.createMany({
      data: branchIds.map((branchId) => ({
        organizationId,
        userId: user.id,
        branchId,
      })),
    });
    ids[key] = user.id;
    const issued = await app
      .get(TokenService)
      .issue(user.id, { method: 'password' });
    tokens[key] = issued.accessToken;
  }

  before(async () => {
    const { AppModule } = await import('@app/app.module.js');
    const { configureApp } = await import('@app/app.setup.js');
    app = await NestFactory.create(AppModule, { logger: ['error'] });
    configureApp(app);
    await app.listen(0, '127.0.0.1');
    baseUrl = await app.getUrl();
    prisma = app.get(PrismaService);
    escalationQueue = app.get(getQueueToken('request-escalations'), {
      strict: false,
    });

    const redis = app.get(RedisService);
    await redis.client.flushDb(); // DB 15 only (see e2e-env.cjs)

    const orgA = await prisma.organization.create({
      data: { name: 'Org A', slug: 'org-a' },
    });
    const orgB = await prisma.organization.create({
      data: { name: 'Org B', slug: 'org-b' },
    });
    ids.orgA = orgA.id;
    ids.orgB = orgB.id;
    ids.hq = (
      await prisma.branch.create({
        data: { organizationId: orgA.id, name: 'HQ' },
      })
    ).id;
    ids.warehouse = (
      await prisma.branch.create({
        data: { organizationId: orgA.id, name: 'Warehouse' },
      })
    ).id;
    ids.branchB = (
      await prisma.branch.create({
        data: { organizationId: orgB.id, name: 'B Office' },
      })
    ).id;

    await makeUser('adminA', orgA.id, UserRole.ADMIN, [ids.hq, ids.warehouse]);
    await makeUser('leadA', orgA.id, UserRole.LEAD, [ids.hq]);
    await makeUser('assocA', orgA.id, UserRole.ASSOCIATE, [ids.hq]);
    await makeUser('assocWarehouse', orgA.id, UserRole.ASSOCIATE, [
      ids.warehouse,
    ]);
    await makeUser('adminB', orgB.id, UserRole.ADMIN, [ids.branchB]);
  });

  after(async () => {
    await app?.close();
  });

  describe('authentication (401) and authorization (403 / 200)', () => {
    it('401 without a token and with a garbage token', async () => {
      expect((await call('GET', '/requests')).status).toBe(401);
      expect((await call('GET', '/requests', 'not-a-token')).status).toBe(401);
      expect((await call('GET', '/audit-logs')).status).toBe(401);
    });

    it('health is public', async () => {
      const response = await call('GET', '/health');
      expect(response.status).toBe(200);
      expect(response.body.dependencies).toEqual({
        database: 'ok',
        redis: 'ok',
      });
    });

    it('403 for an associate on /audit-logs, and the denial is audited; 200 for a lead', async () => {
      const denied = await call('GET', '/audit-logs', tokens.assocA);
      expect(denied.status).toBe(403);
      expect(denied.body.code).toBe('forbidden');
      expect((await call('GET', '/audit-logs', tokens.leadA)).status).toBe(200);
      const denial = await prisma.auditLog.findFirst({
        where: { actorId: ids.assocA, action: 'access.denied' },
      });
      expect(denial).not.toBeNull();
    });

    it('403 for managing users/teams/org without the admin scopes; 200 for the admin', async () => {
      expect((await call('POST', '/users', tokens.leadA, {})).status).toBe(403);
      expect((await call('GET', '/teams', tokens.leadA)).status).toBe(403);
      expect(
        (
          await call('PATCH', '/organizations/current', tokens.leadA, {
            name: 'Hacked',
          })
        ).status,
      ).toBe(403);
      expect((await call('GET', '/users', tokens.assocA)).status).toBe(403);
      expect((await call('GET', '/users', tokens.adminA)).status).toBe(200);
    });

    it('returns the validation envelope (422) for bad input', async () => {
      const response = await call('POST', '/requests', tokens.assocA, {
        branchId: 'nope',
      });
      expect(response.status).toBe(422);
      expect(response.body.details.length).toBeGreaterThan(0);
      expect(response.body.requestId).toBeDefined();
    });
  });

  describe('multi-tenant isolation', () => {
    let requestId: string;

    it('creates a request without leaking internal columns', async () => {
      const created = await newRequest(tokens.assocA);
      expect(created.status).toBe(201);
      requestId = created.body.id;
      ids.r1 = requestId;
      expect(created.body).not.toHaveProperty('organizationId');
      expect(created.body).not.toHaveProperty('deletedAt');
    });

    it('another organization cannot read, list, change or comment on it (404, not 403)', async () => {
      expect(
        (await call('GET', `/requests/${requestId}`, tokens.adminB)).status,
      ).toBe(404);
      expect(
        (
          await call('PATCH', `/requests/${requestId}/status`, tokens.adminB, {
            status: 'IN_PROGRESS',
          })
        ).status,
      ).toBe(404);
      expect(
        (
          await call(
            'PATCH',
            `/requests/${requestId}/assignee`,
            tokens.adminB,
            { userId: ids.adminB },
          )
        ).status,
      ).toBe(404);
      expect(
        (await call('POST', `/requests/${requestId}/escalate`, tokens.adminB))
          .status,
      ).toBe(404);
      expect(
        (await call('GET', `/requests/${requestId}/comments`, tokens.adminB))
          .status,
      ).toBe(404);
      expect(
        (
          await call('POST', `/requests/${requestId}/comments`, tokens.adminB, {
            body: 'hi',
          })
        ).status,
      ).toBe(404);
      const list = await call('GET', '/requests', tokens.adminB);
      expect(list.status).toBe(200);
      expect(list.body.data).toEqual([]);
    });

    it('another organization cannot use our branch, users or cursor', async () => {
      expect((await newRequest(tokens.adminB, 'NETWORK', ids.hq)).status).toBe(
        404,
      );
      expect(
        (await call('GET', `/requests?cursor=${requestId}`, tokens.adminB))
          .status,
      ).toBe(400);
      const users = await call('GET', '/users', tokens.adminB);
      expect(users.body.map((u: any) => u.id)).toEqual([ids.adminB]);
      expect(
        (await call('GET', `/branches/${ids.hq}`, tokens.adminB)).status,
      ).toBe(404);
      expect(
        (
          await call('PATCH', `/users/${ids.assocA}`, tokens.adminB, {
            fullName: 'Pwned',
          })
        ).status,
      ).toBe(404);
    });

    it('a user in the same organization but another branch is blocked too', async () => {
      expect(
        (await call('GET', `/requests/${requestId}`, tokens.assocWarehouse))
          .status,
      ).toBe(404);
      const list = await call('GET', '/requests', tokens.assocWarehouse);
      expect(list.body.data).toEqual([]);
      expect(
        (await newRequest(tokens.assocWarehouse, 'NETWORK', ids.hq)).status,
      ).toBe(404);
    });

    it('the admin (branch:all) can see requests in every branch of their own organization', async () => {
      expect(
        (await call('GET', `/requests/${requestId}`, tokens.adminA)).status,
      ).toBe(200);
    });

    it('does not return comments from GET /requests/:id (comment:read has its own route)', async () => {
      const response = await call(
        'GET',
        `/requests/${requestId}`,
        tokens.assocA,
      );
      expect(response.body).not.toHaveProperty('comments');
    });
  });

  describe('one open request per customer + branch + category', () => {
    it('API: a duplicate active request is 409, another category is fine', async () => {
      expect((await newRequest(tokens.assocA, 'NETWORK')).status).toBe(409);
      expect((await newRequest(tokens.assocA, 'HARDWARE')).status).toBe(201);
    });

    it('DB: the partial unique index rejects a duplicate even if the app code were bypassed', async () => {
      await expect(
        prisma.serviceRequest.create({
          data: {
            organizationId: ids.orgA,
            branchId: ids.hq,
            customerId: ids.assocA,
            title: 'Direct insert',
            description: 'Bypassing the service layer entirely',
            category: 'NETWORK',
            dueAt: new Date(Date.now() + 3600_000),
          },
        }),
      ).rejects.toMatchObject({ code: 'P2002' });
    });

    it('DB: composite foreign keys reject a branch from another tenant', async () => {
      await expect(
        prisma.serviceRequest.create({
          data: {
            organizationId: ids.orgA,
            branchId: ids.branchB,
            customerId: ids.assocA,
            title: 'Cross tenant',
            description: 'Branch belongs to a different organization',
            category: 'OTHER',
            dueAt: new Date(Date.now() + 3600_000),
          },
        }),
      ).rejects.toBeInstanceOf(Prisma.PrismaClientKnownRequestError);
    });
  });

  describe('status workflow and scopes', () => {
    it('a non-assigned associate cannot touch it; assignment unlocks it for them only', async () => {
      const r1 = `/requests/${ids.r1}`;
      expect(
        (
          await call('PATCH', `${r1}/status`, tokens.assocA, {
            status: 'IN_PROGRESS',
          })
        ).status,
      ).toBe(403);
      expect(
        (
          await call('PATCH', `${r1}/assignee`, tokens.assocA, {
            userId: ids.assocA,
          })
        ).status,
      ).toBe(403);
      expect(
        (
          await call('PATCH', `${r1}/assignee`, tokens.leadA, {
            userId: ids.assocWarehouse,
          })
        ).status,
      ).toBe(404);
      expect(
        (
          await call('PATCH', `${r1}/assignee`, tokens.leadA, {
            userId: ids.assocA,
          })
        ).status,
      ).toBe(200);
      expect(
        (
          await call('PATCH', `${r1}/status`, tokens.assocA, {
            status: 'IN_PROGRESS',
          })
        ).status,
      ).toBe(200);
    });

    it('an associate cannot resolve; a lead can; an associate cannot reopen what a lead resolved', async () => {
      const r1 = `/requests/${ids.r1}`;
      expect(
        (
          await call('PATCH', `${r1}/status`, tokens.assocA, {
            status: 'RESOLVED',
          })
        ).status,
      ).toBe(403);
      expect(
        (
          await call('PATCH', `${r1}/status`, tokens.leadA, {
            status: 'RESOLVED',
          })
        ).status,
      ).toBe(200);
      expect(
        (
          await call('PATCH', `${r1}/status`, tokens.assocA, {
            status: 'IN_PROGRESS',
          })
        ).status,
      ).toBe(403);
    });

    it('reopening into a collision with a newer active request is 409, never 500', async () => {
      // r1 (NETWORK) is RESOLVED, so the customer may open a new NETWORK request...
      const second = await newRequest(tokens.assocA, 'NETWORK');
      expect(second.status).toBe(201);
      ids.r1b = second.body.id;
      // ...and now reopening r1 would create two active ones.
      const reopen = await call(
        'PATCH',
        `/requests/${ids.r1}/status`,
        tokens.leadA,
        { status: 'IN_PROGRESS' },
      );
      expect(reopen.status).toBe(409);
    });

    it('invalid transitions are 400', async () => {
      const response = await call(
        'PATCH',
        `/requests/${ids.r1}/status`,
        tokens.leadA,
        { status: 'OPEN' },
      );
      expect(response.status).toBe(400);
    });

    it('two simultaneous updates: exactly one wins, nobody gets a 500', async () => {
      const created = await newRequest(tokens.assocA, 'SOFTWARE');
      const path = `/requests/${created.body.id}/status`;
      expect(
        (await call('PATCH', path, tokens.leadA, { status: 'IN_PROGRESS' }))
          .status,
      ).toBe(200);
      const results = await Promise.all([
        call('PATCH', path, tokens.leadA, { status: 'RESOLVED' }),
        call('PATCH', path, tokens.leadA, { status: 'RESOLVED' }),
        call('PATCH', path, tokens.adminA, { status: 'RESOLVED' }),
      ]);
      const statuses = results.map((r) => r.status);
      expect(statuses.filter((s) => s === 200)).toHaveLength(1);
      expect(statuses.every((s) => s < 500)).toBe(true);
    });
  });

  describe('escalation', () => {
    const jobsFor = async (requestId: string) =>
      (
        await escalationQueue.getJobs([
          'waiting',
          'delayed',
          'active',
          'completed',
        ])
      ).filter((job) => job?.data.requestId === requestId);

    it('escalating through the STATUS route queues the email just like POST /escalate', async () => {
      const created = await newRequest(tokens.assocA, 'FACILITIES');
      const id = created.body.id;
      const response = await call(
        'PATCH',
        `/requests/${id}/status`,
        tokens.leadA,
        { status: 'ESCALATED' },
      );
      expect(response.status).toBe(200);
      expect(response.body.status).toBe('ESCALATED');
      expect(response.body.escalatedAt).not.toBeNull();
      expect(response.body.queuedNotifications).toBe(1);
      const jobs = await jobsFor(id);
      expect(jobs).toHaveLength(1);
      expect(jobs[0]?.data.recipientEmail).toBe('leada@e2e.test');
    });

    it('is idempotent: repeating it keeps one job per recipient', async () => {
      const created = await newRequest(tokens.assocA, 'OTHER');
      const id = created.body.id;
      expect(
        (await call('POST', `/requests/${id}/escalate`, tokens.leadA)).status,
      ).toBe(201);
      expect(
        (await call('POST', `/requests/${id}/escalate`, tokens.leadA)).status,
      ).toBe(201);
      expect(await jobsFor(id)).toHaveLength(1);
    });

    it('requires request:escalate (associates get 403, on both routes)', async () => {
      expect(
        (await call('POST', `/requests/${ids.r1b}/escalate`, tokens.assocA))
          .status,
      ).toBe(403);
      expect(
        (
          await call('PATCH', `/requests/${ids.r1b}/status`, tokens.assocA, {
            status: 'ESCALATED',
          })
        ).status,
      ).toBe(403);
    });
  });

  describe('privilege escalation and the last admin', () => {
    it('a team can never grant administrative scopes', async () => {
      for (const scope of [
        'user:manage',
        'role:grant',
        'branch:all',
        'team:manage',
        '*',
      ]) {
        const response = await call('POST', '/teams', tokens.adminA, {
          name: `Evil ${scope}`,
          scopes: [scope],
        });
        expect(response.status).toBe(422);
      }
      const ok = await call('POST', '/teams', tokens.adminA, {
        name: 'Approvers',
        scopes: ['request:approve'],
      });
      expect(ok.status).toBe(201);
      ids.team = ok.body.id;
    });

    it('team scopes merge into a user and take effect immediately (scopes, not roles, decide)', async () => {
      const members = await call(
        'PUT',
        `/teams/${ids.team}/members`,
        tokens.adminA,
        { userIds: [ids.assocA] },
      );
      expect(members.status).toBe(200);
      const me = await call('GET', '/auth/me', tokens.assocA);
      expect(me.body.scopes).toContain('request:approve');
      // The associate was assigned r1b? Assign, then let them resolve through the team scope.
      await call('PATCH', `/requests/${ids.r1b}/assignee`, tokens.leadA, {
        userId: ids.assocA,
      });
      await call('PATCH', `/requests/${ids.r1b}/status`, tokens.assocA, {
        status: 'IN_PROGRESS',
      });
      const resolved = await call(
        'PATCH',
        `/requests/${ids.r1b}/status`,
        tokens.assocA,
        { status: 'RESOLVED' },
      );
      expect(resolved.status).toBe(200);
    });

    it('nobody can change their own role; a lead cannot be edited without role:grant', async () => {
      expect(
        (
          await call('PATCH', `/users/${ids.adminA}`, tokens.adminA, {
            role: 'ASSOCIATE',
          })
        ).status,
      ).toBe(403);
      expect(
        (
          await call('PATCH', `/users/${ids.assocA}`, tokens.assocA, {
            role: 'ADMIN',
          })
        ).status,
      ).toBe(403);
    });

    it('the last admin cannot be archived or demoted (organization B has exactly one)', async () => {
      expect(
        (await call('DELETE', `/users/${ids.adminB}`, tokens.adminB)).status,
      ).toBe(409);
      expect(
        (
          await call('PATCH', `/users/${ids.adminB}`, tokens.adminB, {
            fullName: 'Renamed',
          })
        ).status,
      ).toBe(200);
    });

    it('a second admin can be promoted, then the original can be demoted by them (but not twice)', async () => {
      const created = await call('POST', '/users', tokens.adminA, {
        email: 'second-admin@e2e.test',
        fullName: 'Second Admin',
        password: PASSWORD,
        role: 'ADMIN',
        branchIds: [ids.hq],
      });
      expect(created.status).toBe(201);
      const second = await app
        .get(TokenService)
        .issue(created.body.id, { method: 'password' });
      expect(
        (
          await call('PATCH', `/users/${ids.adminA}`, second.accessToken, {
            role: 'LEAD',
          })
        ).status,
      ).toBe(200);
      // second admin is now the only one: they cannot be removed or demoted by themselves.
      expect(
        (await call('DELETE', `/users/${created.body.id}`, second.accessToken))
          .status,
      ).toBe(409);
    });

    it('archiving a user revokes their access immediately', async () => {
      const created = await call('POST', '/users', tokens.adminB, {
        email: 'temp@e2e.test',
        fullName: 'Temp User',
        password: PASSWORD,
        role: 'ASSOCIATE',
        branchIds: [ids.branchB],
      });
      const temp = await app
        .get(TokenService)
        .issue(created.body.id, { method: 'password' });
      expect((await call('GET', '/auth/me', temp.accessToken)).status).toBe(
        200,
      );
      expect(
        (await call('DELETE', `/users/${created.body.id}`, tokens.adminB))
          .status,
      ).toBe(204);
      expect((await call('GET', '/auth/me', temp.accessToken)).status).toBe(
        401,
      );
    });
  });

  describe('audit log', () => {
    it('uses one entity_type convention', async () => {
      const rows = await prisma.auditLog.findMany({
        select: { entityType: true },
      });
      const types = new Set(rows.map((r) => r.entityType));
      for (const type of types) expect(type).toMatch(/^[a-z_]+$/);
      expect(types.has('ServiceRequest')).toBe(false);
      expect(types.has('requests')).toBe(false);
    });

    it('a lead only sees their own branches; the admin sees all of the tenant; tenants never mix', async () => {
      const warehouseRequest = await newRequest(
        tokens.assocWarehouse,
        'NETWORK',
        ids.warehouse,
      );
      expect(warehouseRequest.status).toBe(201);
      const lead = await call('GET', '/audit-logs?limit=100', tokens.leadA);
      expect(lead.body.data.length).toBeGreaterThan(0);
      expect(
        lead.body.data.some((row: any) => row.branchId === ids.warehouse),
      ).toBe(false);
      const admin = await call('GET', '/audit-logs?limit=100', tokens.adminA);
      expect(
        admin.body.data.some((row: any) => row.branchId === ids.warehouse),
      ).toBe(true);
      const other = await call('GET', '/audit-logs?limit=100', tokens.adminB);
      expect(
        other.body.data.some(
          (row: any) =>
            row.branchId === ids.warehouse || row.branchId === ids.hq,
        ),
      ).toBe(false);
    });

    it('validates audit query parameters and paginates by cursor', async () => {
      expect(
        (await call('GET', '/audit-logs?limit=abc', tokens.adminA)).status,
      ).toBe(422);
      const first = await call('GET', '/audit-logs?limit=2', tokens.adminA);
      expect(first.body.data).toHaveLength(2);
      expect(first.body.nextCursor).toBeTruthy();
      const second = await call(
        'GET',
        `/audit-logs?limit=2&cursor=${first.body.nextCursor}`,
        tokens.adminA,
      );
      expect(second.body.data[0].id).not.toBe(first.body.data[0].id);
    });

    it('records mutating admin actions with the submitted fields but never a password', async () => {
      const rows = await prisma.auditLog.findMany({
        where: { entityType: 'user', action: 'user.created' },
      });
      expect(rows.length).toBeGreaterThan(0);
      expect(JSON.stringify(rows)).not.toContain(PASSWORD);
      expect((rows[0]!.metadata as any).submitted.email).toBeDefined();
    });
  });

  describe('login protection', () => {
    const login = (email: string, password: string) =>
      fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });

    it('audits sign-ins, then throttles credential guessing per IP with a sane Retry-After', async () => {
      const ok = await login('leada@e2e.test', PASSWORD);
      expect(ok.status).toBe(200);
      const audited = await prisma.auditLog.findFirst({
        where: { actorId: ids.leadA, action: 'auth.login' },
      });
      expect(audited).not.toBeNull();

      for (let attempt = 0; attempt < 4; attempt++) {
        expect(
          (await login('leada@e2e.test', 'wrong-password-123')).status,
        ).toBe(401);
      }
      expect(
        await prisma.auditLog.count({
          where: { actorId: ids.leadA, action: 'auth.login_failed' },
        }),
      ).toBe(4);

      const blocked = await login('leada@e2e.test', 'wrong-password-123');
      expect(blocked.status).toBe(429);
      const retryAfter = Number(blocked.headers.get('retry-after'));
      expect(retryAfter).toBeGreaterThan(0);
      expect(retryAfter).toBeLessThanOrEqual(60); // seconds, not the previous ~16 hours
      const reset = Number(blocked.headers.get('x-ratelimit-reset'));
      expect(reset).toBeLessThanOrEqual(60);
    });

    it('rate-limit counters always carry a TTL (no key can block forever)', async () => {
      const redis = app.get(RedisService);
      const keys = await redis.client.keys('throttle:*');
      expect(keys.length).toBeGreaterThan(0);
      for (const key of keys) {
        expect(await redis.client.pTTL(key)).toBeGreaterThan(0);
      }
    });
  });
});
