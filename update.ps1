# update.ps1 — به‌روزرسانی خودکار پلاگین از گیت‌هاب
# از https://github.com/mehdi2zh/persian-captions می‌گیرد و جایگزین می‌کند.
# مدل‌های دانلودشده هرگز پاک یا دوباره دانلود نمی‌شوند.

$ErrorActionPreference = "Continue"
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$RepoUrl  = "https://codeload.github.com/mehdi2zh/persian-captions/zip/refs/heads/main"
$DestDir  = Join-Path $env:APPDATA "Adobe\CEP\extensions\persian-captions-panel"
$TempZip  = Join-Path $env:TEMP "persian-captions-update.zip"
$TempDir  = Join-Path $env:TEMP "persian-captions-update"

function Log($m) { Write-Host "[persian-captions] $m" }

Log "در حال دریافت آخرین نسخه از گیت‌هاب..."
try {
  Invoke-WebRequest -Uri $RepoUrl -OutFile $TempZip -UseBasicParsing -TimeoutSec 300
} catch {
  Log ("خطا در دانلود: " + $_.Exception.Message)
  exit 1
}

if (Test-Path $TempDir) { Remove-Item $TempDir -Recurse -Force }
try {
  Expand-Archive -Path $TempZip -DestinationPath $TempDir -Force
} catch {
  Log ("خطا در استخراج: " + $_.Exception.Message)
  exit 1
}

# پوشه استخراج‌شده: persian-captions-main
$SrcRoot = Get-ChildItem $TempDir -Directory | Select-Object -First 1
if (-not $SrcRoot) { Log "ساختار فایل دانلودی نامعتبر است"; exit 1 }

# کپی panel/* روی مقصد (فایل‌های جایگزین می‌شوند؛ مدل‌ها بیرون از این پوشه‌اند)
$SrcPanel = Join-Path $SrcRoot.FullName "panel"
if (-not (Test-Path $SrcPanel)) { Log "پوشه panel در نسخه جدید پیدا نشد"; exit 1 }

New-Item -ItemType Directory -Path $DestDir -Force | Out-Null
try {
  Copy-Item -Path (Join-Path $SrcPanel "*") -Destination $DestDir -Recurse -Force
} catch {
  Log ("خطا در کپی فایل‌ها (پریمیر باز است؟ ببند و دوباره بزن): " + $_.Exception.Message)
  exit 1
}

# کپی اسکریپت‌های به‌روزرسانی کنار خود پلاگین (نصب‌شده) تا دفعه بعد از همان‌جا اجرا شود
foreach ($f in @("update.bat", "update.ps1", "install.bat", "repair.bat", "repair.ps1", "README.md")) {
  $src = Join-Path $SrcRoot.FullName $f
  if (Test-Path $src) { Copy-Item $src -Destination (Join-Path $DestDir $f) -Force }
}

Get-ChildItem -Path $DestDir -Recurse -File | Unblock-File -ErrorAction SilentlyContinue

Remove-Item $TempZip -Force -ErrorAction SilentlyContinue
Remove-Item $TempDir -Recurse -Force -ErrorAction SilentlyContinue

Log "به‌روزرسانی کامل شد."
Log "نکته: مدل‌های ترنسکریپشن دست‌نخورده ماندند (دانلود تکراری نداریم)."
Log "اگر پریمیر باز است، آن را ببند و دوباره باز کن."
