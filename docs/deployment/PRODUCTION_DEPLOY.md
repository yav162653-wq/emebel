# Production deployment

This guide describes a **new, independent EC2 installation** using the
repository Docker Compose stack. It is not a recipe for replacing or migrating
an existing live deployment. Before operating on an existing AWS host, identify
its Compose project, database, secret source, and ingress; take and verify a
backup and follow the approved release procedure.

The repository does not include AWS account-specific infrastructure
definitions. Confirm the AWS instance, security groups, stable public
address, DNS, and secret-management choices separately.

## 1. Prepare the host and network

Use a supported Linux host with Docker Engine and the Docker Compose v2 plugin.
The production image contains Node.js 22; the host does not need a separate
Node.js, PostgreSQL, PM2, or application process installation for this Compose
deployment.

Allow inbound TCP 80/443 for the selected reverse proxy and restrict SSH to
trusted administration addresses. Do not expose application port 5000,
PostgreSQL 5432, or Valkey 6379 publicly. The Compose app binds to loopback;
PostgreSQL and Valkey use the private Compose network.

Complete [DNS setup](./DNS_SETUP.md) and [SSL setup](./SSL_SETUP.md) before
directing customer traffic to the new host.

## 2. Obtain and inspect a release

Use the approved repository URL and a reviewed release tag or commit:

```sh
git clone <approved-repository-url> emebel
cd emebel
git checkout <reviewed-release-tag-or-commit>
```

Do not deploy an unreviewed branch or assume that a GitHub URL in an example is
the approved source. Review release notes and database migrations before
upgrading an existing installation.

## 3. Configure production secrets

Create a protected environment file from the tracked template:

```sh
cp .env.production.example .env.production
chmod 600 .env.production
```

Replace **every** placeholder with unique production values, or inject the
values through an approved secret manager. Use long random secrets; use
URL-safe values for PostgreSQL and Valkey passwords because Compose constructs
connection URLs from them. Set:

```dotenv
APP_ORIGIN=https://emebelpro.uz
RATE_LIMIT_PREFIX=emebelpro-prod
SEED_DEMO_DATA=false
```

`APP_ORIGIN` is the CORS and unsafe-request origin allowlist. Production
session cookies are automatically `Secure`, `HttpOnly`, and `SameSite=Lax`;
there are no separate `CORS_ORIGIN`, `COOKIE_SECURE`, or `CSRF_SECRET`
settings. Keep `.env.production` out of source control. Keep the Shopify Admin
token in its designated secret file; do not put it in the app environment.

Validate Compose interpolation without printing the resolved configuration:

```sh
docker compose --env-file .env.production config --quiet
```

## 4. Start dependencies, apply migrations, and start the app

These commands create/use the database and Valkey declared by this Compose
project. Use them only for a new isolated installation with a fresh,
installation-specific data volume:

```sh
docker compose --env-file .env.production up -d postgres valkey
docker compose --env-file .env.production ps
docker compose --env-file .env.production --profile migrate run --rm migrate
docker compose --env-file .env.production up -d app
```

The migration service deploys checked-in Prisma migrations and applies runtime
database grants with the migration role. Do not run `prisma db push` in
production. Do not point a new installation at another customer's database,
reuse another Compose project's volumes, or run these commands against an
existing production stack without its backup and migration plan.

Check service health and logs:

```sh
docker compose --env-file .env.production ps
docker compose --env-file .env.production logs --tail=100 app
curl -fsS http://127.0.0.1:5000/api/health
curl -fsS http://127.0.0.1:5000/api/ready
```

The app must be healthy before enabling public traffic. Keep secrets and
database URLs out of command output, tickets, and logs.

## 5. Configure ingress and verify the domain

Choose one:

- Host Nginx or Caddy: follow [SSL_SETUP.md](./SSL_SETUP.md) and the existing
  [DOMAIN_SETUP.md](./DOMAIN_SETUP.md).
- AWS ALB with ACM: use a private target ingress that is reachable from the
  ALB. The Compose app's loopback-only port is **not** a valid direct ALB
  target.

After DNS and HTTPS are active:

```sh
curl -fsS https://emebelpro.uz/api/health
curl -fsS https://emebelpro.uz/api/ready
```

Complete a browser login check and verify that the session cookie is returned
over HTTPS and sent with authenticated requests. If login fails, inspect the
browser Network panel and application logs for CORS, origin-validation, CSRF,
database, or session-store errors.

## 6. Release updates and recovery

For each update, use a reviewed release, verify a restorable database backup,
review migrations, and follow the migration/rollback procedure before changing
the running app. Keep app, database, and Valkey resources isolated per
installation. Never use `docker compose down -v` on production data volumes.

Every production app image must be built with the full release commit in
`DEPLOY_SHA`, so the image carries the `org.opencontainers.image.revision`
label. After replacing the app container and confirming readiness, verify the
running container itself:

```sh
release_sha="$(git rev-parse HEAD)"
app_container="$(docker compose --env-file .env.production -f docker-compose.production.yml ps -q app)"
sudo bash script/deployment/verify-live-revision.sh "$release_sha" "$app_container"
```

The check exits non-zero if the container has a missing or stale revision.
Staging runs this check during deployment with a bounded automatic recreation
retry. This repository does not currently define an automated production
deployment workflow; production release automation must invoke the same check
and fail the release on a mismatch before production can be reported deployed.

Run unit and disposable PostgreSQL integration tests in CI or a separate test
environment before release. Do not use the production database for tests.
The [deployment model](./DEPLOYMENT_MODEL.md) documents the isolation,
secrets, proxy, backups, readiness, and monitoring requirements.
