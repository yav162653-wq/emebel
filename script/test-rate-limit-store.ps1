$ErrorActionPreference = "Stop"

$projectRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$runId = [Guid]::NewGuid().ToString("N")
$containerName = "emebel-rate-limit-$runId"
$volumeName = "emebel-rate-limit-data-$runId"
$installPrefix = "test-$runId"
$listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, 0)
$listener.Start()
$port = ([System.Net.IPEndPoint]$listener.LocalEndpoint).Port
$listener.Stop()
$containerCreated = $false
$originalEnvironment = @{
  NODE_ENV = $env:NODE_ENV
  VALKEY_TEST_PHASE = $env:VALKEY_TEST_PHASE
  VALKEY_TEST_URL = $env:VALKEY_TEST_URL
  VALKEY_TEST_PREFIX = $env:VALKEY_TEST_PREFIX
  VALKEY_TEST_CONTAINER = $env:VALKEY_TEST_CONTAINER
  RATE_LIMIT_STORE = $env:RATE_LIMIT_STORE
  RATE_LIMIT_PREFIX = $env:RATE_LIMIT_PREFIX
  VALKEY_URL = $env:VALKEY_URL
}

function Wait-Valkey {
  param([string]$Name)

  for ($attempt = 0; $attempt -lt 40; $attempt++) {
    & docker exec $Name valkey-cli ping *> $null
    if ($LASTEXITCODE -eq 0) {
      return
    }
    Start-Sleep -Milliseconds 250
  }

  throw "Disposable Valkey did not become ready."
}

function Invoke-ValkeyTestPhase {
  param([string]$Phase)

  $env:VALKEY_TEST_PHASE = $Phase
  & npx tsx --test "server/middleware/rateLimiter.integration.test.ts"
  if ($LASTEXITCODE -ne 0) {
    throw "Valkey integration test phase '$Phase' failed."
  }
}

try {
  Push-Location $projectRoot
  $containerId = & docker run `
    --detach `
    --name $containerName `
    --publish "127.0.0.1:${port}:6379" `
    --volume "${volumeName}:/data" `
    valkey/valkey:8-alpine `
    valkey-server --appendonly yes --appendfsync always
  if ($LASTEXITCODE -ne 0) {
    throw "Could not start disposable Valkey."
  }
  $containerCreated = $true

  $env:VALKEY_TEST_URL = "redis://127.0.0.1:$port"
  $env:VALKEY_TEST_PREFIX = $installPrefix
  $env:VALKEY_TEST_CONTAINER = $containerName
  $env:NODE_ENV = "test"
  $env:RATE_LIMIT_STORE = "valkey"
  $env:RATE_LIMIT_PREFIX = "$installPrefix-restart"
  $env:VALKEY_URL = $env:VALKEY_TEST_URL

  Wait-Valkey $containerName
  Invoke-ValkeyTestPhase "exercise"

  & docker restart $containerName *> $null
  if ($LASTEXITCODE -ne 0) {
    throw "Could not restart disposable Valkey for persistence verification."
  }
  Wait-Valkey $containerName
  Invoke-ValkeyTestPhase "persistence"

  Invoke-ValkeyTestPhase "outage"
  Write-Output "Valkey shared-store integration checks passed."
}
finally {
  if ($containerCreated) {
    $running = & docker inspect --format "{{.State.Running}}" $containerName 2>$null
    if ($LASTEXITCODE -eq 0 -and $running -eq "true") {
      & docker stop $containerName *> $null
    }
    & docker rm $containerName *> $null
    & docker volume rm $volumeName *> $null
  }
  foreach ($name in $originalEnvironment.Keys) {
    if ($null -eq $originalEnvironment[$name]) {
      Remove-Item "Env:\$name" -ErrorAction SilentlyContinue
    }
    else {
      Set-Item "Env:\$name" $originalEnvironment[$name]
    }
  }
  if ((Get-Location).Path -eq $projectRoot.Path) {
    Pop-Location
  }
}
