// Recreates the e2e database from scratch and applies every migration to it,
// which doubles as the "migrations apply to an empty database" check.
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const { Client } = require('pg');

const raw =
  process.env.DATABASE_URL ??
  'postgresql://tracker:tracker_dev@127.0.0.1:5432/service_request_tracker_e2e';
const url = new URL(raw);
const name = url.pathname.slice(1);

(async () => {
  if (!/^[a-z0-9_]+_e2e$/.test(name)) {
    throw new Error(`Refusing to reset "${name}": the e2e database name must end in _e2e`);
  }
  const admin = new URL(url);
  admin.pathname = '/postgres';
  const client = new Client({ connectionString: admin.href });
  await client.connect();
  try {
    await client.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
    await client.query(`CREATE DATABASE "${name}"`);
  } finally {
    await client.end();
  }
  execFileSync(
    path.join(__dirname, '..', 'node_modules', '.bin', 'prisma'),
    ['migrate', 'deploy'],
    { env: { ...process.env, DATABASE_URL: url.href }, stdio: 'inherit' },
  );
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
