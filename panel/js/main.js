/**
 * منطق اصلی پنل «زیرنویس فارسی» — نسخه ۲.۰.۱ (معماری whisper.cpp مثل Raunen)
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

var PANEL_VERSION = "2.0.5";

// ---------- بارگذاری مقاوم ماژول‌ها ----------
// در CEP، require نسبی ممکن است از مسیر index.html حل شود نه پوشه js/
// برای همین چند مسیر را امتحان می‌کنیم (نسخه‌های مختلف CEP رفتار متفاوت دارند)

function log(message) {
  var el = document.getElementById("log");
  el.textContent += "\n" + message;
  el.scrollTop = el.scrollHeight;
}

function setBadge(text, ok) {
  var badge = document.getElementById("engine-status");
  badge.textContent = text;
  badge.className = ok ? "badge badge-on" : "badge badge-off";
}

function normalizeDir(d) {
  if (!d) return "";
  d = decodeURI(d);
  if (/^file:\/\/\//i.test(d)) { d = d.replace(/^file:\/\/\//i, ""); }
  if (/^\/([A-Za-z]:)/.test(d)) { d = d.substring(1); }
  return d.replace(/\\/g, "/").replace(/\/+$/, "");
}

function loadModule(relPath) {
  var candidates = [];
  var cs = new CSInterface();
  try { candidates.push(normalizeDir(cs.getSystemPath("extension")) + "/" + relPath); } catch (e) {}
  try {
    // مسیر خود صفحه: file:///C:/.../panel/index.html → پوشه panel
    var p = decodeURI(window.location.pathname || "");
    if (/^\/([A-Za-z]:)/.test(p)) { p = p.substring(1); }
    var dir = p.replace(/[^\/]*$/, "");
    candidates.push(dir + relPath);
  } catch (e) {}
  candidates.push("./" + relPath); // تلاش ناامیدانه آخر

  var lastErr = null;
  for (var i = 0; i < candidates.length; i++) {
    try {
      var m = require(candidates[i]);
      log("ماژول لود شد ✅ " + relPath + " ← " + candidates[i]);
      return m;
    } catch (e) { lastErr = e; }
  }
  throw new Error("لود ماژول " + relPath + " ناموفق:\n" +
    candidates.join("\n") + "\n" + (lastErr ? lastErr.message : ""));
}

// ---------- راه‌اندازی با نمایش خطا (هیچ خطایی بی‌صدا نمی‌ماند) ----------

var engine = null;
var PersianText = null;
var csInterface = null;

try {
  csInterface = new CSInterface();
  engine = loadModule("js/whisper-engine.js");
  PersianText = loadModule("js/persian-text.js");
  init();
} catch (e) {
  setBadge("موتور: خطا ❌", false);
  log("خطای راه‌اندازی پنل: " + (e && e.message ? e.message : e));
  log("— اگر این خطا را دیدی، متن همین پنجره را برای دستیار بفرست —");
}

function init() {
  document.getElementById("panel-version").textContent = "v" + PANEL_VERSION;
  log("پنل «زیرنویس فارسی» نسخه " + PANEL_VERSION + " — موتور whisper.cpp");
  log("پوشه پنل: " + normalizeDir(csInterface.getSystemPath("extension")));
  checkEngine();
  refreshSequenceInfo();
  bindButtons();
}

// ---------- ابزارهای کمکی ----------

function setProgress(percent, text) {
  var box = document.getElementById("progress");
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
  return new Promise(function (resolve, reject) {
    csInterface.evalScript(script, function (result) {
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
  var cues = [];
  var current = [];
  var currentLen = 0;

  function flush() {
    if (current.length === 0) return;
    cues.push({
      start: current[0].start,
      end: current[current.length - 1].end,
      text: current.map(function (w) { return w.text; }).join(" ")
    });
    current = [];
    currentLen = 0;
  }

  for (var i = 0; i < words.length; i++) {
    var word = words[i];
    var wlen = word.text.length + 1;
    var gap = current.length > 0 ? word.start - current[current.length - 1].end : 0;
    if (currentLen + wlen > maxChars || gap > 0.8) {
      flush();
    }
    current.push(word);
    currentLen += wlen;
  }
  flush();

  return cues
    .map(function (cue, i) { return (i + 1) + "\n" + srtTime(cue.start) + " --> " + srtTime(cue.end) + "\n" + cue.text + "\n"; })
    .join("\n");
}

function srtTime(seconds) {
  var ms = Math.floor((seconds % 1) * 1000);
  var s = Math.floor(seconds) % 60;
  var m = Math.floor(seconds / 60) % 60;
  var h = Math.floor(seconds / 3600);
  function pad(n, l) { return String(n).padStart(l || 2, "0"); }
  return pad(h) + ":" + pad(m) + ":" + pad(s) + "," + pad(ms, 3);
}

// ---------- وضعیت موتور محلی ----------

function checkEngine() {
  var fs = require("fs");
  try {
    log("بررسی موتور: " + engine.WHISPER_CLI);
    if (!fs.existsSync(engine.WHISPER_CLI)) {
      setBadge("موتور: نصب نیست ❌", false);
      log("باینری whisper-cli پیدا نشد — update.bat را اجرا کن");
      return false;
    }
    log("باینری whisper-cli پیدا شد ✅");
    log("پوشه مدل‌ها: " + engine.paths.models());
    var model = engine.findInstalledModel();
    if (!model) {
      setBadge("موتور: مدل نصب نیست ⬇️", false);
      log("موتور آماده است ولی مدل دانلود نشده — هنگام ترنسکریپت خودکار دانلود می‌شود");
      return true;
    }
    // مدل نصب‌شده را در منو خودکار انتخاب کن — هرگز دانلود جدید تحمیل نکن!
    var dd = document.getElementById("model-choice");
    if (dd) { dd.value = model; }
    setBadge("موتور: آماده ✅", true);
    log("موتور محلی آماده است (مدل: " + model + ") — کاملاً آفلاین");
    log("مدل‌های نصب‌شده قبلیت استفاده می‌شوند — دانلود جدید فقط اگر خودت مدل دیگری انتخاب کنی ✅");
    return true;
  } catch (e) {
    setBadge("موتور: خطا ❌", false);
    log("خطا در بررسی موتور: " + e.message);
    return false;
  }
}

// ---------- اطلاعات سکانس ----------

function refreshSequenceInfo() {
  return evalJSX("$.getActiveSequenceName()").then(function (name) {
    document.getElementById("sequence-name").textContent = name || "—";
    log("اتصال به پریمیر برقرار ✅ — سکانس فعال: " + name);
  }).catch(function (e) {
    document.getElementById("sequence-name").textContent = "خطا در اتصال";
    log("خطا در اتصال به پریمیر: " + e.message);
  });
}

function bindButtons() {
  document.getElementById("btn-refresh").addEventListener("click", function () {
    refreshSequenceInfo();
    checkEngine();
  });

  document.getElementById("btn-transcribe").addEventListener("click", runTranscribe);
}

// ---------- دکمه اصلی ----------

async function runTranscribe() {
  var language = document.getElementById("language").value;
  var maxChars = parseInt(document.getElementById("max-chars").value, 10) || 42;
  var shaped = document.getElementById("shaped-srt").checked;

  var btn = document.getElementById("btn-transcribe");
  btn.disabled = true;

  try {
    // --- گام ۱: منبع صدا — کل سکانس یا کلیپ انتخاب‌شده ---
    setProgress(5, "در حال آماده‌سازی صدا...");
    var audioPath = null;
    var offset = 0;
    var clipInfo = null;
    var sourceMode = document.getElementById("audio-source").value;

    if (sourceMode === "clip") {
      // حالت کلیپ: فقط کلیپی که کاربر در تایم‌لاین انتخاب کرده
      var selRes = await evalJSX("$.getSelectedClipInfo()");
      if (selRes.indexOf("OK|") === 0) {
        var parts = selRes.split("|");
        clipInfo = {
          path: parts[1],
          start: parseFloat(parts[2]) || 0,
          inP: parseFloat(parts[3]) || 0,
          outP: parseFloat(parts[4]) || 0,
          name: parts[5] || ""
        };
        audioPath = clipInfo.path;
        // زمان تایم‌لاین = زمان فایل + (شروع کلیپ - inPoint)
        offset = clipInfo.start - clipInfo.inP;
        log("حالت: کلیپ انتخاب‌شده ✅ — «" + clipInfo.name + "»");
        log("فایل: " + clipInfo.path + " (محدوده کلیپ: " + clipInfo.inP.toFixed(2) + " تا " + clipInfo.outP.toFixed(2) + " ثانیه)");
      } else if (selRes.indexOf("NULL|NO_SELECTION") === 0) {
        throw new Error("کلیپی انتخاب نشده — در تایم‌لاین روی کلیپ موردنظر کلیک کن تا انتخاب شود، بعد دوباره بزن.");
      } else if (selRes.indexOf("NULL|NO_API") === 0) {
        throw new Error("این نسخه پریمیر انتخاب کلیپ را پشتیبانی نمی‌کند — از حالت «کل سکانس» استفاده کن.");
      } else {
        throw new Error("دسترسی به کلیپ انتخاب‌شده ناموفق: " + selRes);
      }
    } else {
      // حالت کل سکانس: خروجی WAV از میکس
      var panelDirA = "";
      try { panelDirA = csInterface.getSystemPath("extension") || ""; } catch (e) {}
      var panelDirB = window.location ? decodeURI(window.location.pathname || "").replace(/^\//, "") : "";

      var exportResult = await evalJSX("$.exportActiveSequenceAudio(" +
        toAsciiLiteral(panelDirA) + "," + toAsciiLiteral(panelDirB) + ")");

      if (exportResult.indexOf("OK|") === 0) {
        audioPath = exportResult.slice(3);
        log("روش: خروجی WAV از میکس سکانس ✅");
        log("فایل صوتی: " + audioPath);
      } else {
        // جایگزین: فایل منبع اولین کلیپ
        log("خروجی سکانس ممکن نشد (" + exportResult + ")");
        log("روش جایگزین: فایل منبع اولین کلیپ");
        var srcInfo = await evalJSX("$.getSequenceAudioSource()");
        var lines = srcInfo.split("\n");
        if (lines[0] !== "OK") {
          throw new Error("دسترسی به صدا ناموفق: " + (lines[1] || srcInfo));
        }
        audioPath = lines[1];
        offset = parseFloat(lines[2]) - parseFloat(lines[3]);
        log("فایل منبع: " + audioPath + " (آفست: " + offset.toFixed(2) + "s)");
      }
    }

    // --- گام ۱.۵: آماده‌سازی فایل صوتی ---
    var clipTrimmed = false;
    if (clipInfo && clipInfo.outP > clipInfo.inP + 0.1) {
      // حالت کلیپ: فقط محدوده استفاده‌شده کلیپ بریده می‌شود — هم سریع‌تر، هم دقیق‌تر
      log("برش محدوده کلیپ (" + (clipInfo.outP - clipInfo.inP).toFixed(2) + " ثانیه) با ffmpeg...");
      await engine.ensureFfmpeg(function (p) { setProgress(8 + (p.fraction || 0) * 10, p.phase); });
      audioPath = await engine.convertToWav(clipInfo.path, function (p) { setProgress(18, p.phase); },
        { ss: clipInfo.inP, to: clipInfo.outP });
      offset = clipInfo.start; // زمان‌های فایل برش‌خورده از صفرِ کلیپ است
      clipTrimmed = true;
      log("برش خورد ✅ — فقط همین محدوده ترنسکرایب می‌شود");
    } else if (!/\.(wav|mp3|flac)$/i.test(audioPath)) {
      // whisper-cli فقط WAV/MP3/FLAC می‌خواند — بقیه فرمت‌ها با ffmpeg تبدیل می‌شوند
      log("فرمت ورودی (" + audioPath.split(".").pop() + ") نیاز به تبدیل دارد — استفاده از ffmpeg");
      await engine.ensureFfmpeg(function (p) {
        setProgress(8 + (p.fraction || 0) * 10, p.phase);
      });
      log("ffmpeg آماده است — در حال تبدیل صدا به WAV...");
      audioPath = await engine.convertToWav(audioPath, function (p) { setProgress(18, p.phase); });
      log("تبدیل شد ✅: " + audioPath);
    }

    // --- گام ۲: مدل انتخابی از رابط — دانلود در صورت نیاز (یک‌بار) ---
    var modelId = document.getElementById("model-choice").value || engine.DEFAULT_MODEL;
    if (!engine.modelInstalled(modelId)) {
      log("مدل «" + modelId + "» نصب نیست — دانلود یک‌باره: " + engine.modelFileName(modelId) + " (~" +
        (engine.MODELS.find(function (m) { return m.id === modelId; }) || {}).mb + "MB)");
      log("این دانلود فقط یک‌بار انجام می‌شود و برای همیشه می‌ماند...");
      await engine.downloadModel(modelId, function (p) {
        var pct = p.fraction ? Math.round(p.fraction * 100) : 0;
        setProgress(5 + p.fraction * 30, "دانلود مدل از " + p.source + " — " + pct + "%");
      });
      log("مدل دانلود شد ✅");
      checkEngine();
    } else {
      log("مدل انتخابی آماده است: " + modelId + " ✅");
    }

    // --- گام ۳: ترنسکریپشن ---
    // طول صدا را تخمین بزن (WAV 16kHz mono 16bit = 32000 بایت بر ثانیه)
    try {
      var fs2 = require("fs");
      var st = fs2.statSync(audioPath);
      if (/\.wav$/i.test(audioPath) && st.size > 44) {
        var durMin = (st.size - 44) / 32000 / 60;
        log("طول صدا: " + durMin.toFixed(1) + " دقیقه");
        if (durMin > 8) {
          log("⚠ ویدیو بلند است — ترنسکریپشن ممکن است چند دقیقه طول بکشد. شمارنده زمان را نگاه کن؛ اگر جلو می‌رود یعنی سالم است.");
        }
      }
    } catch (e) {}

    setProgress(40, "در حال تبدیل گفتار به متن...");
    var result = await engine.transcribe(audioPath, {
      model: modelId,
      language: language,
      onProgress: function (p) {
        var pctTxt = p.fraction > 0 ? " " + Math.round(p.fraction * 100) + "%" : "";
        setProgress(40 + p.fraction * 40, p.phase + pctTxt);
      }
    });
    var words = result.words;
    if (!words || words.length === 0) {
      throw new Error("متنی تشخیص داده نشد");
    }
    // در حالت کلیپِ بدون برش: فقط کلمات داخل محدوده کلیپ (inPoint تا outPoint فایل)
    if (clipInfo && !clipTrimmed && clipInfo.outP > clipInfo.inP) {
      var beforeCount = words.length;
      words = words.filter(function (w) {
        return w.start >= clipInfo.inP - 0.05 && w.start < clipInfo.outP + 0.05;
      });
      log("کلمات داخل محدوده کلیپ: " + words.length + " از " + beforeCount);
      if (words.length === 0) { throw new Error("در محدوده کلیپ انتخاب‌شده گفتاری پیدا نشد"); }
    }
    words = words.map(function (w) { return { text: w.text, start: w.start + offset, end: w.end + offset }; });
    log("تعداد کلمات: " + words.length + " (زبان تشخیص‌داده: " + result.language + ")");

    // --- گام ۴: ساخت SRT + شکل‌دهی فارسی ---
    setProgress(85, "در حال ساخت زیرنویس...");
    var srt = buildSRT(words, maxChars);
    // شکل‌دهی: هر وقت متن فارسی/عربی دارد — فارغ از انتخاب زبان! (باگ قبلی: فقط fa)
    var hasArabic = /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/.test(srt);
    log("بررسی شکل‌دهی ← متن فارسی: " + (hasArabic ? "دارد" : "ندارد") + " | گزینه شکل‌دهی: " + (shaped ? "روشن" : "خاموش"));
    if (shaped && hasArabic) {
      var sampleBefore = (srt.split("\n\n")[0] || "").split("\n")[2] || "";
      srt = PersianText.shapeSRTForPremiere(srt);
      var sampleAfter = (srt.split("\n\n")[0] || "").split("\n")[2] || "";
      log("شکل‌دهی حروف فارسی اعمال شد ✅");
      log("نمونه قبل: " + sampleBefore);
      log("نمونه بعد:  " + sampleAfter);
    } else if (!shaped && hasArabic) {
      log("⚠ شکل‌دهی خاموش است — برای اتصال حروف فارسی، تیک «خروجی سازگار با پریمیر» را بزن");
    }

    // --- گام ۵: کپشن ترک روی تایم‌لاین ---
    setProgress(92, "در حال گذاشتن زیرنویس روی تایم‌لاین...");
    var resultMsg = await evalJSX("$.importSRT(" + toAsciiLiteral(srt) + ")");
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
}
