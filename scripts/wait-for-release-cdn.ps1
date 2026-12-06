param(
  [string]$ExpectedVersion = "",
  [int]$TimeoutSeconds = 420,
  [int]$IntervalSeconds = 15
)

$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $PSScriptRoot
if (-not $ExpectedVersion.Trim()) {
  $configPath = Join-Path $root "src-tauri\tauri.conf.json"
  $config = Get-Content -LiteralPath $configPath -Raw | ConvertFrom-Json
  $ExpectedVersion = [string]$config.version
}

$endpoint = "https://raw.githubusercontent.com/LinhTN11/QIZZ/main/releases/latest.json"
$deadline = (Get-Date).AddSeconds($TimeoutSeconds)

Write-Host "Waiting for $endpoint to serve version $ExpectedVersion (timeout ${TimeoutSeconds}s)..."

while ($true) {
  try {
    $res = Invoke-WebRequest -Uri $endpoint -UseBasicParsing -TimeoutSec 15
    $manifest = $res.Content | ConvertFrom-Json
    $liveVersion = [string]$manifest.version
    if ($liveVersion -eq $ExpectedVersion) {
      Write-Host "CDN ready! Live version is $liveVersion."
      exit 0
    }
    Write-Host "[$(Get-Date -Format 'HH:mm:ss')] CDN still serving $liveVersion (waiting for $ExpectedVersion)..."
  } catch {
    Write-Host "[$(Get-Date -Format 'HH:mm:ss')] Poll error: $($_.Exception.Message)"
  }

  if ((Get-Date) -ge $deadline) {
    throw "Timed out waiting for $endpoint to serve version $ExpectedVersion."
  }

  Start-Sleep -Seconds $IntervalSeconds
}
