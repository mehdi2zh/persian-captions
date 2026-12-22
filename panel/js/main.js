/**
 * منطق اصلی پنل «زیرنویس فارسی» — نسخه ۲ (معماری whisper.cpp مثل Raunen)
 *
 * جریان کار:
 *   1. استخراج WAV از میکس سکانس (ExtendScript + پریست همراه)
 *   2. ترنسکریپشن با باینری whisper-cli.exe (محلی — بدون Python و بدون سرور)
 *   3. ساخت SRT + شکل‌دهی فارسی (persian-text.js — تست‌شده در برابر مرجع)
 *   4. ساخت کپشن ترک روی تایم‌لاین (الگوی رسمی ادوبی)
 *
 * ⚠️ قانون Unicode در CEP: هر متن به ExtendScript با \uXXXX (ASCII خالص)
 *    فرستاده می‌شود و هر نتیجه decode می‌شود.
 */

const csInterface = new CSInterface();
const engine = require('./whisper-engine.js');
const PersianText = require('./persian-text.js');

// ---------- ابزارهای کمکی ----------

function log(message) {
  const el = document.getElementById("log");
  el.textContent += "\n" + message;
  el.scrollTop = el.scrollHeight;
}

function setProgress(percent, text) {
  const box = document.getElementById("progress");
  box.classList.remove("hidden");
  document.getElementById("progress-fill").style.width = Math.max(0, Math.min(100, percent)) + "%";
  if (text) document.getElementById("progress-text").textContent = text;
}

function hideProgress() {
  document.getElementById("progress").classList.add("hidden");
}

function toAsciiLiteral(str) {
  return JSON.stringify(str).replace(/[\u007f-\uffff]/g, function (c) {
    return "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0");
  });
}

function evalJSX(script) {
  return new Promise((resolve, reject) => {
    csInterface.evalScript(script, (result) => {
      if (result === "EvalScript error.") {
        reject(new Error("خطا در اجرای ExtendScript"));
      } else {
        try { resolve(decodeURIComponent(result)); }
        catch (e) { resolve(result); }
      }
    });
  });
}

/**
 * تبدیل کلمات به SRT — گروه‌بندی به کپشن‌های خوانا
 */
function buildSRT(words, maxChars) {
  const cues = [];
  let current = [];
  let currentLen = 0;

  function flush() {
    if (current.length === 0) return;
    const start = current[0].start;
    const end = current[current.length - 1].end;
    const text = current.map((w) => w.text).join(" ");
    cues.push({ start, end, text });
    current = [];
    currentLen = 0;
  }

  for (const word of words) {
    const wlen = word.text.length + 1;
    const gap = current.length > 0 ? word.start - current[current.length - 1].end : 0;
    if (currentLen + wlen > maxChars || gap > 0.8) {
      flush();
    }
    current.push(word);
    currentLen += wlen;
  }
  flush();

  return cues
    .map((cue, i) => `${i + 1}\n${srtTime(cue.start)} --> ${srtTime(cue.end)}\n${cue.text}\n`)
    .join("\n");
}

function srtTime(seconds) {
  const ms = Math.floor((seconds % 1) * 1000);
  const s = Math.floor(seconds) % 60;
  const m = Math.floor(seconds / 60) % 60;
  const h = Math.floor(seconds / 3600);
  const pad = (n, l = 2) => String(n).padStart(l, "0");
  return `${pad(h)}:${pad(m)}:${pad(s)},${pad(ms, 3)}`;
}

// ---------- وضعیت موتور محلی ----------

function checkEngine() {
  const badge = document.getElementById("engine-status");
  const fs = require('fs');
  try {
    if (!fs.existsSync(engine.WHISPER_CLI)) {
      badge.textContent = "موتور: نصب نیست ❌";
      badge.className = "badge badge-off";
      log("باینری whisper-cli پیدا نشد — update.bat را اجرا کن");
      return false;
    }
    const model = engine.findInstalledModel();
    if (!model) {
      badge.textContent = "موتور: مدل نصب نیست ⬇️";
      badge.className = "badge badge-off";
      log("موتور آماده است ولی مدل دانلود نشده — هنگام ترنسکریپت خودکار دانلود می‌شود");
      return true;
    }
    badge.textContent = "موتور: آماده ✅";
    badge.className = "badge badge-on";
    log("موتور محلی آماده است (مدل: " + model + ") — کاملاً آفلاین");
    return true;
  } catch (e) {
    badge.textContent = "موتور: خطا ❌";
    badge.className = "badge badge-off";
    return false;
  }
}

// ---------- اطلاعات سکانس ----------

async function refreshSequenceInfo() {
  try {
    const name = await evalJSX("$.getActiveSequenceName()");
    document.getElementById("sequence-name").textContent = name || "—";
    log("اتصال به پریمیر برقرار ✅ — سکانس فعال: " + name);
  } catch (e) {
    document.getElementById("sequence-name").textContent = "خطا در اتصال";
    log("خطا در اتصال به پریمیر: " + e.message);
  }
}

document.getElementById("btn-refresh").addEventListener("click", function () {
  refreshSequenceInfo();
  checkEngine();
});

// ---------- دکمه اصلی ----------

document.getElementById("btn-transcribe").addEventListener("click", async () => {
  const language = document.getElementById("language").value;
  const maxChars = parseInt(document.getElementById("max-chars").value, 10) || 42;
  const shaped = document.getElementById("shaped-srt").checked;

  const btn = document.getElementById("btn-transcribe");
  btn.disabled = true;

  try {
    // --- گام ۱: استخراج WAV از میکس سکانس ---
    setProgress(5, "در حال استخراج صدا از سکانس...");
    let audioPath = null;
    let offset = 0;

    let panelDirA = "";
    try { panelDirA = csInterface.getSystemPath("extension") || ""; } catch (e) {}
    let panelDirB = window.location ? decodeURI(window.location.pathname || "").replace(/^\//, "") : "";

    const exportResult = await evalJSX("$.exportActiveSequenceAudio(" +
      toAsciiLiteral(panelDirA) + "," + toAsciiLiteral(panelDirB) + ")");

    if (exportResult.indexOf("OK|") === 0) {
      audioPath = exportResult.slice(3);
      log("روش: خروجی WAV از میکس سکانس ✅");
      log("فایل صوتی: " + audioPath);
    } else {
      // جایگزین: فایل منبع اولین کلیپ (فقط اگر WAV باشد — whisper-cli فقط WAV می‌خواند)
      log("خروجی سکانس ممکن نشد (" + exportResult + ")");
      log("روش جایگزین: فایل منبع اولین کلیپ");
      const srcInfo = await evalJSX("$.getSequenceAudioSource()");
      const lines = srcInfo.split("\n");
      if (lines[0] !== "OK") {
        throw new Error("دسترسی به صدا ناموفق: " + (lines[1] || srcInfo));
      }
      audioPath = lines[1];
      offset = parseFloat(lines[2]) - parseFloat(lines[3]);
      log("فایل منبع: " + audioPath + " (آفست: " + offset.toFixed(2) + "s)");
      if (!/\.(wav)$/i.test(audioPath)) {
        throw new Error("فایل منبع WAV نیست و خروجی سکانس هم ناموفق بود. " +
          "کد خطا: " + exportResult + " — این کد را برای پشتیبانی بفرست.");
      }
    }

    // --- گام ۲: دانلود مدل در صورت نیاز (یک‌بار) ---
    let modelId = engine.findInstalledModel();
    if (!modelId) {
      modelId = engine.DEFAULT_MODEL;
      log("مدل نصب نیست — دانلود یک‌باره: " + engine.modelFileName(modelId) + " (~" +
        (engine.MODELS.find(m => m.id === modelId) || {}).mb + "MB)");
      log("این دانلود فقط یک‌بار انجام می‌شود و برای همیشه می‌ماند...");
      await engine.downloadModel(modelId, (p) => {
        const pct = p.fraction ? Math.round(p.fraction * 100) : 0;
        setProgress(5 + p.fraction * 30, "دانلود مدل از " + p.source + " — " + pct + "%");
      });
      log("مدل دانلود شد ✅");
    }

    // --- گام ۳: ترنسکریپشن ---
    setProgress(40, "در حال تبدیل گفتار به متن...");
    const result = await engine.transcribe(audioPath, {
      model: modelId,
      language: language,
      onProgress: (p) => setProgress(40 + p.fraction * 40, p.phase + " " + Math.round(p.fraction * 100) + "%")
    });
    let words = result.words;
    if (!words || words.length === 0) {
      throw new Error("متنی تشخیص داده نشد");
    }
    words = words.map((w) => ({ text: w.text, start: w.start + offset, end: w.end + offset }));
    log("تعداد کلمات: " + words.length + " (زبان تشخیص‌داده: " + result.language + ")");

    // --- گام ۴: ساخت SRT + شکل‌دهی فارسی ---
    setProgress(85, "در حال ساخت زیرنویس...");
    let srt = buildSRT(words, maxChars);
    if (shaped && language === "fa") {
      srt = PersianText.shapeSRTForPremiere(srt);
      log("شکل‌دهی حروف فارسی اعمال شد ✅");
    }

    // --- گام ۵: کپشن ترک روی تایم‌لاین ---
    setProgress(92, "در حال گذاشتن زیرنویس روی تایم‌لاین...");
    const resultMsg = await evalJSX("$.importSRT(" + toAsciiLiteral(srt) + ")");
    log("نتیجه: " + resultMsg);
    if (resultMsg.indexOf("ERROR") === 0) {
      throw new Error(resultMsg);
    }

    setProgress(100, "تمام شد! ✅");
    log("🎉 زیرنویس با موفقیت ساخته شد!");
  } catch (e) {
    log("خطا: " + e.message);
    hideProgress();
  } finally {
    btn.disabled = false;
  }
});

// ---------- راه‌اندازی ----------

checkEngine();
refreshSequenceInfo();
log("پنل «زیرنویس فارسی» آماده است (نسخه ۲ — موتور whisper.cpp).");
