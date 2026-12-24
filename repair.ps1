# ============================================================
#  REPAIR - Persian Captions Panel for Premiere Pro
#  Checks install, enables PlayerDebugMode, copies files.
#  Pure ASCII on purpose: cmd.exe cannot display Persian script,
#  so all console messages are English. The panel UI itself is Persian.
# ============================================================

[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8

Write-Host ""
Write-Host "============================================"
Write-Host "  REPAIR - Persian Captions Panel for Premiere"
Write-Host "============================================"
Write-Host ""

$src = Join-Path $PSScriptRoot "panel"
$dst = Join-Path $env:APPDATA "Adobe\CEP\extensions\persian-captions-panel"

# ---------- CHECK 1: source files ----------
Write-Host "[CHECK 1] Source files"
if (Test-Path (Join-Path $src "CSXS\manifest.xml")) {
    Write-Host "  [OK] folder 'panel' found"
} else {
    Write-Host "  [X] folder 'panel' NOT found next to this script!"
    Write-Host "      Run this script from inside the persian-captions folder."
    exit 1
}

# ---------- CHECK 2: current install state ----------
Write-Host ""
Write-Host "[CHECK 2] Current install state"
$requiredFiles = @(
    "CSXS\manifest.xml",
    "index.html",
    "css\panel.css",
    "js\CSInterface.js",
    "js\main.js",
    "jsx\premiere-pro.jsx",
    "tools\whisper-cli.exe"
)
$missing = @()
foreach ($f in $requiredFiles) {
    if (-not (Test-Path (Join-Path $dst $f))) { $missing += $f }
}
if ($missing.Count -eq 0) {
    Write-Host "  [OK] panel already installed"
} else {
    Write-Host "  [X] missing files:"
    foreach ($m in $missing) { Write-Host "      - $m" }
}

# ---------- FIX 1: copy/repair panel files ----------
Write-Host ""
Write-Host "[FIX 1] Copy panel files"
New-Item -ItemType Directory -Path $dst -Force | Out-Null
Copy-Item -Path (Join-Path $src "*") -Destination $dst -Recurse -Force
# Windows MOTW unblock - downloaded files may be blocked
Get-ChildItem $dst -Recurse -File | Unblock-File -ErrorAction SilentlyContinue
$stillMissing = @()
foreach ($f in $requiredFiles) {
    if (-not (Test-Path (Join-Path $dst $f))) { $stillMissing += $f }
}
if ($stillMissing.Count -eq 0) {
    Write-Host "  [OK] all files installed"
} else {
    Write-Host "  [X] still missing:"
    foreach ($m in $stillMissing) { Write-Host "      - $m" }
}

# ---------- FIX 2: enable PlayerDebugMode ----------
Write-Host ""
Write-Host "[FIX 2] Enable PlayerDebugMode"
foreach ($v in 9..14) {
    $regPath = "HKCU:\Software\Adobe\CSXS.$v"
    if (-not (Test-Path $regPath)) {
        New-Item -Path $regPath -Force | Out-Null
    }
    New-ItemProperty -Path $regPath -Name "PlayerDebugMode" -Value "1" -PropertyType String -Force | Out-Null
}
Write-Host "  [OK] set for CSXS versions 9 to 14"

# ---------- CHECK 3: verify registry ----------
Write-Host ""
Write-Host "[CHECK 3] Verify registry"
$allOk = $true
foreach ($v in 9..14) {
    $val = (Get-ItemProperty -Path "HKCU:\Software\Adobe\CSXS.$v" -Name "PlayerDebugMode" -ErrorAction SilentlyContinue).PlayerDebugMode
    if ($val -eq "1") {
        Write-Host "  [OK] CSXS.$v : PlayerDebugMode = 1"
    } else {
        Write-Host "  [X] CSXS.$v : not set"
        $allOk = $false
    }
}

# ---------- CHECK 4: installed Premiere version ----------
Write-Host ""
Write-Host "[CHECK 4] Installed Premiere version"
$foundPremiere = $false
foreach ($root in @("HKLM:\SOFTWARE\Adobe\Premiere Pro", "HKLM:\SOFTWARE\WOW6432Node\Adobe\Premiere Pro")) {
    $keys = Get-ChildItem $root -ErrorAction SilentlyContinue
    foreach ($k in $keys) {
        Write-Host "  [OK] found: Premiere Pro $($k.PSChildName)"
        $foundPremiere = $true
    }
}
if (-not $foundPremiere) {
    Write-Host "  [!] not found in registry - OK if Store version"
}

# ---------- summary ----------
Write-Host ""
Write-Host "============================================"
if ($stillMissing.Count -eq 0 -and $allOk) {
    Write-Host "  RESULT: ALL CHECKS PASSED"
} else {
    Write-Host "  RESULT: SEE [X] LINES ABOVE"
}
Write-Host "============================================"
Write-Host ""
Write-Host "  NEXT STEPS:"
Write-Host "  1. Close Premiere completely - File > Exit"
Write-Host "  2. Reopen Premiere and open a sequence"
Write-Host "  3. Menu: Window > Extensions (Legacy) > Persian Captions"
Write-Host ""
Write-Host "  Manual check - press Win+R and paste:"
Write-Host "  $dst"
Write-Host ""
Write-Host "  If the panel is still missing, send this window's text"
Write-Host "  to the assistant."
Write-Host "============================================"
Write-Host ""
