$ErrorActionPreference = "Stop"

$projectRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
Set-Location $projectRoot
$rulesPath = "monitoring/prometheus/alert-rules.yml"
$testFiles = @(
  "monitoring/prometheus/alert-tests.yml",
  "monitoring/prometheus/backup-alert-tests.yml",
  "monitoring/prometheus/restore-drill-alert-tests.yml"
)
$promtool = Get-Command promtool -ErrorAction SilentlyContinue

if ($promtool) {
  & $promtool.Source check rules $rulesPath
  if ($LASTEXITCODE -ne 0) { throw "Prometheus alert-rule validation failed" }

  foreach ($testFile in $testFiles) {
    & $promtool.Source test rules $testFile
    if ($LASTEXITCODE -ne 0) { throw "Prometheus alert-rule tests failed: $testFile" }
  }
  exit 0
}

$docker = Get-Command docker -ErrorAction SilentlyContinue
if (-not $docker) {
  throw "Install promtool or Docker to validate Prometheus alert rules"
}

$image = "prom/prometheus:v3.0.1"
$mount = "type=bind,source=$projectRoot,target=/workspace,readonly"
& $docker.Source run --rm --mount $mount --workdir /workspace `
  --entrypoint /bin/promtool $image check rules $rulesPath
if ($LASTEXITCODE -ne 0) { throw "Prometheus alert-rule validation failed" }

foreach ($testFile in $testFiles) {
  & $docker.Source run --rm --mount $mount --workdir /workspace `
    --entrypoint /bin/promtool $image test rules $testFile
  if ($LASTEXITCODE -ne 0) { throw "Prometheus alert-rule tests failed: $testFile" }
}
