param(
  [string]$Owner = "LinhTN11",
  [string]$Repo = "QIZZ",
  [string]$Notes = ""
)

$ErrorActionPreference = "Stop"

function Get-ReleaseNotesForVersion {
  param(
    [string]$NotesFilePath,
    [string]$TargetVersion
  )

  if (-not (Test-Path -LiteralPath $NotesFilePath)) {
    return ""
  }

  $content = [System.IO.File]::ReadAllText($NotesFilePath, [System.Text.Encoding]::UTF8)
  $lines = $content -split "\r?\n"
  $escapedVersion = [regex]::Escape($TargetVersion)
  $startPattern = "^##\s+$escapedVersion\s*$"
  $nextHeadingPattern = "^##\s+"
  $collecting = $false
  $collected = New-Object System.Collections.Generic.List[string]

  foreach ($line in $lines) {
    if (-not $collecting) {
      if ($line -match $startPattern) {
        $collecting = $true
      }
      continue
    }

    if ($line -match $nextHeadingPattern) {
      break
    }

    $collected.Add($line)
  }

  return ($collected -join "`n").Trim()
}

$root = Split-Path -Parent $PSScriptRoot
$keyPath = Join-Path $env:USERPROFILE ".qizz\updater\qizz-updater.key"
$passwordPath = Join-Path $env:USERPROFILE ".qizz\updater\qizz-updater.password.txt"
$releaseDir = Join-Path $root ".release"
$publicReleaseDir = Join-Path $root "releases"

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
$assetUrl = "https://raw.githubusercontent.com/$Owner/$Repo/main/releases/$assetName"
$signature = (Get-Content -LiteralPath $signatureFile.FullName -Raw).Trim()

$resolvedNotes = $Notes.Trim()
if (-not $resolvedNotes) {
  $notesFilePath = Join-Path $root "docs\RELEASE_NOTES.md"
  $resolvedNotes = Get-ReleaseNotesForVersion -NotesFilePath $notesFilePath -TargetVersion $version
}

if (-not $resolvedNotes) {
  throw "Missing user-friendly release notes for version $version in docs/RELEASE_NOTES.md. Add a '## $version' section in plain Vietnamese for end users before building a release."
}

$manifest = [ordered]@{
  version = $version
  notes = $resolvedNotes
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
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
[System.IO.File]::WriteAllText(
  (Join-Path $releaseDir "latest.json"),
  ($manifest | ConvertTo-Json -Depth 8),
  $utf8NoBom
)

Remove-Item -LiteralPath $publicReleaseDir -Recurse -Force -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Force -Path $publicReleaseDir | Out-Null
Copy-Item -LiteralPath (Join-Path $releaseDir $installer.Name) -Destination (Join-Path $publicReleaseDir $installer.Name)
Copy-Item -LiteralPath (Join-Path $releaseDir $signatureFile.Name) -Destination (Join-Path $publicReleaseDir $signatureFile.Name)
Copy-Item -LiteralPath (Join-Path $releaseDir "latest.json") -Destination (Join-Path $publicReleaseDir "latest.json")

Write-Host ""
Write-Host "Release files are ready in $releaseDir"
Write-Host "Tracked updater files were mirrored to $publicReleaseDir"
Write-Host "Commit and push these files to publish version v${version}:"
Write-Host " - $assetName"
Write-Host " - $($signatureFile.Name)"
Write-Host " - latest.json"
