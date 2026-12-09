$ErrorActionPreference = "Stop"

$projectRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$composeFile = Join-Path $projectRoot "docker-compose.test.yml"
$projectName = "emebel-integration-$([guid]::NewGuid().ToString('N').Substring(0, 8))"
$databaseUrl = "postgresql://postgres:disposable-test-only@127.0.0.1:55437/emebel_test"
$composeArgs = @("--project-name", $projectName, "-f", $composeFile)

$env:INTEGRATION_TEST_DATABASE_URL = $databaseUrl
$env:DATABASE_URL = $databaseUrl
$env:MIGRATION_DATABASE_URL = $databaseUrl
$env:SHOPIFY_SYNC_ROLE_TEST_DATABASE_URL = "postgresql://emebel_shopify_sync:disposable-shopify-sync-only@127.0.0.1:55437/emebel_test"
$composeAttempted = $false

try {
  Set-Location $projectRoot
  $composeAttempted = $true
  docker compose @composeArgs up --detach --wait
  if ($LASTEXITCODE -ne 0) { throw "Disposable PostgreSQL did not become ready" }

  npx prisma migrate deploy
  if ($LASTEXITCODE -ne 0) { throw "Prisma migration deployment failed" }

  npx prisma migrate status
  if ($LASTEXITCODE -ne 0) { throw "Prisma migration status check failed" }

  docker compose @composeArgs exec -T postgres psql `
    -U postgres -d emebel_test -v ON_ERROR_STOP=1 `
    -f /tmp/provision-shopify-sync-role.sql
  if ($LASTEXITCODE -ne 0) { throw "Shopify sync database role provisioning failed" }

  $env:SHOPIFY_SYNC_ROLE_TEST_DATABASE_URL = "postgresql://emebel_shopify_sync:disposable-shopify-sync-only@127.0.0.1:55437/emebel_test"
  npx tsx --test `
    server/db/cart.race.integration.test.ts `
    server/modules/admin/infrastructure/prisma-admin.repository.integration.test.ts `
    server/modules/orders/orders.race.integration.test.ts `
    server/modules/identity/infrastructure/prisma-identity-recovery.repository.integration.test.ts `
    server/db/migration.integration.test.ts `
    server/db/initial-admin.integration.test.ts `
    server/db/shopify-sync-role.integration.test.ts
  if ($LASTEXITCODE -ne 0) { throw "PostgreSQL integration tests failed" }
}
finally {
  if ($composeAttempted) {
    docker compose @composeArgs down --remove-orphans
    if ($LASTEXITCODE -ne 0) {
      Write-Warning "Disposable PostgreSQL cleanup failed; inspect Docker Compose project $projectName"
    }
  }
}
