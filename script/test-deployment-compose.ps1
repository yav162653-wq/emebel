$ErrorActionPreference = "Stop"

$projectRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$projectName = "emebel-deployment-isolation-check"
Push-Location $projectRoot

try {
  $output = & docker compose `
    --project-name $projectName `
    --env-file ".env.compose.example" `
    -f "docker-compose.yml" `
    config --format json
  if ($LASTEXITCODE -ne 0) {
    throw "Docker Compose deployment configuration could not be resolved."
  }

  $config = ($output -join [Environment]::NewLine) | ConvertFrom-Json
  $databasePorts = @($config.services.postgres.ports)
  if ($null -ne $config.services.postgres.ports -and $databasePorts.Count -gt 0) {
    throw "PostgreSQL must not publish a host port."
  }

  $valkeyPorts = @($config.services.valkey.ports)
  if ($null -ne $config.services.valkey.ports -and $valkeyPorts.Count -gt 0) {
    throw "Valkey must not publish a host port."
  }

  $appPorts = @($config.services.app.ports)
  if ($appPorts.Count -ne 1 -or
      $appPorts[0].host_ip -ne "127.0.0.1" -or
      [string]$appPorts[0].target -ne "5000") {
    throw "The application must publish only its loopback-bound HTTP port."
  }

  if ($config.services.app.stop_grace_period -ne "35s") {
    throw "The application stop grace period must allow the HTTP shutdown and cleanup window."
  }

  if ($config.services.valkey.image -ne "valkey/valkey:8-alpine" -or
      $null -eq $config.services.valkey.healthcheck -or
      $config.services.valkey.volumes.Count -ne 1) {
    throw "Valkey must use the configured persistent service with a healthcheck."
  }

  if ($config.services.app.environment.RATE_LIMIT_STORE -ne "valkey" -or
      $config.services.app.environment.RATE_LIMIT_PREFIX -ne "emebel-local" -or
      $config.services.app.environment.VALKEY_URL -notmatch "@valkey:6379$" -or
      $config.services.app.depends_on.valkey.condition -ne "service_healthy") {
    throw "The application must use the private healthy Valkey service and install prefix."
  }

  $network = $config.networks.default
  if ($null -eq $network -or
      $network.external -eq $true -or
      $network.name -ne "${projectName}_default") {
    throw "Compose must use a project-scoped, non-external default network."
  }

  foreach ($serviceName in @("postgres", "valkey", "app")) {
    $serviceNetworks = @(
      $config.services.$serviceName.networks.PSObject.Properties |
        ForEach-Object { $_.Name }
    )
    if ($serviceNetworks -notcontains "default") {
      throw "Service $serviceName must use the project-scoped default network."
    }
  }

  Write-Output "Deployment Compose isolation checks passed."
}
finally {
  Pop-Location
}
