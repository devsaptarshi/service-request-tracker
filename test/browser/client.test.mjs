import assert from 'node:assert/strict';
import test from 'node:test';
import { ApiError, createClient } from '../../web/shared/client.ts';

const original = { accessToken: 'old-access', refreshToken: 'old-refresh' };
const renewed = { accessToken: 'new-access', refreshToken: 'new-refresh' };
const credentials = { email: 'demo@example.test', password: 'demo-password' };

test('concurrent authentication failures share one refresh, including the profile request', async (t) => {
  let refreshes = 0;
  let expired = 0;
  t.mock.method(globalThis, 'fetch', async (path, options) => {
    assert.equal(options.redirect, 'error');
    assert.equal(options.credentials, 'omit');
    if (path === '/api/auth/login') return Response.json(original);
    if (path === '/api/auth/refresh') {
      refreshes++;
      return Response.json(renewed);
    }
    if (options.headers.Authorization === 'Bearer old-access') {
      return Response.json({ message: 'Expired token' }, { status: 401 });
    }
    return Response.json({ path });
  });

  const client = createClient(() => expired++);
  await client.login(credentials);
  const results = await Promise.all([
    client.api('/auth/me'),
    client.api('/requests'),
  ]);
  assert.deepEqual(
    results.map(({ path }) => path),
    ['/api/auth/me', '/api/requests'],
  );
  assert.equal(refreshes, 1);
  assert.equal(expired, 0);
});

test('logout revokes a pending rotated token and prevents request replay', async (t) => {
  const started = Promise.withResolvers();
  const finish = Promise.withResolvers();
  const revoked = [];
  let requestAttempts = 0;
  t.mock.method(globalThis, 'fetch', async (path, options) => {
    if (path === '/api/auth/login') return Response.json(original);
    if (path === '/api/auth/refresh') {
      started.resolve();
      return finish.promise;
    }
    if (path === '/api/auth/logout') {
      revoked.push(JSON.parse(options.body).refreshToken);
      return new Response(null, { status: 204 });
    }
    requestAttempts++;
    return Response.json({}, { status: 401 });
  });

  const client = createClient(() =>
    assert.fail('explicit logout must not expire the UI'),
  );
  await client.login(credentials);
  const pending = assert.rejects(client.api('/auth/me'), {
    message: 'Session changed.',
  });
  await started.promise;
  const logout = client.logout();
  finish.resolve(Response.json(renewed));
  await Promise.all([pending, logout]);
  assert.deepEqual(revoked, [renewed.refreshToken]);
  assert.equal(requestAttempts, 1);
});

test('rejected refresh clears the session and reports an authentication error', async (t) => {
  let expired = 0;
  t.mock.method(globalThis, 'fetch', async (path) =>
    path === '/api/auth/login'
      ? Response.json(original)
      : Response.json({}, { status: 401 }),
  );

  const client = createClient(() => expired++);
  await client.login(credentials);
  await assert.rejects(
    client.api('/auth/me'),
    (error) =>
      error instanceof ApiError &&
      error.status === 401 &&
      /Session expired/.test(error.message),
  );
  assert.equal(expired, 1);
});
