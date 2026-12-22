#!/bin/bash
# ============================================================
#  نصب پنل «زیرنویس فارسی» برای ادوبی پریمیر پرو - مک
#  کارها: فعال‌سازی PlayerDebugMode + کپی پنل + حذف قرنطینه
# ============================================================
set -e

echo ""
echo "============================================"
echo "  نصب پنل زیرنویس فارسی برای پریمیر پرو"
echo "============================================"
echo ""

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
SRC="$SCRIPT_DIR/panel"
DST="$HOME/Library/Application Support/Adobe/CEP/extensions/persian-captions-panel"

# --- گام ۱: فعال‌سازی حالت توسعه‌دهنده ---
echo "[1/4] فعال‌سازی حالت توسعه‌دهنده (PlayerDebugMode)..."
for v in 9 10 11 12 13 14; do
  defaults write "com.adobe.CSXS.$v" PlayerDebugMode 1 2>/dev/null || true
done
echo "      انجام شد."

# --- گام ۲: بررسی وجود فایل‌های منبع ---
if [ ! -f "$SRC/CSXS/manifest.xml" ]; then
  echo "[خطا] پوشه panel پیدا نشد! این اسکریپت باید داخل پوشه persian-captions باشد."
  exit 1
fi

# --- گام ۳: کپی پنل ---
echo "[2/4] کپی فایل‌های پنل..."
mkdir -p "$DST"
cp -R "$SRC/"* "$DST/"
echo "      نصب شد در: $DST"

# --- گام ۴: حذف قرنطینه مک (فایل‌های دانلودشده) ---
echo "[3/4] حذف قرنطینه فایل‌ها..."
xattr -dr com.apple.quarantine "$DST" 2>/dev/null || true
echo "      انجام شد."

echo "[4/4] تمام شد!"
echo ""
echo "============================================"
echo "  حالا این مراحل را انجام بده:"
echo "  1. پریمیر پرو را کاملاً ببند (Cmd+Q)"
echo "  2. دوباره بازش کن و یک پروژه/سکانس باز کن"
echo "  3. برو به: Window > Extensions (Legacy) > زیرنویس فارسی"
echo "     (در نسخه‌های قدیمی‌تر: Window > Extensions)"
echo "  4. در پنل، دکمه «بروزرسانی اطلاعات سکانس» را بزن"
echo "============================================"
echo ""
