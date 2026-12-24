# update.ps1 - Auto-update Persian Captions plugin from GitHub
# Downloads from https://github.com/mehdi2zh/persian-captions
# Downloaded models are NEVER deleted or re-downloaded.

$ErrorActionPreference = "Continue"
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$RepoUrl  = "https://codeload.github.com/mehdi2zh/persian-captions/zip/refs/heads/main"
$DestDir  = Join-Path $env:APPDATA "Adobe\CEP\extensions\persian-captions-panel"
$TempZip  = Join-Path $env:TEMP "persian-captions-update.zip"
$TempDir  = Join-Path $env:TEMP "persian-captions-update"

function Log($m) { Write-Host "[persian-captions] $m" }

Log "Fetching latest version from GitHub..."
try {
  Invoke-WebRequest -Uri $RepoUrl -OutFile $TempZip -UseBasicParsing -TimeoutSec 300
} catch {
  Log ("Download FAILED: " + $_.Exception.Message)
  exit 1
}

if (Test-Path $TempDir) { Remove-Item $TempDir -Recurse -Force }
try {
  Expand-Archive -Path $TempZip -DestinationPath $TempDir -Force
} catch {
  Log ("Extract FAILED: " + $_.Exception.Message)
  exit 1
}

$SrcRoot = Get-ChildItem $TempDir -Directory | Select-Object -First 1
if (-not $SrcRoot) { Log "Downloaded file structure is invalid"; exit 1 }

$SrcPanel = Join-Path $SrcRoot.FullName "panel"
if (-not (Test-Path $SrcPanel)) { Log "panel folder not found in new version"; exit 1 }

New-Item -ItemType Directory -Path $DestDir -Force | Out-Null
try {
  Copy-Item -Path (Join-Path $SrcPanel "*") -Destination $DestDir -Recurse -Force
} catch {
  Log ("Copy FAILED (Is Premiere open? Close it and retry): " + $_.Exception.Message)
  exit 1
}

# Copy update scripts next to the installed panel so next update runs from there
foreach ($f in @("update.bat", "update.ps1", "install.bat", "repair.bat", "repair.ps1", "README.md")) {
  $src = Join-Path $SrcRoot.FullName $f
  if (Test-Path $src) { Copy-Item $src -Destination (Join-Path $DestDir $f) -Force }
}

Get-ChildItem -Path $DestDir -Recurse -File | Unblock-File -ErrorAction SilentlyContinue

Remove-Item $TempZip -Force -ErrorAction SilentlyContinue
Remove-Item $TempDir -Recurse -Force -ErrorAction SilentlyContinue

Log "Update complete."
Log "Note: transcription models were NOT touched (no re-downloads)."
Log "If Premiere Pro is open, close and reopen it."
