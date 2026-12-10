$ErrorActionPreference = "Stop"

$projectRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$environmentNames = @(
  "STAGING_ECR_REPOSITORY_URI",
  "APP_IMAGE_TAG",
  "MIGRATION_IMAGE_TAG",
  "STAGING_APP_ENV_FILE",
  "STAGING_MIGRATE_ENV_FILE"
)
$previousEnvironment = @{}
foreach ($name in $environmentNames) {
  $previousEnvironment[$name] = [Environment]::GetEnvironmentVariable($name, "Process")
}

Push-Location $projectRoot
try {
  $exampleEnvironment = Join-Path $projectRoot ".env.compose.example"
  $env:STAGING_ECR_REPOSITORY_URI = "123456789012.dkr.ecr.ap-southeast-2.amazonaws.com/emebel-staging"
  $env:APP_IMAGE_TAG = "sha-" + ("a" * 40) + "-123456-1"
  $env:MIGRATION_IMAGE_TAG = "migrate-" + ("a" * 40) + "-123456-1"
  $env:STAGING_APP_ENV_FILE = $exampleEnvironment
  $env:STAGING_MIGRATE_ENV_FILE = $exampleEnvironment

  $output = & docker compose `
    --project-name "emebel-staging-deployment-check" `
    --env-file ".env.compose.example" `
    -f "docker-compose.staging.yml" `
    --profile migrate `
    config --format json
  if ($LASTEXITCODE -ne 0) {
    throw "Staging deployment Compose configuration could not be resolved."
  }

  $config = ($output -join [Environment]::NewLine) | ConvertFrom-Json
  $expectedAppImage = "$($env:STAGING_ECR_REPOSITORY_URI):$($env:APP_IMAGE_TAG)"
  $expectedMigrationImage = "$($env:STAGING_ECR_REPOSITORY_URI):$($env:MIGRATION_IMAGE_TAG)"
  if ($config.services.app.image -ne $expectedAppImage -or
      $config.services.migrate.image -ne $expectedMigrationImage) {
    throw "Application and migration services must use the configured immutable ECR images."
  }

  if ($null -ne $config.services.app.build -or
      $null -ne $config.services.migrate.build -or
      $config.services.app.pull_policy -ne "always" -or
      $config.services.migrate.pull_policy -ne "always") {
    throw "The staging host must pull prebuilt images and must not build them locally."
  }

  $appPorts = @($config.services.app.ports)
  if ($appPorts.Count -ne 1 -or
      $appPorts[0].host_ip -ne "127.0.0.1" -or
      [string]$appPorts[0].target -ne "5000") {
    throw "The staging application must publish only its loopback-bound HTTP port."
  }

  if (@($config.services.migrate.profiles) -notcontains "migrate") {
    throw "The migration image must remain behind the explicit migrate profile."
  }

  $deploymentScriptsPath = Join-Path (Join-Path $projectRoot "script") "deployment"
  foreach ($scriptName in @("deploy-staging-remote.sh", "rollback-staging-remote.sh")) {
    $scriptPath = Join-Path $deploymentScriptsPath $scriptName
    $scriptContent = Get-Content -LiteralPath $scriptPath -Raw
    foreach ($environmentFile in @('$app_env', '$migration_env')) {
      $readCheck = 'sudo -n test -r "' + $environmentFile + '"'
      if ($scriptContent -notmatch [regex]::Escape($readCheck)) {
        throw "$scriptName must validate root access to the restricted staging environment files."
      }
    }
  }

  Write-Output "Staging deployment Compose checks passed."
}
finally {
  Pop-Location
  foreach ($name in $environmentNames) {
    [Environment]::SetEnvironmentVariable($name, $previousEnvironment[$name], "Process")
  }
}
