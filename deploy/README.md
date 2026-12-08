# Single-host production release

The production Compose project runs Caddy, API, worker and a one-shot migration. Supply a Linux Docker host, DNS name, private PostgreSQL and Redis services, and an authenticated SMTP relay. Use a persistent Redis instance configured for queues with no eviction, and a PostgreSQL account with migration privileges. The TLS gateway is the only publicly published service. Configure DNS and allow inbound TCP 80 and 443. Run a single worker for the nightly schedule.

## First release

1. Put the project on the host. Copy `deploy/production.env.example` to **.env.production** at the project root, restrict it to the deployment user (`chmod 600 .env.production`), and supply the service URLs and relay credentials. Use a fresh signing secret of at least 48 characters, for example from `openssl rand -hex 32`. Set DOMAIN to a hostname without a scheme. Tag every release with a distinct RELEASE value and keep the previous release's checkout and images.
2. Take a database backup and verify that a separate database can restore it. From the project root run:

   ```sh
   docker compose --env-file .env.production -f compose.production.yml config --quiet
   docker compose --parallel 1 --env-file .env.production -f compose.production.yml up --build --wait
   ```

3. Bootstrap the first organization once. Create a mode-600 JSON file outside the checkout in a private directory or stream the object from a secret manager. Supply `organization`, `slug`, `branch`, `fullName`, `email` and a unique `password` of at least 16 characters. The bootstrap transaction creates an admin and branch membership and refuses an existing slug or email.

   ```sh
   docker compose --env-file .env.production -f compose.production.yml run --rm -T migrate pnpm exec tsx prisma/bootstrap.ts < /secure/path/first-admin.json
   ```

4. Visit `https://YOUR-DOMAIN/api/health`, `/portal/` and `/desk/`. Sign in as the administrator and use the authenticated users API to create a lead and an associate assigned to the branch. File one ticket, escalate it to a controlled recipient and confirm delivery with the SMTP provider. Keep signing keys, relay credentials, backups and bootstrap input in your secret store.

## Routine releases and recovery

Record the running image tags and database migration version before each release. Review migrations for compatibility with the previous API and take a fresh restorable backup. The API and worker wait for successful migrations. Inspect service status with the same Compose arguments and `ps -a`, and read `logs --tail=100 migrate api worker gateway` on failures. In a compatible schema rollback, use the previous checkout and environment with the previous RELEASE tag and run `up --no-build --wait`. If the schema is incompatible, stop writes and coordinate database recovery before starting old application images. Recovering from a backup can discard writes since that backup.

## Local release rehearsal

From the project root, use an isolated project name and the checked-in rehearsal environment:

```sh
docker compose --parallel 1 --env-file deploy/rehearsal.env -p tracker-rehearsal -f compose.production.yml -f deploy/compose.rehearsal.yml up --build --wait
node test/release-rehearsal.mjs
```

This overlay provides a fresh PostgreSQL volume and Redis, runs the production migrations without the demo seed, and exercises the gateway over loopback HTTP. Use the same bootstrap command with the rehearsal Compose arguments to create a test tenant. Stop it with the same arguments and `down`. Public certificate issuance and relay acceptance require the real domain and provider.
