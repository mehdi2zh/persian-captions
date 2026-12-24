/**
 * whisper-engine.js — موتور ترنسکریپشن محلی (الگو: Raunen / SubtitlePilot)
 *
 * معماری: باینری whisper.cpp داخل پوشه panel/tools + مدل‌های ggml
 * در %LOCALAPPDATA%\PersianCaptions\models — بدون Python، بدون سرور، بدون وابستگی!
 *
 * مدل‌ها از چند منبع با فال‌بک دانلود می‌شوند (مثل Raunen):
 *   1. GitHub Releases ریپوی پروژه (در دسترس‌ترین برای ایران)
 *   2. hf-mirror.com (آینه HuggingFace)
 *   3. HuggingFace مستقیم
 *   4. ModelScope (آینه چینی — برای شبکه‌های فیلترشده)
 */
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const https = require('https');
const http = require('http');
const { spawn } = require('child_process');

// ---------- مسیرها ----------
// باینری whisper داخل پنل است (همراه پلاگین می‌آید — نیاز به دانلود نیست)
const TOOLS_DIR = path.join(__dirname, '..', 'tools');
const WHISPER_CLI = path.join(TOOLS_DIR, 'whisper-cli.exe');

// مدل‌ها و فایل‌های موقت — بیرون از پوشه پلاگین، تا با به‌روزرسانی پاک نشوند
function rootDir() {
  const base = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  return path.join(base, 'PersianCaptions');
}
const paths = {
  root: rootDir,
  models: () => path.join(rootDir(), 'models'),
  work: () => path.join(rootDir(), 'work'),
  tools: () => path.join(rootDir(), 'tools')
};

function ensureDirs() {
  fs.mkdirSync(paths.models(), { recursive: true });
  fs.mkdirSync(paths.work(), { recursive: true });
  fs.mkdirSync(paths.tools(), { recursive: true });
}

// ---------- فهرست مدل‌ها ----------
const MODELS = [
  { id: 'tiny',                 mb: 75,  label: 'Tiny (سبک‌ترین)' },
  { id: 'base',                 mb: 142, label: 'Base (پیش‌نویس)' },
  { id: 'small-q8_0',           mb: 250, label: 'Small q8_0 (پیش‌فرض — تعادل عالی)' },
  { id: 'small',                mb: 466, label: 'Small (کامل)' },
  { id: 'large-v3-turbo-q5_0',  mb: 574, label: 'Large v3 Turbo q5_0 (بهترین فارسی)' }
];
const DEFAULT_MODEL = 'base';

function modelFileName(id) { return 'ggml-' + id + '.bin'; }
function modelPath(id) { return path.join(paths.models(), modelFileName(id)); }

function modelInstalled(id) {
  try { return fs.statSync(modelPath(id)).size > 10 * 1024 * 1024; }
  catch (e) { return false; }
}

function findInstalledModel(preferred) {
  if (preferred && modelInstalled(preferred)) return preferred;
  // اولویت انتخاب مدل نصب‌شده: باکیفیت‌ترینِ موجود — هرگز دانلود جدید تحمیل نکن
  const priority = ['small-q8_0', 'small', 'base', 'tiny', 'large-v3-turbo-q5_0'];
  for (const id of priority) { if (modelInstalled(id)) return id; }
  for (const m of MODELS) { if (modelInstalled(m.id)) return m.id; }
  return null;
}

// ---------- دانلود مدل (چندمنبعه با فال‌بک) ----------
function sourcesFor(fileName) {
  return [
    { label: 'GitHub', url: 'https://github.com/mehdi2zh/persian-captions/releases/download/models/' + fileName },
    { label: 'hf-mirror', url: 'https://hf-mirror.com/ggerganov/whisper.cpp/resolve/main/' + fileName },
    { label: 'HuggingFace', url: 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/' + fileName },
    { label: 'ModelScope', url: 'https://www.modelscope.cn/models/iceCream2025/whisper.cpp/resolve/master/' + fileName }
  ];
}

/** GET ساده با دنبال‌کردن ریدایرکت (حداکثر ۵ پرش) */
function httpGet(url, redirectsLeft) {
  return new Promise((resolve, reject) => {
    const mod = url.startsWith('https') ? https : http;
    const req = mod.get(url, { timeout: 30000 }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && redirectsLeft > 0) {
        res.resume();
        resolve(httpGet(res.headers.location, redirectsLeft - 1));
        return;
      }
      if (res.statusCode !== 200 && res.statusCode !== 206) {
        res.resume();
        reject(new Error('HTTP ' + res.statusCode));
        return;
      }
      resolve(res);
    });
    req.on('error', reject);
    req.on('timeout', () => { req.destroy(new Error('timeout')); });
  });
}

/**
 * دانلود مدل با فال‌بک بین منابع + نمایش پیشرفت.
 * onProgress({source, received, total, fraction})
 */
async function downloadModel(id, onProgress) {
  const model = MODELS.find((m) => m.id === id);
  if (!model) throw new Error('مدل ناشناخته: ' + id);
  ensureDirs();

  const fileName = modelFileName(id);
  const dest = modelPath(id);
  const part = dest + '.part';
  const failures = [];

  for (const source of sourcesFor(fileName)) {
    try {
      if (onProgress) onProgress({ source: source.label, phase: 'دانلود از ' + source.label, fraction: 0, received: 0, total: 0 });
      const res = await httpGet(source.url, 5);
      const total = parseInt(res.headers['content-length'] || '0', 10);
      let received = 0;

      await new Promise((resolve, reject) => {
        const out = fs.createWriteStream(part);
        res.on('data', (chunk) => {
          received += chunk.length;
          if (onProgress && total > 0) {
            onProgress({
              source: source.label, phase: 'دانلود از ' + source.label,
              received: received, total: total,
              fraction: Math.min(1, received / total)
            });
          }
        });
        res.on('error', reject);
        out.on('error', reject);
        out.on('finish', resolve);
        res.pipe(out);
      });

      // بررسی سلامت: فایل ggml باید با جادوی 'ggml' شروع شود (نه اشاره‌گر LFS!)
      const fd = fs.openSync(part, 'r');
      const head = Buffer.alloc(4);
      fs.readSync(fd, head, 0, 4, 0);
      fs.closeSync(fd);
      if (head.readUInt32LE(0) !== 0x67676d6c) {
        throw new Error('فایل ggml معتبر نیست (اشاره‌گر LFS؟)');
      }

      fs.renameSync(part, dest);
      return { path: dest, source: source.label };
    } catch (err) {
      failures.push(source.label + ': ' + err.message);
      try { fs.unlinkSync(part); } catch (e) {}
    }
  }
  throw new Error('دانلود مدل از هیچ منبعی موفق نبود:\n' + failures.join('\n') +
    '\nمی‌توانی فایل ggml-' + id + '.bin را دستی دانلود کنی و در این پوشه بگذاری:\n' + paths.models());
}

// ---------- ترنسکریپشن ----------
/**
 * اجرای whisper-cli روی فایل WAV (16kHz mono).
 * خروجی: آرایه کلمات {text, start, end} بر حسب ثانیه
 */
function transcribe(wavPath, opts) {
  opts = opts || {};
  const modelId = opts.model || findInstalledModel(DEFAULT_MODEL) || DEFAULT_MODEL;
  const language = opts.language === 'auto' ? 'auto' : (opts.language || 'fa');
  const onProgress = opts.onProgress || function () {};

  return new Promise((resolve, reject) => {
    if (!fs.existsSync(WHISPER_CLI)) {
      reject(new Error('whisper-cli.exe پیدا نشد: ' + WHISPER_CLI + ' — update.bat را اجرا کن'));
      return;
    }
    const mp = modelPath(modelId);
    if (!fs.existsSync(mp)) {
      reject(new Error('مدل نصب نیست: ' + modelFileName(modelId) + ' — اول مدل را دانلود کن'));
      return;
    }

    ensureDirs();
    // کپی WAV در مسیر امن (ASCII) — از مشکل مسیرهای فارسی در خط فرمان ویندوز جلوگیری می‌کند
    const workWav = path.join(paths.work(), 'audio.wav');
    const outPrefix = path.join(paths.work(), 'result');
    try { fs.copyFileSync(wavPath, workWav); }
    catch (e) { reject(new Error('کپی فایل صوتی ناموفق: ' + e.message)); return; }
    try { fs.unlinkSync(outPrefix + '.json'); } catch (e) {}

    // ---------- آرگومان‌ها (تست‌شده با ساخت واقعی whisper.cpp) ----------
    // نکته مهم: -ml در whisper.cpp جدید یعنی «حداکثر کاراکتر» — باگ حلقه بی‌نهایت می‌ساخت!
    // زمان‌بندی کلمه‌ای از tokens داخل JSON کامل (-ojf) استخراج می‌شود — بدون آن ترفند.
    const args = [
      '-m', mp,
      '-f', workWav,
      '-l', language,
      '-ojf', '-of', outPrefix,  // JSON کامل: tokens با زمان‌بندی دقیق
      '-pp',                     // نمایش پیشرفت واقعی
      '-t', String(Math.min(12, (os.cpus() || []).length || 4))
    ];
    // VAD (تشخیص گفتار): سکوت‌ها را حذف می‌کند → هم سریع‌تر، هم بدون توهم روی سکوت
    const vadModel = path.join(TOOLS_DIR, 'ggml-silero-v5.1.2.bin');
    if (fs.existsSync(vadModel)) {
      args.push('--vad', '-vm', vadModel);
    }
    // حالت سریع برای مدل‌های سبک: جستجوی حریصانه به‌جای beam search (۲ برابر سریع‌تر)
    if (/^ggml-(tiny|base)/.test(modelFileName(modelId))) {
      args.push('-bs', '1');
    }

    onProgress({ phase: 'در حال ترنسکریپشن...', fraction: 0, elapsed: 0 });
    const startTime = Date.now();
    const child = spawn(WHISPER_CLI, args, { windowsHide: true });

    let stderrTail = '';
    let lastFraction = 0;

    // ---------- نگهبان (watchdog): اگر گیر کرد، Prozess را بکش ----------
    // سقف مجاز: ۸ برابر طول صدا + ۶۰ ثانیه (حداقل ۹۰ ثانیه)
    let durSec = 5;
    try { durSec = Math.max(1, (fs.statSync(workWav).size - 44) / 32000); } catch (e) {}
    const limitMs = Math.max(90000, durSec * 8 * 1000 + 60000);
    const watchdog = setTimeout(() => {
      try { child.kill(); } catch (e) {}
      clearInterval(ticker);
      reject(new Error('ترنسکریپشن بیش از حد طول کشید (' + Math.round(limitMs / 60000) +
        ' دقیقه برای ' + Math.round(durSec) + ' ثانیه صدا) و متوقف شد.\n' +
        'آخرین خروجی موتور:\n' + stderrTail.slice(-300)));
    }, limitMs);

    // شمارنده زمان سپری‌شده — حتی اگر خط پیشرفت نیاید، کاربر زنده بودن را می‌بیند
    const ticker = setInterval(() => {
      const secs = Math.floor((Date.now() - startTime) / 1000);
      const mm = String(Math.floor(secs / 60)).padStart(2, '0');
      const ss = String(secs % 60).padStart(2, '0');
      onProgress({ phase: 'در حال ترنسکریپشن... (' + mm + ':' + ss + ')', fraction: lastFraction, elapsed: secs });
    }, 2000);

    function handleChunk(s) {
      lastActivity = Date.now();
      const m = s.match(/progress\s*=\s*(\d+)\s*%/g);
      if (m && m.length) {
        const last = m[m.length - 1].match(/(\d+)/);
        if (last) { lastFraction = parseInt(last[1], 10) / 100; }
      }
    }

    child.stdout.on('data', (d) => { const s = d.toString(); stderrTail = (stderrTail + s).slice(-2000); handleChunk(s); });
    child.stderr.on('data', (d) => { const s = d.toString(); stderrTail = (stderrTail + s).slice(-2000); handleChunk(s); });

    child.on('error', (err) => { clearInterval(ticker); clearTimeout(watchdog); reject(new Error('اجرای whisper-cli ناموفق: ' + err.message)); });
    child.on('close', (code) => {
      clearInterval(ticker);
      clearTimeout(watchdog);
      if (code !== 0) {
        reject(new Error('whisper-cli با کد ' + code + ' بسته شد:\n' + stderrTail.slice(-500)));
        return;
      }
      try {
        const data = JSON.parse(fs.readFileSync(outPrefix + '.json', 'utf8'));
        const words = [];
        // استخراج کلمات از tokens (زمان‌بندی دقیق کلمه‌ای — تست‌شده روی whisper.cpp واقعی)
        // قانون: توکنی که با فاصله شروع می‌شود = کلمه جدید؛ بدون فاصله = ادامه کلمه قبلی
        for (const seg of (data.transcription || [])) {
          const tokens = seg.tokens || [];
          if (tokens.length > 0) {
            for (const tk of tokens) {
              const t = tk.text || '';
              if (!t || /^\[_/.test(t)) continue; // توکن‌های ویژه مثل [_BEG_] را رد کن
              const from = (tk.offsets && typeof tk.offsets.from === 'number') ? tk.offsets.from / 1000 : 0;
              const to = (tk.offsets && typeof tk.offsets.to === 'number') ? tk.offsets.to / 1000 : from;
              if (/^\s/.test(t) || words.length === 0) {
                const trimmed = t.trim();
                if (trimmed) words.push({ text: trimmed, start: from, end: to });
              } else {
                const w = words[words.length - 1];
                w.text += t;       // ادامه همان کلمه (زیرواژه یا نقطه‌گذاری)
                w.end = to;
              }
            }
          } else {
            // قدیمی: خود بخش را یک کلمه حساب کن
            const text = (seg.text || '').trim();
            if (!text) continue;
            const from = (seg.offsets && typeof seg.offsets.from === 'number') ? seg.offsets.from / 1000 : 0;
            const to = (seg.offsets && typeof seg.offsets.to === 'number') ? seg.offsets.to / 1000 : 0;
            words.push({ text: text, start: from, end: to });
          }
        }
        resolve({
          words: words,
          language: (data.result && data.result.language) || language
        });
      } catch (e) {
        reject(new Error('خواندن خروجی JSON ناموفق: ' + e.message + '\n' + stderrTail.slice(-300)));
      }
    });
  });
}

// ---------- ffmpeg (تبدیل MP4/MOV/... به WAV) ----------
// مثل مدل: یک‌بار دانلود می‌شود و در LOCALAPPDATA می‌ماند (با آپدیت پاک نمی‌شود)

function ffmpegPath() { return path.join(paths.tools(), 'ffmpeg.exe'); }

function ffmpegInstalled() {
  try { return fs.statSync(ffmpegPath()).size > 10 * 1024 * 1024; }
  catch (e) { return false; }
}

/** دانلود یک‌باره ffmpeg از GitHub Release ریپوی پروژه */
async function ensureFfmpeg(onProgress) {
  if (ffmpegInstalled()) return ffmpegPath();
  ensureDirs();
  const dest = ffmpegPath();
  const part = dest + '.part';
  const failures = [];

  const sources = [
    { label: 'GitHub', url: 'https://github.com/mehdi2zh/persian-captions/releases/download/models/ffmpeg.exe' }
  ];

  for (const source of sources) {
    try {
      if (onProgress) onProgress({ phase: 'دانلود ffmpeg (یک‌بار) از ' + source.label, fraction: 0 });
      const res = await httpGet(source.url, 5);
      const total = parseInt(res.headers['content-length'] || '0', 10);
      let received = 0;
      await new Promise((resolve, reject) => {
        const out = fs.createWriteStream(part);
        res.on('data', (chunk) => {
          received += chunk.length;
          if (onProgress && total > 0) {
            onProgress({ phase: 'دانلود ffmpeg (یک‌بار) از ' + source.label, fraction: Math.min(1, received / total) });
          }
        });
        res.on('error', reject);
        out.on('error', reject);
        out.on('finish', resolve);
        res.pipe(out);
      });
      // بررسی جادوی MZ (فایل اجرایی ویندوز)
      const fd = fs.openSync(part, 'r');
      const head = Buffer.alloc(2);
      fs.readSync(fd, head, 0, 2, 0);
      fs.closeSync(fd);
      if (head[0] !== 0x4d || head[1] !== 0x5a) throw new Error('فایل اجرایی معتبر نیست');
      fs.renameSync(part, dest);
      return dest;
    } catch (err) {
      failures.push(source.label + ': ' + err.message);
      try { fs.unlinkSync(part); } catch (e) {}
    }
  }
  throw new Error('دانلود ffmpeg ناموفق بود:\n' + failures.join('\n'));
}

/**
 * تبدیل هر فایل صوتی/ویدیویی (MP4, MOV, MKV, ...) به WAV 16kHz mono
 * اختیاری: trim = {ss: ثانیه شروع, to: ثانیه پایان} → فقط همان محدوده بریده می‌شود
 * خروجی: مسیر WAV تبدیل‌شده در پوشه work
 */
function convertToWav(inputPath, onProgress, trim) {
  return new Promise((resolve, reject) => {
    const ff = ffmpegPath();
    if (!fs.existsSync(ff)) { reject(new Error('ffmpeg پیدا نشد')); return; }
    ensureDirs();
    const outWav = path.join(paths.work(), 'converted.wav');
    try { fs.unlinkSync(outWav); } catch (e) {}

    if (onProgress) onProgress({ phase: trim ? 'برش و تبدیل صدای کلیپ با ffmpeg...' : 'تبدیل صدا به WAV با ffmpeg...', fraction: 0 });
    let args;
    if (trim && typeof trim.ss === 'number' && typeof trim.to === 'number' && trim.to > trim.ss) {
      args = ['-y', '-ss', String(trim.ss), '-to', String(trim.to), '-i', inputPath, '-vn', '-ar', '16000', '-ac', '1', '-c:a', 'pcm_s16le', outWav];
    } else {
      args = ['-y', '-i', inputPath, '-vn', '-ar', '16000', '-ac', '1', '-c:a', 'pcm_s16le', outWav];
    }
    const child = spawn(ff, args, { windowsHide: true });
    let tail = '';
    child.stderr.on('data', (d) => { tail = (tail + d.toString()).slice(-1500); });
    child.on('error', (err) => reject(new Error('اجرای ffmpeg ناموفق: ' + err.message)));
    child.on('close', (code) => {
      if (code !== 0 || !fs.existsSync(outWav)) {
        reject(new Error('تبدیل صدا ناموفق (کد ' + code + '):\n' + tail.slice(-400)));
        return;
      }
      resolve(outWav);
    });
  });
}

module.exports = {
  MODELS, DEFAULT_MODEL, WHISPER_CLI,
  paths, modelPath, modelFileName, modelInstalled, findInstalledModel,
  downloadModel, transcribe,
  ffmpegPath, ffmpegInstalled, ensureFfmpeg, convertToWav
};
