import assert from 'node:assert/strict';
import test from 'node:test';
import { ApiError, createClient } from '../../web/shared/client.ts';

const token = (subject, suffix) =>
  'header.' +
  Buffer.from(JSON.stringify({ sub: subject })).toString('base64url') +
  '.' +
  suffix;
const oldToken = token('account-a', 'old');
const newToken = token('account-a', 'new');
const result = (accessToken) => Response.json({ accessToken });
const rejected = () => Response.json({}, { status: 401 });

test('concurrent authentication failures share one cookie refresh', async (t) => {
  let refreshes = 0;
  t.mock.method(globalThis, 'fetch', async (path, options) => {
    assert.equal(options.redirect, 'error');
    if (path.includes('/auth/browser/')) {
      assert.equal(options.credentials, 'same-origin');
      assert.equal(options.headers['X-Acme-Session'], 'browser');
      assert.equal(options.body, undefined);
      refreshes++;
      return result(refreshes === 1 ? oldToken : newToken);
    }
    assert.equal(options.credentials, 'omit');
    if (options.headers.Authorization === 'Bearer ' + oldToken)
      return rejected();
    return Response.json({ path });
  });

  const client = createClient('portal', () => assert.fail('session expired'));
  assert.equal(await client.restore(), true);
  const responses = await Promise.all([
    client.api('/auth/me'),
    client.api('/requests'),
  ]);
  assert.deepEqual(
    responses.map(({ path }) => path),
    ['/api/auth/me', '/api/requests'],
  );
  assert.equal(refreshes, 2);
});

test('logout waits for pending cookie rotation and prevents request replay', async (t) => {
  const started = Promise.withResolvers();
  const finish = Promise.withResolvers();
  let logoutCalls = 0;
  let requestAttempts = 0;
  t.mock.method(globalThis, 'fetch', async (path) => {
    if (path.endsWith('/login')) return result(oldToken);
    if (path.endsWith('/refresh')) {
      started.resolve();
      return finish.promise;
    }
    if (path.endsWith('/logout')) {
      logoutCalls++;
      return new Response(null, { status: 204 });
    }
    requestAttempts++;
    return rejected();
  });

  const client = createClient('desk', () =>
    assert.fail('explicit logout expired UI'),
  );
  await client.login({ email: 'demo@example.test', password: 'demo-password' });
  const pending = assert.rejects(client.api('/auth/me'), {
    message: 'Session changed.',
  });
  await started.promise;
  const logout = client.logout();
  assert.equal(logoutCalls, 0);
  finish.resolve(result(newToken));
  await Promise.all([pending, logout]);
  assert.equal(logoutCalls, 1);
  assert.equal(requestAttempts, 1);
});

test('anonymous restore does not populate the workspace', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => rejected());
  const client = createClient('portal', () =>
    assert.fail('there was no session'),
  );
  assert.equal(await client.restore(), false);
});

test('a different account in the browser cookie cannot inherit a pending write', async (t) => {
  let expired = 0;
  let attempts = 0;
  t.mock.method(globalThis, 'fetch', async (path) => {
    if (path.endsWith('/login')) return result(oldToken);
    if (path.endsWith('/refresh')) return result(token('account-b', 'new'));
    attempts++;
    return rejected();
  });
  const client = createClient('desk', () => expired++);
  await client.login({ email: 'demo@example.test', password: 'demo-password' });
  await assert.rejects(
    client.api('/requests', 'POST', { title: 'a request' }),
    (error) => error instanceof ApiError && error.status === 401,
  );
  assert.equal(expired, 1);
  assert.equal(attempts, 1);
});
