# Independent Customer Deployment Model

## Scope and isolation boundary

The supported customer deployment model is **one customer per independent
installation**. Each installation owns its application configuration, database,
domain, and credentials. This is operational isolation, not shared-database
multi-tenancy.

Use a separate PostgreSQL instance or cluster for each installation with the
current fixed role names (`emebel_app` and `emebel_migrator`). A shared
PostgreSQL cluster would require distinct role names and a separately reviewed
privilege design; separate databases alone do not isolate cluster-wide roles.
Do not point two customer installations at the same database or reuse a Compose
project name or data volume.

The `Organization` and `Membership` models are not proof that the commerce
schema is tenant-ready. Products, orders, carts, and related commerce records
are not consistently scoped by organization. Do not use the current schema to
host multiple customers in one shared application/database. A shared SaaS
product is a separate architecture and remediation project.

## Per-installation configuration

Provision unique values and provider configuration for every installation:

- A customer-specific domain and matching `APP_ORIGIN`.
- A dedicated PostgreSQL instance, database, and unique passwords for the
  runtime (`emebel_app`), migration (`emebel_migrator`), and administrator
  roles.
- A unique `SESSION_SECRET` and `METRICS_TOKEN`.
- A private Valkey service, unique `RATE_LIMIT_PREFIX`, and Valkey credentials
  for shared rate-limit counters.
- The customer's Shopify shop domain, Storefront token, and Admin token.
  The Admin token is mounted only into the one-shot catalog sync service; it
  must not be added to the application environment.
- The customer's email sender and provider credentials, plus separate OAuth
  application credentials and callback URLs where those integrations are used.

Use a separate secret-manager namespace or equivalent access boundary for each
customer installation. Do not reuse secrets between customers or environments.
The ignored `.env.compose` file is for local Compose use, not a production
secret store. Production credentials must be injected through the approved
hosting secret mechanism. Keep `POSTGRES_ADMIN_PASSWORD` and
`MIGRATION_DATABASE_URL` out of the application runtime.

## Image CDN and CSP allowlist

The application permits same-origin images, `data:` images, and Unsplash
images by default. To allow images from additional, verified hosts, set
`IMAGE_CDN_ORIGINS` to a comma-separated list of exact HTTPS origins:

```env
IMAGE_CDN_ORIGINS=https://cdn.example.com,https://images.example.net
```

Values must be origins only: do not include paths, queries, fragments,
credentials, wildcards, or a scheme-only source such as `https:`. Invalid
values stop the application at startup. An unset or blank value keeps the
default allowlist. The configured origins are used in both development and
production; the other environment-specific CSP directives remain unchanged.

Add only image hosts verified for that installation. Do not derive origins
from request or customer-supplied values. Shopify CDN hosts are not included
by default; verify the actual image origin used by the shop before adding it.

## Network and Compose resources

The Compose project creates a project-scoped bridge network and a
project-scoped `postgres_data` volume. The application and database use that
network for internal communication. PostgreSQL has no published host port;
do not add a public `5432` port mapping or permit inbound internet access to
the database.

The application port is bound to `127.0.0.1` by default for a host-based
TLS-terminating reverse proxy. Keep the public domain on that proxy. If a
containerized proxy is used, connect it to the application through a
deliberately scoped proxy network; do not attach PostgreSQL to a public-facing
network. The application still needs outbound access for configured Shopify,
email, and OAuth integrations.

When multiple installations run on one Docker host, assign each a unique
Compose project name and application host port. Use a separate environment
configuration and secret namespace per project. Never set a fixed
`container_name` or reuse a named database volume across installations.

## Shared rate limiting

Production requires `RATE_LIMIT_STORE=valkey`, a `VALKEY_URL`, and a stable,
installation-unique `RATE_LIMIT_PREFIX`. Every app replica for the same
installation must use the same Valkey service and prefix. Different customer
installations must use separate Valkey services and prefixes. Each limiter
adds its own prefix within that installation namespace.

The Compose stack runs `valkey/valkey:8-alpine` on the project-scoped private
network, publishes no Valkey port, requires a password, and persists AOF data
in the project-scoped `valkey_data` volume. Use a strong URL-safe password for
the Compose-generated `VALKEY_URL`; do not share the password or volume with
another installation. Development and test runs may use the in-memory store;
production refuses that configuration.

If Valkey is unavailable, rate-limited requests fail closed with HTTP `503`
and a `RATE_LIMIT_STORE_UNAVAILABLE` code. The app does not fall back to
per-process counters. `/ready` checks Valkey and reports `503` while it is
unavailable; `/health` remains a dependency-free liveness check. Restore
Valkey connectivity to return the app to readiness.

Production trusts one proxy hop for client IP calculation. Configure the
ingress to sanitize forwarded headers and preserve the expected single-hop
chain, or rate limits may be applied to the proxy address rather than the
client.

The current Compose `app` service publishes one fixed loopback host port and
therefore runs as a single replica. Do not scale it directly with
`docker compose --scale`; multiple replicas require an ingress/load balancer
that routes to private app instances. When deployed that way, all replicas
must share the same installation's Valkey backend and prefix.

## Shutdown and request draining

On SIGTERM or SIGINT, the application marks readiness as unavailable.
`/ready` returns `503` and `/health` remains a dependency-free liveness check
for connections already accepted. New application requests, including requests
on existing keep-alive connections, receive `503`; the server stops accepting
new connections and allows in-flight requests up to 25 seconds to finish. If
that window expires, remaining connections are force-closed before database,
session-store, rate-limit-store, and telemetry resources are shut down.

The Compose application service allows 35 seconds for container shutdown,
leaving time for the request-drain window and resource cleanup. Configure an
equivalent or longer termination grace period in other hosting environments.

## Deployment and recovery

Apply migrations with the migration role before starting the application.
Follow the [migration and rollback procedure](../database/MIGRATION_PROCEDURE.md)
and [secret rotation guidance](../security/SECRET_ROTATION.md). Back up the
correct customer's database before upgrades and verify the target installation
and database identity before migrations or restores.

## Backups, monitoring, and alerting

The initial approved recovery objectives are RPO <= 24 hours and RTO <= 4 hours;
confirm customer requirements and provider capabilities before launch. Use
managed PostgreSQL PITR or a separately operated self-hosted backup runner as
described in the [backup procedure](../database/BACKUP_PROCEDURE.md). Backup
scheduling and restore drills run outside the application. Keep artifacts
encrypted and off-site, separate from the app container and database host. Run
a production restore drill at least every 90 days.

The external Prometheus rules in
[`alert-rules.yml`](../../monitoring/prometheus/alert-rules.yml) assume these
scrape jobs:

- `emebel-api`: scrape `/api/metrics` with an `Authorization: Bearer` header
  populated from the secret manager. Production requires `METRICS_TOKEN`;
  never place it in scrape configuration committed to the repository.
- `emebel-readiness`: use a blackbox HTTP probe for `/api/ready`; expose both
  `probe_success` and the target's `up` metric.
- `emebel-node`: collect host filesystem metrics with Node Exporter, or adapt
  the disk rule to the hosting provider's equivalent metrics.
- `emebel-backup-runner`: expose the external runner's textfile metrics,
  including the backup and restore-drill success timestamps and durations.

Route Prometheus alerts through an independently operated Alertmanager or
equivalent service. The rules cover readiness and metrics-scrape availability,
5xx rate, p95 latency, waiting database-pool connections, Shopify/Resend
failures, low disk space, backup failure/age, and restore-drill failure,
frequency, and duration. The restore duration rule alerts when the measured
drill exceeds the 4-hour RTO target.

Pino writes structured logs to stdout; collect and retain them in the hosting
platform's log service. Sensitive headers and token-like query/body values are
redacted by the application, but logs still require access controls and
retention limits. OpenTelemetry tracing is exported over OTLP only when
`OTEL_EXPORTER_OTLP_ENDPOINT` is configured; without an exporter it is
disabled. Protect the collector endpoint and do not treat logs or traces as a
backup or as the sole alert channel.

This deployment-model change does not add schema migrations. If an installation
is misconfigured, stop its application, correct its Compose project, database,
domain, and secret mapping, then verify readiness before restoring traffic.
Never resolve a customer mix-up by pointing one installation at another
customer's database.
