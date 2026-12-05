$ErrorActionPreference = "Stop"

$projectRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$composeFile = Join-Path $projectRoot "docker-compose.db-roles-test.yml"
$projectName = "emebel-db-roles-$([guid]::NewGuid().ToString('N').Substring(0, 8))"
$emptyEnvFile = Join-Path ([System.IO.Path]::GetTempPath()) "emebel-db-roles-$([guid]::NewGuid().ToString('N')).env"
$composeArgs = @(
  "--project-name", $projectName,
  "--env-file", $emptyEnvFile,
  "-f", $composeFile
)
$variableNames = @(
  "DB_ROLE_TEST_ADMIN_PASSWORD",
  "DB_ROLE_TEST_APP_PASSWORD",
  "DB_ROLE_TEST_MIGRATOR_PASSWORD",
  "DATABASE_URL",
  "RUNTIME_ROLE_TEST_DATABASE_URL",
  "MIGRATION_ROLE_TEST_DATABASE_URL",
  "DOTENV_CONFIG_PATH",
  "NODE_ENV"
)
$previousEnvironment = @{}
$composeAttempted = $false
$locationPushed = $false

foreach ($name in $variableNames) {
  $previousEnvironment[$name] = [Environment]::GetEnvironmentVariable($name, "Process")
}

$adminPassword = [guid]::NewGuid().ToString("N")
$appPassword = [guid]::NewGuid().ToString("N")
$migratorPassword = [guid]::NewGuid().ToString("N")
$runtimeUrl = "postgresql://emebel_app:$appPassword@127.0.0.1:5435/emebel_test"
$migrationUrl = "postgresql://emebel_migrator:$migratorPassword@127.0.0.1:5435/emebel_test"

try {
  [System.IO.File]::WriteAllText($emptyEnvFile, "")
  $env:DB_ROLE_TEST_ADMIN_PASSWORD = $adminPassword
  $env:DB_ROLE_TEST_APP_PASSWORD = $appPassword
  $env:DB_ROLE_TEST_MIGRATOR_PASSWORD = $migratorPassword

  Push-Location $projectRoot
  $locationPushed = $true
  $composeAttempted = $true
  docker compose @composeArgs up --detach --wait postgres
  if ($LASTEXITCODE -ne 0) { throw "Disposable role-test PostgreSQL did not become ready" }

  docker compose @composeArgs run --rm migrate
  if ($LASTEXITCODE -ne 0) { throw "Disposable role-test migrations or grants failed" }

  docker compose @composeArgs exec -T postgres psql `
    -U postgres -d emebel_test -v ON_ERROR_STOP=1 `
    -c "INSERT INTO public.products (name, description, price, category, image, stock) VALUES ('Role test product', '', 100, 'test', '', 10)"
  if ($LASTEXITCODE -ne 0) { throw "Disposable role-test fixture creation failed" }

  $env:NODE_ENV = "production"
  $env:DATABASE_URL = $runtimeUrl
  $env:RUNTIME_ROLE_TEST_DATABASE_URL = $runtimeUrl
  $env:MIGRATION_ROLE_TEST_DATABASE_URL = $migrationUrl
  $env:DOTENV_CONFIG_PATH = $emptyEnvFile

  npm run test:db-roles
  if ($LASTEXITCODE -ne 0) { throw "Database role integration tests failed" }
}
finally {
  if ($composeAttempted) {
    docker compose @composeArgs down --volumes --remove-orphans
    if ($LASTEXITCODE -ne 0) {
      Write-Warning "Disposable role-test cleanup failed; inspect Compose project $projectName"
    }
  }

  foreach ($name in $variableNames) {
    $previousValue = $previousEnvironment[$name]
    if ($null -eq $previousValue) {
      Remove-Item "Env:\$name" -ErrorAction SilentlyContinue
    }
    else {
      [Environment]::SetEnvironmentVariable($name, $previousValue, "Process")
    }
  }

  if (Test-Path -LiteralPath $emptyEnvFile) {
    Remove-Item -LiteralPath $emptyEnvFile -Force
  }

  if ($locationPushed) {
    Pop-Location
  }
}
