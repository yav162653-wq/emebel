$ErrorActionPreference = "Stop"

$projectRoot = Split-Path -Parent $PSScriptRoot
$previousSecretSource = [Environment]::GetEnvironmentVariable("INITIAL_ADMIN_PASSWORD_SOURCE", "Process")
$temporarySecretPath = Join-Path ([System.IO.Path]::GetTempPath()) "emebel-compose-check-$([guid]::NewGuid().ToString('N'))"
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
  $env:INITIAL_ADMIN_PASSWORD_SOURCE = $temporarySecretPath

  $base = Get-ComposeConfig @(
    "--env-file", ".env.compose.example",
    "-f", "docker-compose.yml"
  )
  if ($null -ne $base.services.bootstrap) {
    throw "The default Compose file must not include the bootstrap service."
  }
  if ((Get-Content -LiteralPath ".dockerignore") -notcontains "/secrets/") {
    throw "The bootstrap secret directory must be excluded from the Docker build context."
  }

  $combined = Get-ComposeConfig @(
    "--env-file", ".env.compose.example",
    "-f", "docker-compose.yml",
    "-f", "docker-compose.bootstrap.yml",
    "--profile", "migrate",
    "--profile", "bootstrap"
  )
  $bootstrap = $combined.services.bootstrap
  if ($null -eq $bootstrap) {
    throw "The explicit bootstrap Compose override must define the bootstrap service."
  }
  if ($bootstrap.restart -ne "no" -or $bootstrap.profiles -notcontains "bootstrap") {
    throw "The bootstrap service must be a one-shot bootstrap-profile job."
  }

  $bootstrapEnvironmentNames = @($bootstrap.environment.PSObject.Properties.Name)
  if ($bootstrap.environment.DATABASE_URL -notmatch "postgresql://emebel_app:" -or
      $bootstrapEnvironmentNames -contains "MIGRATION_DATABASE_URL" -or
      $bootstrapEnvironmentNames -contains "POSTGRES_ADMIN_PASSWORD" -or
      $bootstrapEnvironmentNames -contains "INITIAL_ADMIN_PASSWORD") {
    throw "The bootstrap service must use only runtime DB credentials and a password file."
  }

  $secretMounted = $false
  foreach ($secret in @($bootstrap.secrets)) {
    if (($secret -is [string] -and $secret -eq "initial_admin_password") -or
        ($secret.source -eq "initial_admin_password" -and
         $secret.target -eq "/run/secrets/initial_admin_password")) {
      $secretMounted = $true
    }
  }
  if (-not $secretMounted -or
      $bootstrap.environment.INITIAL_ADMIN_PASSWORD_FILE -ne "/run/secrets/initial_admin_password") {
    throw "The password secret must be mounted only at the bootstrap password-file path."
  }

  if ($bootstrap.depends_on.postgres.condition -ne "service_healthy" -or
      $bootstrap.depends_on.migrate.condition -ne "service_completed_successfully") {
    throw "Bootstrap must wait for healthy PostgreSQL and successful migrations."
  }
  $appBootstrapEnvironmentNames = @(
    $combined.services.app.environment.PSObject.Properties.Name |
      Where-Object { $_ -like "INITIAL_ADMIN_*" }
  )
  if ($appBootstrapEnvironmentNames.Count -gt 0 -or $null -ne $combined.services.app.secrets) {
    throw "The application service must not receive bootstrap configuration or secrets."
  }

  Write-Output "Bootstrap Compose configuration checks passed."
}
finally {
  if ($null -eq $previousSecretSource) {
    Remove-Item Env:\INITIAL_ADMIN_PASSWORD_SOURCE -ErrorAction SilentlyContinue
  }
  else {
    $env:INITIAL_ADMIN_PASSWORD_SOURCE = $previousSecretSource
  }
  if (Test-Path -LiteralPath $temporarySecretPath) {
    Remove-Item -LiteralPath $temporarySecretPath -Force
  }
  Pop-Location
}
