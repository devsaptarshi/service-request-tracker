// Run after the local release rehearsal is healthy. This uses the isolated
// project name, loopback gateway, and a new account for each run.
import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';

const slug = 'rehearsal-' + randomUUID();
const tenant = {
  organization: 'Release verification',
  slug,
  branch: 'First branch',
  fullName: 'Release admin',
  email: slug + '@example.test',
  password: randomUUID(),
};
const result = spawnSync(
  'docker',
  [
    'compose',
    '--env-file',
    'deploy/rehearsal.env',
    '-p',
    'tracker-rehearsal',
    '-f',
    'compose.production.yml',
    '-f',
    'deploy/compose.rehearsal.yml',
    'run',
    '--rm',
    '-T',
    'migrate',
    'pnpm',
    'exec',
    'tsx',
    'prisma/bootstrap.ts',
  ],
  { input: JSON.stringify(tenant), encoding: 'utf8' },
);
assert.equal(result.status, 0, result.stderr);
const base = 'http://127.0.0.1:18080';
for (const path of ['/portal/', '/desk/']) {
  const response = await fetch(base + path);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-cache');
  assert.match(
    response.headers.get('content-security-policy') || '',
    /default-src 'self'/,
  );
  const html = await response.text();
  const entry = html.match(/src="(\/assets\/[^"]+\.js)"/)?.[1];
  assert.ok(entry, path + ' references a built entry point');
  const asset = await fetch(base + entry);
  assert.equal(asset.status, 200);
  assert.match(asset.headers.get('cache-control') || '', /immutable/);
}
const health = await fetch(base + '/api/health').then((r) => r.json());
assert.equal(health.status, 'ok');
const login = await fetch(base + '/api/auth/login', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ email: tenant.email, password: tenant.password }),
});
assert.equal(login.status, 200);
assert.equal(login.headers.get('cache-control'), 'no-store');
const { accessToken } = await login.json();
const me = await fetch(base + '/api/auth/me', {
  headers: { authorization: 'Bearer ' + accessToken },
}).then((r) => r.json());
assert.equal(me.role, 'ADMIN');
assert.equal(me.branchIds.length, 1);
console.log(
  'Passed: bootstrap, gateway health, both frontend bundles, first-admin login and branch membership.',
);
