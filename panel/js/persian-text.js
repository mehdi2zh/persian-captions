/**
 * persian-text.js — شکل‌دهی متن فارسی/عربی برای نمایش درست در پریمیر پرو
 *
 * کارها (مثل python pipeline قبلی ولی خالص JavaScript — بدون هیچ وابستگی):
 *   1. normalize   — نرمال‌سازی حروف (ي→ی ، ك→ک) خروجی Whisper
 *   2. reshape     — شکل‌دهی حروف (وصل شدن: اولی/میانی/آخری/جدا)
 *   3. toVisual    — ترتیب بصری (برای رندرر ساده پریمیر که bidi ندارد)
 *   4. shapeForPremiere = toVisual(reshape(normalize(t)))
 *
 * این پیاده‌سازی با تست خودکار در برابر کتابخانه‌های مرجع
 * (arabic-reshaper + python-bidi) تطبیق داده شده است.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) { module.exports = factory(); }
  else { root.PersianText = factory(); }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---------- جدول شکل حروف ----------
  // هر حرف: [جدا, آخری, اولی, میانی] یا null اگر آن شکل وجود ندارد
  // type: 'dual' = از دو طرف وصل می‌شود | 'right' = فقط به حرف قبلی | 'none'
  var FORMS = {
    '\u0621': { f: ['\uFE80', null, null, null], type: 'none' },   // ء
    '\u0622': { f: ['\uFE81', '\uFE82', null, null], type: 'right' }, // آ
    '\u0623': { f: ['\uFE83', '\uFE84', null, null], type: 'right' }, // أ
    '\u0624': { f: ['\uFE85', '\uFE86', null, null], type: 'right' }, // ؤ
    '\u0625': { f: ['\uFE87', '\uFE88', null, null], type: 'right' }, // إ
    '\u0626': { f: ['\uFE89', '\uFE8A', '\uFE8B', '\uFE8C'], type: 'dual' }, // ئ
    '\u0627': { f: ['\uFE8D', '\uFE8E', null, null], type: 'right' }, // ا
    '\u0628': { f: ['\uFE8F', '\uFE90', '\uFE91', '\uFE92'], type: 'dual' }, // ب
    '\u0629': { f: ['\uFE93', '\uFE94', null, null], type: 'right' }, // ة
    '\u062A': { f: ['\uFE95', '\uFE96', '\uFE97', '\uFE98'], type: 'dual' }, // ت
    '\u062B': { f: ['\uFE99', '\uFE9A', '\uFE9B', '\uFE9C'], type: 'dual' }, // ث
    '\u062C': { f: ['\uFE9D', '\uFE9E', '\uFE9F', '\uFEA0'], type: 'dual' }, // ج
    '\u062D': { f: ['\uFEA1', '\uFEA2', '\uFEA3', '\uFEA4'], type: 'dual' }, // ح
    '\u062E': { f: ['\uFEA5', '\uFEA6', '\uFEA7', '\uFEA8'], type: 'dual' }, // خ
    '\u062F': { f: ['\uFEA9', '\uFEAA', null, null], type: 'right' }, // د
    '\u0630': { f: ['\uFEAB', '\uFEAC', null, null], type: 'right' }, // ذ
    '\u0631': { f: ['\uFEAD', '\uFEAE', null, null], type: 'right' }, // ر
    '\u0632': { f: ['\uFEAF', '\uFEB0', null, null], type: 'right' }, // ز
    '\u0633': { f: ['\uFEB1', '\uFEB2', '\uFEB3', '\uFEB4'], type: 'dual' }, // س
    '\u0634': { f: ['\uFEB5', '\uFEB6', '\uFEB7', '\uFEB8'], type: 'dual' }, // ش
    '\u0635': { f: ['\uFEB9', '\uFEBA', '\uFEBB', '\uFEBC'], type: 'dual' }, // ص
    '\u0636': { f: ['\uFEBD', '\uFEBE', '\uFEBF', '\uFEC0'], type: 'dual' }, // ض
    '\u0637': { f: ['\uFEC1', '\uFEC2', '\uFEC3', '\uFEC4'], type: 'dual' }, // ط
    '\u0638': { f: ['\uFEC5', '\uFEC6', '\uFEC7', '\uFEC8'], type: 'dual' }, // ظ
    '\u0639': { f: ['\uFEC9', '\uFECA', '\uFECB', '\uFECC'], type: 'dual' }, // ع
    '\u063A': { f: ['\uFECD', '\uFECE', '\uFECF', '\uFED0'], type: 'dual' }, // غ
    '\u0640': { f: ['\u0640', '\u0640', '\u0640', '\u0640'], type: 'dual' }, // ـ تاتویل
    '\u0641': { f: ['\uFED1', '\uFED2', '\uFED3', '\uFED4'], type: 'dual' }, // ف
    '\u0642': { f: ['\uFED5', '\uFED6', '\uFED7', '\uFED8'], type: 'dual' }, // ق
    '\u0643': { f: ['\uFED9', '\uFEDA', '\uFEDB', '\uFEDC'], type: 'dual' }, // ك
    '\u0644': { f: ['\uFEDD', '\uFEDE', '\uFEDF', '\uFEE0'], type: 'dual' }, // ل
    '\u0645': { f: ['\uFEE1', '\uFEE2', '\uFEE3', '\uFEE4'], type: 'dual' }, // م
    '\u0646': { f: ['\uFEE5', '\uFEE6', '\uFEE7', '\uFEE8'], type: 'dual' }, // ن
    '\u0647': { f: ['\uFEE9', '\uFEEA', '\uFEEB', '\uFEEC'], type: 'dual' }, // ه
    '\u0648': { f: ['\uFEED', '\uFEEE', null, null], type: 'right' }, // و
    '\u0649': { f: ['\uFEEF', '\uFEF0', null, null], type: 'right' }, // ى
    '\u064A': { f: ['\uFEF1', '\uFEF2', '\uFEF3', '\uFEF4'], type: 'dual' }, // ي
    '\u067E': { f: ['\uFB56', '\uFB57', '\uFB58', '\uFB59'], type: 'dual' }, // پ
    '\u0686': { f: ['\uFB7A', '\uFB7B', '\uFB7C', '\uFB7D'], type: 'dual' }, // چ
    '\u0698': { f: ['\uFB8A', '\uFB8B', null, null], type: 'right' }, // ژ
    '\u06A9': { f: ['\uFB8E', '\uFB8F', '\uFB90', '\uFB91'], type: 'dual' }, // ک
    '\u06AF': { f: ['\uFB92', '\uFB93', '\uFB94', '\uFB95'], type: 'dual' }, // گ
    '\u06C0': { f: ['\uFBA4', '\uFBA5', null, null], type: 'right' }, // ۀ
    '\u06CC': { f: ['\uFBFC', '\uFBFD', '\uFBFE', '\uFBFF'], type: 'dual' }  // ی
  };

  var ZWNJ = '\u200C'; // نیم‌فاصله
  var ZWJ = '\u200D';

  // ---------- ۱: نرمال‌سازی ----------
  function normalize(text) {
    return String(text)
      .replace(/\u064A/g, '\u06CC')  // ي عربی → ی فارسی
      .replace(/\u0643/g, '\u06A9'); // ك عربی → ک فارسی
  }

  // حروف متحرک (اِعراب) — در وصل شدن شفاف‌اند
  function isTransparent(ch) {
    var c = ch.charCodeAt(0);
    return (c >= 0x064B && c <= 0x065F) || c === 0x0670 || (c >= 0x06D6 && c <= 0x06DC) || ch === ZWJ;
  }

  function joinType(ch) {
    var e = FORMS[ch];
    return e ? e.type : 'none';
  }

  // ---------- ۲: شکل‌دهی (وصل حروف + لیگاتور لا) ----------
  var LAM = '\u0644';
  // لیگاتورهای لا: [جدا, آخری] برای لا، لآ، لأ، لإ
  var LAM_ALEF = {
    '\u0627': ['\uFEFB', '\uFEFC'], // لا
    '\u0622': ['\uFEF5', '\uFEF6'], // لآ
    '\u0623': ['\uFEF7', '\uFEF8'], // لأ
    '\u0625': ['\uFEF9', '\uFEFA']  // لإ
  };

  function reshape(text) {
    var chars = Array.from(text);
    var out = [];

    for (var i = 0; i < chars.length; i++) {
      var ch = normalize(chars[i]);
      var entry = FORMS[ch];

      if (!entry) { out.push(ch); continue; }

      // پیدا کردن نزدیک‌ترین حروف قبل/بعد (شفاف‌ها رد می‌شوند)
      var prevCh = null, prevIdx = -1;
      for (var p = i - 1; p >= 0; p--) {
        if (isTransparent(chars[p])) continue;
        prevCh = normalize(chars[p]); prevIdx = p; break;
      }
      var nextCh = null, nextIdx = -1;
      for (var n = i + 1; n < chars.length; n++) {
        if (isTransparent(chars[n])) continue;
        nextCh = normalize(chars[n]); nextIdx = n; break;
      }

      // موانع بین حروف: فاصله/نیم‌فاصله/حروف غیرعربی وصل را می‌شکنند
      function blockedBetween(a, b) {
        // کاراکترهای بین a و b (انحصاری) را ببین
        var lo = Math.min(a, b) + 1, hi = Math.max(a, b);
        for (var k = lo; k < hi; k++) {
          var c = chars[k];
          if (c === ZWNJ) return true;           // نیم‌فاصله صریحاً وصل را می‌شکند
          if (isTransparent(c) && c !== ZWJ) continue; // اِعراب شفاف
          if (c === ZWJ) continue;               // ZWJ وصل را می‌شکند نه
          return true;                           // هر چیز دیگری (فاصله، لاتین، عدد...) مانع است
        }
        return false;
      }

      var prevOK = false, nextOK = false;
      if (prevCh !== null && joinType(ch) !== 'none' && FORMS[prevCh] && joinType(prevCh) === 'dual') {
        prevOK = joinType(ch) !== 'none' && !blockedBetween(prevIdx, i) &&
                 (entry.f[1] !== null); // این حرف باید شکل آخری داشته باشد
      }
      if (nextCh !== null && entry.type === 'dual' && FORMS[nextCh] && joinType(nextCh) !== 'none') {
        nextOK = !blockedBetween(i, nextIdx) && (entry.f[2] !== null);
      }

      var form;
      if (prevOK && nextOK) form = entry.f[3];      // میانی
      else if (nextOK) form = entry.f[2];           // اولی
      else if (prevOK) form = entry.f[1];           // آخری
      else form = entry.f[0];                       // جدا

      // لیگاتور لا: ل وصل‌شده به ا/آ/أ/إ → یک کاراکتر واحد
      if (ch === LAM && nextOK && nextCh !== null && LAM_ALEF[normalize(nextCh)]) {
        var lig = LAM_ALEF[normalize(nextCh)];
        out.push(prevOK ? lig[1] : lig[0]);         // آخری یا جدا
        i++;                                        // اِیف هم مصرف شد
        continue;
      }

      out.push(form || entry.f[0]);
    }
    // نیم‌فاصله بعد از شکل‌دهی حذف می‌شود (کارش تمام است — مثل مرجع python)
    return out.join('').split(ZWNJ).join('');
  }

  // ---------- ۳: ترتیب بصری (bidi سبک — سازگار با python-bidi برای متن زیرنویس) ----------
  function toVisual(text) {
    var chars = Array.from(text);

    // طبقه‌بندی هر کاراکتر: R=راست‌به‌چپ، L=چپ‌به‌راست، EN=عدد اروپایی، AN=عدد عربی/فارسی، N=خنثی، T=شفاف
    function cls(ch) {
      var c = ch.charCodeAt(0);
      if (ch === ZWNJ || ch === ZWJ) return 'T';
      if (c >= 0x064B && c <= 0x065F) return 'T';   // اِعراب
      if ((c >= 0x0660 && c <= 0x0669) || (c >= 0x06F0 && c <= 0x06F9)) return 'AN';
      if (c >= 0x0030 && c <= 0x0039) return 'EN';
      if ((c >= 0x0590 && c <= 0x08FF) || (c >= 0xFB1D && c <= 0xFDFF) || (c >= 0xFE70 && c <= 0xFEFF)) return 'R';
      if ((c >= 0x0041 && c <= 0x005A) || (c >= 0x0061 && c <= 0x007A) || (c >= 0x00C0 && c <= 0x024F) || (c >= 0x0400 && c <= 0x04FF)) return 'L';
      return 'N'; // فاصله، نقطه‌گذاری، ...
    }

    // گام ۱: ساخت run ها (شفاف‌ها به run قبلی می‌چسبند؛ جداکننده اعداد اعشاری داخل عدد می‌ماند)
    var runs = []; // {dir, chars:[]}
    for (var i = 0; i < chars.length; i++) {
      var k = cls(chars[i]);
      if (k === 'T' && runs.length > 0) { runs[runs.length - 1].chars.push(chars[i]); continue; }
      // قاعده W4: جداکننده (.,:) بین دو عدد، بخشی از همان عدد است (3.14 برعکس نمی‌شود)
      if (k === 'N' && i > 0 && i + 1 < chars.length &&
          '.,:;'.indexOf(chars[i]) >= 0 &&
          (cls(chars[i - 1]) === 'EN' || cls(chars[i - 1]) === 'AN') &&
          (cls(chars[i + 1]) === 'EN' || cls(chars[i + 1]) === 'AN') &&
          runs.length > 0 && (runs[runs.length - 1].dir === 'EN' || runs[runs.length - 1].dir === 'AN')) {
        runs[runs.length - 1].chars.push(chars[i]);
        continue;
      }
      if (runs.length > 0 && runs[runs.length - 1].dir === k) { runs[runs.length - 1].chars.push(chars[i]); }
      else { runs.push({ dir: k === 'T' ? 'N' : k, chars: [chars[i]] }); }
    }

    // گام ۲: EN اگر قبلش L قوی باشد L محسوب می‌شود (قاعده W7 ساده‌شده)
    var lastStrong = 'R'; // جهت پاراگراف = راست‌به‌چپ
    for (var r = 0; r < runs.length; r++) {
      if (runs[r].dir === 'L' || runs[r].dir === 'R') lastStrong = runs[r].dir;
      else if (runs[r].dir === 'EN') { if (lastStrong === 'L') runs[r].dir = 'L'; }
    }

    // گام ۳: حل خنثی‌ها (N1: EN/AN در حل خنثی مثل R رفتار می‌کنند؛ وگرنه جهت پاراگراف)
    function eff(dir) { return (dir === 'EN' || dir === 'AN') ? 'R' : dir; }
    for (var r2 = 0; r2 < runs.length; r2++) {
      if (runs[r2].dir !== 'N') continue;
      var before = null, after = null;
      for (var b = r2 - 1; b >= 0; b--) { if (runs[b].dir !== 'N') { before = eff(runs[b].dir); break; } }
      for (var a = r2 + 1; a < runs.length; a++) { if (runs[a].dir !== 'N') { after = eff(runs[a].dir); break; } }
      runs[r2].dir = (before !== null && before === after) ? before : 'R';
    }

    // گام ۴: ادغام run های هم‌جهت
    var merged = [];
    for (var m = 0; m < runs.length; m++) {
      if (merged.length > 0 && merged[merged.length - 1].dir === runs[m].dir) {
        merged[merged.length - 1].chars = merged[merged.length - 1].chars.concat(runs[m].chars);
      } else { merged.push(runs[m]); }
    }

    // گام ۵: خروجی بصری — جهت پاراگراف از اولین حرف قوی (مثل base_dir خودکار python-bidi):
    //   R (پیش‌فرض فارسی): ترتیب run ها برعکس؛   L: ترتیب run ها حفظ می‌شود
    // run های R با کاراکترهای برعکس؛ L/EN/AN دست‌نخورده
    var baseDir = 'R';
    for (var s = 0; s < merged.length; s++) {
      if (merged[s].dir === 'L') { baseDir = 'L'; break; }
      if (merged[s].dir === 'R') { baseDir = 'R'; break; }
    }
    var out = [];
    for (var v = 0; v < merged.length; v++) {
      var run = merged[baseDir === 'R' ? merged.length - 1 - v : v];
      if (run.dir === 'R') { out.push(run.chars.slice().reverse().join('')); }
      else { out.push(run.chars.join('')); }
    }
    return out.join('');
  }

  // ---------- توابع اصلی ----------
  function shapeForPremiere(text) {
    return toVisual(reshape(normalize(text)));
  }

  /**
   * کل محتوای SRT را می‌گیرد؛ فقط متن کپشن‌ها (خط سوم به بعد هر بلوک) را شکل می‌دهد.
   * شماره‌ها و زمان‌ها دست‌نخورده می‌مانند.
   */
  function shapeSRTForPremiere(srtContent) {
    var blocks = String(srtContent).replace(/\r/g, '').trim().split(/\n\s*\n/);
    var outBlocks = [];
    for (var b = 0; b < blocks.length; b++) {
      var lines = blocks[b].split('\n');
      if (lines.length < 3) { outBlocks.push(blocks[b]); continue; }
      var header = lines.slice(0, 2);
      var textLines = lines.slice(2).map(function (line) { return shapeForPremiere(line); });
      outBlocks.push(header.concat(textLines).join('\n'));
    }
    return outBlocks.join('\n\n') + '\n';
  }

  return {
    normalize: normalize,
    reshape: reshape,
    toVisual: toVisual,
    shapeForPremiere: shapeForPremiere,
    shapeSRTForPremiere: shapeSRTForPremiere
  };
});
