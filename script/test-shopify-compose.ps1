$ErrorActionPreference = "Stop"

$projectRoot = Split-Path -Parent $PSScriptRoot
$previousTokenFile = [Environment]::GetEnvironmentVariable("SHOPIFY_ADMIN_ACCESS_TOKEN_FILE", "Process")
$previousShopDomain = [Environment]::GetEnvironmentVariable("SHOPIFY_SHOP_DOMAIN", "Process")
$previousConfirmDomain = [Environment]::GetEnvironmentVariable("SHOPIFY_SYNC_CONFIRM_DOMAIN", "Process")
$previousSyncNames = [Environment]::GetEnvironmentVariable("SHOPIFY_SYNC_NAMES", "Process")
$temporarySecretPath = Join-Path ([System.IO.Path]::GetTempPath()) "emebel-shopify-compose-check-$([guid]::NewGuid().ToString('N'))"
Push-Location $projectRoot

function Get-ComposeConfig {
  param([string[]]$ComposeArguments)

  $output = & docker compose @ComposeArguments config --format json
  if ($LASTEXITCODE -ne 0) {
    throw "Docker Compose config validation failed."
  }

  return ($output -join [Environment]::NewLine) | ConvertFrom-Json
}

try {
  [System.IO.File]::WriteAllText($temporarySecretPath, "compose-validation-placeholder")
  $env:SHOPIFY_ADMIN_ACCESS_TOKEN_FILE = $temporarySecretPath
  $env:SHOPIFY_SHOP_DOMAIN = "development-store.myshopify.com"
  $env:SHOPIFY_SYNC_CONFIRM_DOMAIN = "development-store.myshopify.com"
  $env:SHOPIFY_SYNC_NAMES = "Disposable Test Chair"

  $base = Get-ComposeConfig @(
    "--env-file", ".env.compose.example",
    "-f", "docker-compose.yml"
  )
  if ($null -ne $base.services."shopify-sync") {
    throw "The default Compose file must not include the Shopify sync service."
  }
  if ($base.services.app.environment.SHOPIFY_ADMIN_ACCESS_TOKEN) {
    throw "The application service must not receive the Shopify Admin token."
  }

  $combined = Get-ComposeConfig @(
    "--env-file", ".env.compose.example",
    "-f", "docker-compose.yml",
    "-f", "docker-compose.shopify-sync.yml",
    "--profile", "migrate",
    "--profile", "shopify-sync"
  )
  $sync = $combined.services."shopify-sync"
  if ($null -eq $sync) {
    throw "The explicit Compose override must define the Shopify sync service."
  }
  if ($sync.restart -ne "no" -or $sync.profiles -notcontains "shopify-sync") {
    throw "The Shopify sync service must be a one-shot profile job."
  }
  if ($sync.build.target -ne "shopify-sync" -or
      $sync.environment.SHOPIFY_ADMIN_ACCESS_TOKEN_FILE -ne "/run/secrets/shopify_admin_access_token" -or
      $null -ne $sync.environment.SHOPIFY_ADMIN_ACCESS_TOKEN -or
      $sync.environment.DATABASE_URL -notmatch "^postgresql://emebel_shopify_sync:" -or
      $sync.environment.SHOPIFY_SYNC_CONFIRM_DOMAIN -ne "development-store.myshopify.com" -or
      $sync.environment.SHOPIFY_SYNC_NAMES -ne "Disposable Test Chair" -or
      $null -ne $sync.environment.PGPASSWORD -or
      $null -ne $sync.environment.POSTGRES_ADMIN_PASSWORD -or
      $null -ne $sync.environment.EMEBEL_MIGRATOR_PASSWORD) {
    throw "Only the isolated sync image may receive the token file path, not the token value."
  }
  if ($sync.depends_on.postgres.condition -ne "service_healthy" -or
      $sync.depends_on.migrate.condition -ne "service_completed_successfully") {
    throw "Shopify sync must wait for healthy PostgreSQL and completed migrations."
  }

  $secretMounted = $false
  foreach ($secret in @($sync.secrets)) {
    if (($secret -is [string] -and $secret -eq "shopify_admin_access_token") -or
        ($secret.source -eq "shopify_admin_access_token" -and
         $secret.target -eq "shopify_admin_access_token")) {
      $secretMounted = $true
    }
  }
  if (-not $secretMounted) {
    throw "The Shopify Admin token secret must be mounted only into the sync service."
  }

  $appEnvironmentNames = @($combined.services.app.environment.PSObject.Properties.Name)
  if ($appEnvironmentNames -contains "SHOPIFY_ADMIN_ACCESS_TOKEN" -or
      $appEnvironmentNames -contains "SHOPIFY_ADMIN_ACCESS_TOKEN_FILE" -or
      $null -ne $combined.services.app.secrets) {
    throw "The application service must not receive Shopify Admin configuration or secrets."
  }
  $roleProvisioner = $combined.services."shopify-sync-role"
  $roleEnvironmentNames = @($roleProvisioner.environment.PSObject.Properties.Name)
  if ($roleProvisioner.restart -ne "no" -or
      $null -ne $roleProvisioner.environment.SHOPIFY_ADMIN_ACCESS_TOKEN -or
      $roleEnvironmentNames -contains "SHOPIFY_ADMIN_ACCESS_TOKEN_FILE" -or
      $null -ne $roleProvisioner.secrets -or
      $null -eq $roleProvisioner.environment.PGPASSWORD -or
      $null -eq $roleProvisioner.environment.EMEBEL_SHOPIFY_SYNC_PASSWORD) {
    throw "The one-shot DB role provisioner must not receive Shopify Admin credentials."
  }

  if ((Get-Content -LiteralPath ".dockerignore") -notcontains "/secrets/") {
    throw "Local secret files must be excluded from the Docker build context."
  }

  Write-Output "Shopify Compose configuration checks passed."
}
finally {
  if ($null -eq $previousTokenFile) {
    Remove-Item Env:\SHOPIFY_ADMIN_ACCESS_TOKEN_FILE -ErrorAction SilentlyContinue
  }
  else {
    $env:SHOPIFY_ADMIN_ACCESS_TOKEN_FILE = $previousTokenFile
  }
  if ($null -eq $previousShopDomain) {
    Remove-Item Env:\SHOPIFY_SHOP_DOMAIN -ErrorAction SilentlyContinue
  }
  else {
    $env:SHOPIFY_SHOP_DOMAIN = $previousShopDomain
  }
  if ($null -eq $previousConfirmDomain) {
    Remove-Item Env:\SHOPIFY_SYNC_CONFIRM_DOMAIN -ErrorAction SilentlyContinue
  }
  else {
    $env:SHOPIFY_SYNC_CONFIRM_DOMAIN = $previousConfirmDomain
  }
  if ($null -eq $previousSyncNames) {
    Remove-Item Env:\SHOPIFY_SYNC_NAMES -ErrorAction SilentlyContinue
  }
  else {
    $env:SHOPIFY_SYNC_NAMES = $previousSyncNames
  }
  if (Test-Path -LiteralPath $temporarySecretPath) {
    Remove-Item -LiteralPath $temporarySecretPath -Force
  }
  Pop-Location
}
