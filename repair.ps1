# ============================================================
#  ترمیم و عیب‌یابی پنل «زیرنویس فارسی» برای پریمیر پرو
#  نکته مهم: این فایل باید UTF-8 WITH BOM ذخیره شود
#  (ویندوز PowerShell بدون BOM، متن فارسی را خراب می‌خواند)
#
#  کارها:
#    1. بررسی نصب بودن پنل
#    2. فعال‌سازی PlayerDebugMode برای همه نسخه‌های CEP
#    3. کپی/ترمیم فایل‌های پنل + باز کردن قفل MOTW
#    4. نمایش نتیجه با نشانگرهای [OK] و [X]
# ============================================================

[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8

Write-Host ""
Write-Host "============================================"
Write-Host "  REPAIR - Persian Captions Panel for Premiere"
Write-Host "  ترمیم و عیب‌یابی پنل زیرنویس فارسی"
Write-Host "============================================"
Write-Host ""

$src = Join-Path $PSScriptRoot "panel"
$dst = Join-Path $env:APPDATA "Adobe\CEP\extensions\persian-captions-panel"

# ---------- بررسی 1: فایل‌های منبع ----------
Write-Host "[CHECK 1] Source files / فایل‌های منبع"
if (Test-Path (Join-Path $src "CSXS\manifest.xml")) {
    Write-Host "  [OK] folder 'panel' found / پوشه panel پیدا شد"
} else {
    Write-Host "  [X] folder 'panel' NOT found next to this script!"
    Write-Host "      پوشه panel کنار این اسکریپت نیست"
    Write-Host "      Run this script from inside the persian-captions folder."
    exit 1
}

# ---------- بررسی 2: وضعیت فعلی نصب ----------
Write-Host ""
Write-Host "[CHECK 2] Current install state / وضعیت فعلی نصب"
$requiredFiles = @(
    "CSXS\manifest.xml",
    "index.html",
    "css\panel.css",
    "js\CSInterface.js",
    "js\main.js",
    "jsx\premiere-pro.jsx"
)
$missing = @()
foreach ($f in $requiredFiles) {
    if (-not (Test-Path (Join-Path $dst $f))) { $missing += $f }
}
if ($missing.Count -eq 0) {
    Write-Host "  [OK] panel already installed / پنل قبلا نصب است"
} else {
    Write-Host "  [X] missing files / فایل‌های گمشده:"
    foreach ($m in $missing) { Write-Host "      - $m" }
}

# ---------- اقدام 1: کپی/ترمیم فایل‌های پنل ----------
Write-Host ""
Write-Host "[FIX 1] Copy panel files / کپی فایل‌های پنل"
New-Item -ItemType Directory -Path $dst -Force | Out-Null
Copy-Item -Path (Join-Path $src "*") -Destination $dst -Recurse -Force
# باز کردن قفل MOTW ویندوز - Windows unblock (downloaded files may be blocked)
Get-ChildItem $dst -Recurse -File | Unblock-File -ErrorAction SilentlyContinue
$stillMissing = @()
foreach ($f in $requiredFiles) {
    if (-not (Test-Path (Join-Path $dst $f))) { $stillMissing += $f }
}
if ($stillMissing.Count -eq 0) {
    Write-Host "  [OK] all files installed / همه فایل‌ها نصب شدند"
} else {
    Write-Host "  [X] still missing / هنوز نیست:"
    foreach ($m in $stillMissing) { Write-Host "      - $m" }
}

# ---------- اقدام 2: فعال‌سازی PlayerDebugMode ----------
Write-Host ""
Write-Host "[FIX 2] Enable PlayerDebugMode / فعال‌سازی PlayerDebugMode"
foreach ($v in 9..14) {
    $regPath = "HKCU:\Software\Adobe\CSXS.$v"
    if (-not (Test-Path $regPath)) {
        New-Item -Path $regPath -Force | Out-Null
    }
    New-ItemProperty -Path $regPath -Name "PlayerDebugMode" -Value "1" -PropertyType String -Force | Out-Null
}
Write-Host "  [OK] set for CSXS versions 9 to 14 / برای نسخه‌های 9 تا 14 تنظیم شد"

# ---------- بررسی 3: تایید رجیستری ----------
Write-Host ""
Write-Host "[CHECK 3] Verify registry / تایید رجیستری"
$allOk = $true
foreach ($v in 9..14) {
    $val = (Get-ItemProperty -Path "HKCU:\Software\Adobe\CSXS.$v" -Name "PlayerDebugMode" -ErrorAction SilentlyContinue).PlayerDebugMode
    if ($val -eq "1") {
        Write-Host "  [OK] CSXS.$v : PlayerDebugMode = 1"
    } else {
        Write-Host "  [X] CSXS.$v : not set / تنظیم نشد"
        $allOk = $false
    }
}

# ---------- بررسی 4: نسخه پریمیر نصب‌شده ----------
Write-Host ""
Write-Host "[CHECK 4] Installed Premiere version / نسخه پریمیر نصب‌شده"
$foundPremiere = $false
foreach ($root in @("HKLM:\SOFTWARE\Adobe\Premiere Pro", "HKLM:\SOFTWARE\WOW6432Node\Adobe\Premiere Pro")) {
    $keys = Get-ChildItem $root -ErrorAction SilentlyContinue
    foreach ($k in $keys) {
        Write-Host "  [OK] found / یافت شد: Premiere Pro $($k.PSChildName)"
        $foundPremiere = $true
    }
}
if (-not $foundPremiere) {
    Write-Host "  [!] not found in registry - OK if Store version"
    Write-Host "      در رجیستری نبود - اگر نسخه Store باشد طبیعی است"
}

# ---------- خلاصه ----------
Write-Host ""
Write-Host "============================================"
if ($stillMissing.Count -eq 0 -and $allOk) {
    Write-Host "  RESULT: ALL CHECKS PASSED / همه بررسی‌ها موفق"
} else {
    Write-Host "  RESULT: SEE RED LINES ABOVE / خطاهای بالا را ببین"
}
Write-Host "============================================"
Write-Host ""
Write-Host "  NEXT STEPS / مراحل بعدی:"
Write-Host "  1. Close Premiere completely - File > Exit"
Write-Host "     پریمیر را کاملاً ببند - فقط بستن پروژه کافی نیست"
Write-Host "  2. Reopen Premiere and open a sequence"
Write-Host "     دوباره باز کن و یک سکانس باز کن"
Write-Host "  3. Menu: Window > Extensions (Legacy) > زیرنویس فارسی"
Write-Host ""
Write-Host "  Manual check / بررسی دستی - press Win+R and paste:"
Write-Host "  $dst"
Write-Host ""
Write-Host "  If the panel is still missing, send this window's text"
Write-Host "  to the assistant. اگر باز هم پنل نبود، متن همین پنجره را بفرست."
Write-Host "============================================"
Write-Host ""
