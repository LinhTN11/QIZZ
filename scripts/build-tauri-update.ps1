param(
  [string]$Owner = "LinhTN11",
  [string]$Repo = "QIZZ"
)

$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $PSScriptRoot
$keyPath = Join-Path $env:USERPROFILE ".qizz\updater\qizz-updater.key"
$passwordPath = Join-Path $env:USERPROFILE ".qizz\updater\qizz-updater.password.txt"
$releaseDir = Join-Path $root ".release"

if (-not (Test-Path -LiteralPath $keyPath)) {
  throw "Missing updater private key: $keyPath"
}

if (-not (Test-Path -LiteralPath $passwordPath)) {
  throw "Missing updater key password: $passwordPath"
}

$env:TAURI_SIGNING_PRIVATE_KEY = (Get-Content -LiteralPath $keyPath -Raw).Trim()
$env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD = (Get-Content -LiteralPath $passwordPath -Raw).Trim()
Remove-Item -LiteralPath $releaseDir -Recurse -Force -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Force -Path $releaseDir | Out-Null

Push-Location $root
try {
  npm.cmd run build:tauri
  if ($LASTEXITCODE -ne 0) {
    throw "Tauri build failed with exit code $LASTEXITCODE"
  }
} finally {
  Pop-Location
}

$config = Get-Content -LiteralPath (Join-Path $root "src-tauri\tauri.conf.json") -Raw | ConvertFrom-Json
$version = $config.version
$bundleRoot = Join-Path $root "src-tauri\target\release\bundle"
$installer = Get-ChildItem -LiteralPath $bundleRoot -Recurse -File |
  Where-Object { $_.Name -like "QIZZ_${version}_x64-setup.exe" } |
  Select-Object -First 1

if (-not $installer) {
  throw "Could not find NSIS installer for version $version under $bundleRoot"
}

$signaturePath = "$($installer.FullName).sig"
if (-not (Test-Path -LiteralPath $signaturePath)) {
  npm.cmd run tauri -- signer sign --private-key-path $keyPath $installer.FullName
  if ($LASTEXITCODE -ne 0) {
    throw "Signing updater installer failed with exit code $LASTEXITCODE"
  }
}

$signatureFile = Get-Item -LiteralPath $signaturePath -ErrorAction SilentlyContinue
if (-not $signatureFile) {
  throw "Could not find updater signature after signing: $signaturePath"
}

$assetName = $installer.Name
$assetUrl = "https://github.com/$Owner/$Repo/releases/download/v$version/$assetName"
$signature = (Get-Content -LiteralPath $signatureFile.FullName -Raw).Trim()

$manifest = [ordered]@{
  version = $version
  notes = "QIZZ $version"
  pub_date = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
  platforms = [ordered]@{
    "windows-x86_64" = [ordered]@{
      signature = $signature
      url = $assetUrl
    }
  }
}

Copy-Item -LiteralPath $installer.FullName -Destination (Join-Path $releaseDir $installer.Name)
Copy-Item -LiteralPath $signatureFile.FullName -Destination (Join-Path $releaseDir $signatureFile.Name)
$manifest | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath (Join-Path $releaseDir "latest.json") -Encoding UTF8

Write-Host ""
Write-Host "Release files are ready in $releaseDir"
Write-Host "Upload these to GitHub release tag v${version}:"
Write-Host " - $assetName"
Write-Host " - $($signatureFile.Name)"
Write-Host " - latest.json"
