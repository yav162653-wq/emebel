# eMebel

eMebel is a full-stack furniture commerce application built with React, Express, PostgreSQL, and Prisma.

## Technology

- React 18, Vite, Wouter, TanStack Query, Zustand
- Express 5 and TypeScript
- PostgreSQL, Prisma 7, `express-session`
- Shopify Storefront/Admin APIs
- Resend email and optional Google, GitHub, and Telegram authentication
- Pino and optional OpenTelemetry

## Prerequisites

- Node.js 20 LTS or newer
- npm
- PostgreSQL 14 or newer

## Installation

```powershell
cd C:\path\to\eMebel
npm install
Copy-Item .env.example .env
```

Set `DATABASE_URL` and `SESSION_SECRET` in `.env`. Generate a strong session
secret before running production. `MIGRATION_DATABASE_URL` is only for a
migration shell/job; do not put it in the application environment.

## Database

```powershell
$env:MIGRATION_DATABASE_URL = "postgresql://emebel_migrator:<password>@localhost:5432/emebel"
npx prisma generate
npm run db:migrate
Remove-Item Env:\MIGRATION_DATABASE_URL
```

Generate the Prisma client after a clean dependency install. The migration
command applies the versioned migrations in `prisma/migrations`. Use a
migrator-role connection for these commands, not the runtime application role.
Use `npm run db:push` only for local schema prototyping; do not use it for deployments.

For an explicitly opted-in local development seed:

```powershell
$env:SEED_DEMO_DATA="true"
npm run db:seed
```

Production seeding is rejected regardless of this setting. The seed creates catalog
data and does not create fixed demo users or passwords.

## Initial Store Owner

The store-owner account is created only by the explicit, one-shot bootstrap job;
the long-running application never creates, promotes, demotes, or resets
administrators. Bootstrap is not a password-reset or administrator-management
mechanism.

For a first deployment, set `INITIAL_ADMIN_USERNAME`, `INITIAL_ADMIN_NAME`, and
`INITIAL_ADMIN_PASSWORD_SOURCE` in `.env.compose`. Provision the password file
at that path using an approved secret manager or another secure operator-only
method; do not put the password in `.env.compose`, a command argument, or source
control. Restrict access to the host file. The Compose secret is mounted only
into the bootstrap container, which uses the `emebel_app` runtime database role.
The image runs as the non-root `node` user, so provision the file with read access
for that container user while denying unnecessary host-user access; verify the
effective permissions on the Docker host because file-backed Compose secrets use
the host file.

Before a production Linux deployment, run the preflight on that host:

```sh
COMPOSE_ENV_FILE=.env.compose \
  ./script/preflight-bootstrap-secret.sh \
  --expected-owner-uid "${BOOTSTRAP_SECRET_OWNER_UID:?Set approved secret owner UID}" \
  --expected-owner-gid "${BOOTSTRAP_SECRET_OWNER_GID:?Set approved secret owner GID}" \
  --confirm-owner-policy \
  --confirm-log-review \
  --confirm-app-env-review
```

Choose and approve the expected host UID/GID policy before running the command;
the script does not infer approval from the file's current ownership. It checks
the file and every parent directory's ownership, mode, access/default ACLs, the
resolved app service allowlist, and both containers' isolation without invoking
the bootstrap CLI or connecting to the database. Review the resolved app
owner policy, resolved app environment, and same-revision logging behavior
securely before supplying the attestation flags. See
[the preflight procedure](./docs/bootstrap-secret-preflight.md). A Windows or
Docker Desktop result is not production Linux ACL verification.

To run the isolated shell-control-flow tests with fake Docker/ACL tools, an
actual Compose config check against a temporary fixture, and a temporary fake
secret on Linux or WSL, run
`bash script/test-preflight-bootstrap-secret.sh`. These tests do not use the
project Compose files, database, `.env`, or a real secret.

```powershell
docker compose --env-file .env.compose up -d postgres
if ($LASTEXITCODE -ne 0) { throw "PostgreSQL failed to start; stopping deployment." }
docker compose --env-file .env.compose `
  -f docker-compose.yml -f docker-compose.bootstrap.yml `
  --profile migrate --profile bootstrap run --rm bootstrap
if ($LASTEXITCODE -ne 0) { throw "Bootstrap failed; the application was not started." }
docker compose --env-file .env.compose up -d app
if ($LASTEXITCODE -ne 0) { throw "Application startup failed." }
```

The bootstrap job waits for healthy PostgreSQL and successful migrations. Do not
start the app if bootstrap exits unsuccessfully. After a successful run, verify
that the owner can sign in, then securely remove the host password file. If the
job fails, keep the file protected while diagnosing the failure and retry only
after correcting the cause. Retries are safe: an already valid owner account is
a strict no-op, while identity conflicts fail closed. Existing passwords and
other administrator roles are never changed. Use the application's account
recovery and administration flows for later password or role changes.

## Development

```powershell
npm run dev
```

The application is served at `http://localhost:5000` by default.

## Linux Containers

The multi-stage `Dockerfile` builds a non-root production image. Compose uses
PostgreSQL for application data and sessions; apply migrations explicitly
before starting the app:

```powershell
Copy-Item .env.compose.example .env.compose
# Replace every placeholder with unique URL-safe random values.
docker compose --env-file .env.compose up -d postgres
docker compose --env-file .env.compose --profile migrate run --rm migrate
docker compose --env-file .env.compose up -d app
```

The migration profile runs Prisma deploy/status and applies the runtime grants;
the application container never receives the migrator URL. Compose binds the
app to localhost by default, for a TLS-terminating reverse proxy. The `.env.compose`
file is ignored by Git. For hosted production, inject values from the platform's
secret manager rather than storing them in a Compose environment file. The
bootstrap service is defined in a separate Compose override so normal
`docker compose up` never runs it or requires the bootstrap secret file.

For customer deployments, use one independent Compose installation, PostgreSQL
instance, and secret set per customer. See the
[deployment model](docs/deployment/DEPLOYMENT_MODEL.md); the current
Organization/Membership tables do not make commerce data multi-tenant.

## First Store Setup

After signing in with an administrator account, open **Store setup** in the
admin navigation. Save the store name and at least one customer contact method,
add optional delivery and payment instructions, and create the first product
from the existing Products section. Instructions are displayed to customers;
checkout and payment continue through Shopify. Do not enter payment-provider
credentials or other secrets in these fields. The settings permission is
granted to the administrator role by the store-settings migration.

## Checks and Build

```powershell
npm run check
npm test
npm run test:client
npm run build
npm start
```

`npm start` runs the production build and requires `NODE_ENV=production`, `DATABASE_URL`, `SESSION_SECRET`, and `APP_ORIGIN`.

## Database Integration Tests

```powershell
npm run test:db-integration
```

This command requires Docker Compose. It starts a uniquely named PostgreSQL 16
container on `127.0.0.1:55437` with temporary storage, applies and checks Prisma
migrations, runs cart/order concurrency tests, and removes the container in a
`finally` block. The test code rejects database URLs other than the local
`emebel_test` target; the command does not use `.env` database URLs.

Run the runtime/migrator database-role suite in its own disposable PostgreSQL
container with `npm run test:db-roles:disposable`. It binds only to
`127.0.0.1:5435`, provisions `emebel_app` and `emebel_migrator`, applies
migrations and runtime grants, creates a test product, and removes its
temporary database after the test. Do not run `npm run test:db-roles` directly
against a local, shared, or production database.

The browser authentication flows (registration, login, logout, and protected
route redirects) are exercised by `npm run test:e2e`. The runner creates a
uniquely named PostgreSQL container on `127.0.0.1:55438` with a `tmpfs` data
directory, applies migrations and test seed data, starts an isolated app on a
free operating-system-assigned dynamic port, and removes only its own Compose
project afterward. It refuses to run if the database port is occupied, app-port
allocation fails, or the Playwright configuration does not match the dedicated
test database. `reuseExistingServer` is disabled; running Playwright directly
without the guarded runner is rejected.

## Environment

Copy `.env.example` to `.env`. Required variables:

- `DATABASE_URL`
- `SESSION_SECRET` (16 characters minimum)
- `NODE_ENV`
- `APP_ORIGIN` in production

Optional integration variables are documented in `.env.example`.
For authentication emails, set both `RESEND_API_KEY` and `AUTH_EMAIL_FROM` to
values from Resend, and use a sender address verified by Resend. If either value
is missing, email requests return a safe configuration error; delivery failures
are logged without credentials, message bodies, or recipient addresses.

## Metrics

Prometheus metrics are exposed at `GET /api/metrics`. In production, set
`METRICS_TOKEN` to a random value of at least 32 characters and scrape with
`Authorization: Bearer <METRICS_TOKEN>`. The endpoint is hidden in production
when no token is configured; restrict scraper network access as well.

The endpoint reports request counters, duration histograms, PostgreSQL
application/session pool gauges, and Shopify/Resend failures. Derive latency
percentiles from the histogram in Prometheus, for example:

```promql
histogram_quantile(0.95, sum by (le) (rate(http_request_duration_seconds_bucket[5m])))
```

## Tracing

Set `OTEL_EXPORTER_OTLP_ENDPOINT` to an OTLP/HTTP collector endpoint to enable
OpenTelemetry traces; `OTEL_SERVICE_NAME` controls the service name. Tracing is
disabled when no collector endpoint is configured. The application adds spans
for authentication operations, Shopify Storefront operations, and Resend email
sends, while PostgreSQL and outbound HTTP instrumentation supplies database and
network spans. Span attributes use operation names and email kind, not user
identities, email addresses, credentials, or request bodies.

Admin product and order mutations, and Shopify catalog-sync start/completion
outcomes, are emitted as structured audit log records. They include actor or
operation IDs and safe change metadata only. Configure centralized log retention
and access controls for production audit retention; these events are not stored
in a separate tamper-evident database.

## Shopify

Set `SHOPIFY_SHOP_DOMAIN` and `SHOPIFY_STOREFRONT_ACCESS_TOKEN` for storefront
and checkout integrations. Keep the Shopify Admin token limited to catalog
synchronization; for Docker Compose, use the isolated secret-file workflow in
[the Shopify sandbox guide](docs/integrations/SHOPIFY_SANDBOX.md).

The catalog sync modifies the connected store. Prefer the isolated Compose
workflow in the [Shopify sandbox guide](docs/integrations/SHOPIFY_SANDBOX.md).
Direct CLI use requires the read-only `emebel_shopify_sync` DB role, matching
`SHOPIFY_SYNC_CONFIRM_DOMAIN`, and an explicit `SHOPIFY_SYNC_NAMES` allowlist.
For complete catalog syncs, use `SHOPIFY_SYNC_ALL=true` only when intentionally
syncing a development store:

The script fails before Shopify requests if its configured database role or
sync scope is not approved.

Admin catalog reads and Shopify-idempotent mutations have a bounded retry
policy. Storefront checkout retries reads only; cart creation is not replayed
after a timeout because its outcome may be unknown.

## Security

Never commit `.env`, credentials, or API keys. Demo accounts use predictable passwords and must not be enabled in production.

## Documentation

- Initial architecture/security audit: [docs/audit/INITIAL_AUDIT.md](docs/audit/INITIAL_AUDIT.md)
- Final cleanup report: [docs/audit/FINAL_CLEANUP_REPORT.md](docs/audit/FINAL_CLEANUP_REPORT.md)
- Phase 2 verification report: [docs/audit/PHASE_2_VERIFICATION_REPORT.md](docs/audit/PHASE_2_VERIFICATION_REPORT.md)
- Environment audit: [docs/local-development/ENVIRONMENT_AUDIT.md](docs/local-development/ENVIRONMENT_AUDIT.md)
- Local setup guide: [docs/local-development/LOCAL_SETUP.md](docs/local-development/LOCAL_SETUP.md)
- Local startup report: [docs/local-development/LOCAL_STARTUP_REPORT.md](docs/local-development/LOCAL_STARTUP_REPORT.md)
- Customer deployment model: [docs/deployment/DEPLOYMENT_MODEL.md](docs/deployment/DEPLOYMENT_MODEL.md)
