# نقشه راه — فاز ۰ تا ۶

> **وضعیت: فاز ۳ کامل + بازسازی v2 (معماری whisper.cpp مثل Raunen) انجام شد ✅**

## وضعیت فازها

- ✅ **فاز ۰:** آماده‌سازی محیط CEP + پنل نمونه + PlayerDebugMode
- ✅ **فاز ۱:** استخراج WAV از سکانس با پریست `WAV_16kHz_Mono.epr`
- ✅ **فاز ۲:** ترنسکریپشن محلی — **باینری whisper.cpp همراه پلاگین** (بدون Python)
- ✅ **فاز ۳:** متن فارسی + RTL — کتابخانه `persian-text.js` (تست‌شده ۱۵/۱۵ در برابر مرجع Python)
- ✅ **v2 بازسازی:** معماری Raunen — باینری در `panel/tools`، مدل‌ها در `%LOCALAPPDATA%` (دانلود یک‌باره)، چندمنبع دانلود (GitHub/hf-mirror/HF/ModelScope)، `update.bat` از گیت‌هاب، `publish.bat` برای انتشار
- 🔲 فاز ۴: خط فارسی چندخطه + چینش هوشمند + ویرایش داخل پنل
- 🔲 فاز ۵: موتور ابری (API) به‌صورت گزینه دوم
- 🔲 فاز ۶: پکیج نهایی + انتشار عمومی

## تصمیم‌های معماری (v2)

- الگو: پلاگین‌های انگلیسی (Raunen/SubtitlePilot) — باینری بومی، بدون سرور و بدون Python
- مدل‌ها: `%LOCALAPPDATA%\PersianCaptions\models` — خارج از پوشه پلاگین تا با به‌روزرسانی پاک نشوند
- مدل پیش‌فرض: `ggml-small-q8_0.bin` (~۲۵۰MB — کیفیت مناسب فارسی)
- به‌روزرسانی: `update.bat` ← zip از `github.com/mehdi2zh/persian-captions` (main)
- انتشار: `publish.bat` + توکن در `token.txt` (gitignore شده)
