$ErrorActionPreference = "Stop"

$projectRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$composeFile = Join-Path $projectRoot "docker-compose.test.yml"
$projectName = "emebel-recovery-$([guid]::NewGuid().ToString('N').Substring(0, 8))"
$composeArgs = @("--project-name", $projectName, "-f", $composeFile)
$databaseUrl = "postgresql://postgres:disposable-test-only@127.0.0.1:55437/emebel_test"
$appPassword = "disposable-app-test-only"
$migratorPassword = "disposable-migrator-test-only"
$backupPassword = "disposable-backup-test-only"
$dotenvConfig = Join-Path ([System.IO.Path]::GetTempPath()) "$projectName-empty-dotenv"
$composeAttempted = $false

try {
  Set-Location $projectRoot
  Set-Content -Path $dotenvConfig -Value "" -NoNewline
  $env:DOTENV_CONFIG_PATH = $dotenvConfig
  $env:DATABASE_URL = $databaseUrl
  $composeAttempted = $true
  docker compose @composeArgs up --detach --wait
  if ($LASTEXITCODE -ne 0) { throw "Disposable PostgreSQL did not become ready" }

  docker compose @composeArgs exec -T `
    -e "EMEBEL_APP_PASSWORD=$appPassword" `
    -e "EMEBEL_MIGRATOR_PASSWORD=$migratorPassword" `
    postgres psql -U postgres -d emebel_test -v ON_ERROR_STOP=1 `
    -f /tmp/roles.sql
  if ($LASTEXITCODE -ne 0) { throw "Could not provision disposable application and migration roles" }

  $env:MIGRATION_DATABASE_URL = "postgresql://emebel_migrator:$migratorPassword@127.0.0.1:55437/emebel_test"
  npx prisma migrate deploy
  if ($LASTEXITCODE -ne 0) { throw "Prisma migration deployment failed" }

  docker compose @composeArgs exec -T -e "PGPASSWORD=$migratorPassword" `
    postgres psql -U emebel_migrator -d emebel_test `
    -v ON_ERROR_STOP=1 `
    -c "CREATE TABLE recovery_probe (id integer PRIMARY KEY, marker text NOT NULL); INSERT INTO recovery_probe VALUES (1, 'recovery-ok');"
  if ($LASTEXITCODE -ne 0) { throw "Could not create disposable recovery marker" }

  docker compose @composeArgs exec -T -e "EMEBEL_BACKUP_PASSWORD=$backupPassword" `
    postgres psql -U postgres -d emebel_test -v ON_ERROR_STOP=1 `
    -f /tmp/provision-backup-role.sql
  if ($LASTEXITCODE -ne 0) { throw "Could not provision the read-only backup role" }

  $backupMarker = docker compose @composeArgs exec -T -e "PGPASSWORD=$backupPassword" `
    postgres psql -U emebel_backup -d emebel_test -t -A -v ON_ERROR_STOP=1 `
    -c "SELECT marker FROM recovery_probe WHERE id = 1"
  if ($LASTEXITCODE -ne 0 -or $backupMarker.Trim() -ne "recovery-ok") {
    throw "Read-only backup role could not read the recovery marker"
  }

  docker compose @composeArgs exec -T -e "PGPASSWORD=$backupPassword" `
    postgres psql -U emebel_backup -d emebel_test -v ON_ERROR_STOP=1 `
    -c "UPDATE recovery_probe SET marker = 'write-should-fail' WHERE id = 1"
  if ($LASTEXITCODE -eq 0) {
    throw "Read-only backup role unexpectedly updated a row"
  }

  docker compose @composeArgs exec -T -e "PGPASSWORD=$backupPassword" `
    postgres psql -U emebel_backup -d emebel_test -v ON_ERROR_STOP=1 `
    -c "CREATE TABLE backup_role_ddl_probe (id integer)"
  if ($LASTEXITCODE -eq 0) {
    throw "Read-only backup role unexpectedly created a table"
  }

  docker compose @composeArgs exec -T -e "PGPASSWORD=$backupPassword" postgres pg_dump `
    --format=custom --no-owner --no-acl --file=/tmp/emebel-recovery.dump `
    --username=emebel_backup --no-password emebel_test
  if ($LASTEXITCODE -ne 0) { throw "Disposable PostgreSQL backup failed" }

  docker compose @composeArgs exec -T postgres pg_restore --list /tmp/emebel-recovery.dump *> $null
  if ($LASTEXITCODE -ne 0) { throw "Read-only role backup archive failed validation" }

  $backupChecksum = docker compose @composeArgs exec -T postgres `
    sha256sum /tmp/emebel-recovery.dump
  if ($LASTEXITCODE -ne 0 -or $backupChecksum -notmatch "^[a-f0-9]{64}\s") {
    throw "Disposable PostgreSQL backup checksum could not be calculated"
  }

  docker compose @composeArgs exec -T postgres createdb -U postgres emebel_restore
  if ($LASTEXITCODE -ne 0) { throw "Could not create isolated restore database" }

  docker compose @composeArgs exec -T postgres pg_restore -U postgres `
    --no-owner --exit-on-error --dbname=emebel_restore /tmp/emebel-recovery.dump
  if ($LASTEXITCODE -ne 0) { throw "Disposable PostgreSQL restore failed" }

  $restoredMarker = docker compose @composeArgs exec -T postgres psql -U postgres `
    -d emebel_restore -t -A -v ON_ERROR_STOP=1 `
    -c "SELECT marker FROM recovery_probe WHERE id = 1"
  if ($LASTEXITCODE -ne 0 -or $restoredMarker.Trim() -ne "recovery-ok") {
    throw "Restored database did not contain the recovery marker"
  }

  $sourceMigrations = docker compose @composeArgs exec -T postgres psql -U postgres `
    -d emebel_test -t -A -v ON_ERROR_STOP=1 `
    -c "SELECT COUNT(*) FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL"
  $restoredMigrations = docker compose @composeArgs exec -T postgres psql -U postgres `
    -d emebel_restore -t -A -v ON_ERROR_STOP=1 `
    -c "SELECT COUNT(*) FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL"
  if ($LASTEXITCODE -ne 0 -or $sourceMigrations.Trim() -ne $restoredMigrations.Trim()) {
    throw "Restored migration journal does not match the source backup"
  }

  $env:MIGRATION_DATABASE_URL = "postgresql://postgres:disposable-test-only@127.0.0.1:55437/emebel_restore"
  npx prisma migrate status
  if ($LASTEXITCODE -ne 0) { throw "Restored database migration status failed" }

  $env:DATABASE_URL = "postgresql://postgres:disposable-test-only@127.0.0.1:55437/emebel_restore"
  $env:NODE_ENV = "test"
  $env:RATE_LIMIT_STORE = "memory"
  $env:SESSION_SECRET = "recovery-test-session-secret-0123456789"
  npx tsx --test server/db/recovery-smoke.integration.test.ts
  if ($LASTEXITCODE -ne 0) { throw "Restored application smoke test failed" }
}
finally {
  if ($composeAttempted) {
    docker compose @composeArgs down --remove-orphans
    if ($LASTEXITCODE -ne 0) {
      Write-Warning "Disposable recovery database cleanup failed; inspect Compose project $projectName"
    }
  }
  Remove-Item -Path $dotenvConfig -Force -ErrorAction SilentlyContinue
}
