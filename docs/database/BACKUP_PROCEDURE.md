# PostgreSQL Backup Procedure

## Recovery objectives

The approved initial objectives are **RPO <= 24 hours** and **RTO <= 4 hours**.
These are operational targets, not a provider guarantee. Confirm the customer's
contract and recovery capacity before launch; stricter customer objectives take
precedence. Configure backup frequency and retention so a verified recovery
point is never more than 24 hours old.

## Supported production backup methods

Choose and document one of these methods for every installation:

1. **Managed PostgreSQL:** enable the provider's encrypted point-in-time
   recovery (PITR), configure retention and access controls, and keep recovery
   procedures and audit evidence outside the application. Add a logical
   off-site export when portability or an independent recovery path is needed.
2. **Self-hosted PostgreSQL:** use an externally operated scheduler/runner to
   run [`backup-postgres.mjs`](../../script/backup-postgres.mjs). The app does
   not schedule backups. Provision the dedicated read-only `emebel_backup`
   role with
   [`provision-backup-role.sql`](../../docker/postgres/provision-backup-role.sql)
   using the protected database administrator procedure.

The self-hosted runner requires `PGHOST`, `PGPORT` (optional),
`PGDATABASE`, `PGUSER=emebel_backup`, `PGPASSFILE`,
`BACKUP_AGE_RECIPIENT`, `BACKUP_RCLONE_DESTINATION`, and
`BACKUP_METRICS_FILE`. Supply secrets from a secret manager; do not put values
in source control, `.env`, shell history, or command-line arguments. Install
PostgreSQL client tools, `age`, and `rclone` on the external runner. Configure
the rclone alias to point to encrypted off-site storage in a separate failure
domain. The script creates a custom-format dump, validates it, computes a
SHA-256 checksum, encrypts it with `age`, uploads the artifact and checksum,
downloads both for verification, and removes local temporary artifacts.

Backup artifacts must never be stored in the repository, application image or
container filesystem, or only on the database host. Restrict access, retention,
and deletion in the off-site store; treat every backup as sensitive customer
data. Do not export global role password hashes with
`pg_dumpall --globals-only`.

## Restore rehearsal

Run a **production restore drill at least every 90 days**, and after material
changes to backup configuration. Use a separate, isolated database and the
external backup location; never restore over production. Verify the artifact
checksum, restore the dump, run `prisma migrate status`, and execute readiness
plus representative application flows. Record the selected recovery point,
checksum, elapsed restore duration, migration status, smoke-test result, and
any data-loss window. Securely dispose of temporary databases and copied
archives.

For a logical backup:

   ```powershell
   pg_restore --no-owner --exit-on-error --dbname=<ISOLATED_DATABASE> "<backup path>"
   ```

Apply the documented role grants before application checks. Use
`MIGRATION_DATABASE_URL` only for Prisma migration status; use the runtime role
for application flows.

`npm run test:db-recovery` runs a credential-free disposable PostgreSQL
regression covering the read-only backup role, archive/checksum, isolated
restore, migration journal, and application smoke test. It is not a substitute
for the scheduled production restore drill and does not exercise a managed
provider's PITR.

The self-hosted backup script writes
`emebel_backup_last_success_timestamp_seconds`,
`emebel_backup_last_run_success`, and
`emebel_backup_last_duration_seconds` to `BACKUP_METRICS_FILE`. The external
restore-drill runner must publish the corresponding
`emebel_restore_drill_*` metrics using
[`prometheus-job-metrics.mjs`](../../script/prometheus-job-metrics.mjs) only
after an actual drill attempt. Expose the textfile metrics to the external
Prometheus scraper; do not make the application a scheduler or metrics store.
