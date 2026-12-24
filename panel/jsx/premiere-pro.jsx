/**
 * اسکریپت ExtendScript — سمت پریمیر پرو
 * الگوها از نمونه رسمی ادوبی (PProPanel).
 *
 * ⚠️ قانون طلایی ارتباط با پنل (مشکل Unicode در CEP):
 *    هر رشته‌ای که برمی‌گردانیم باید از encodeURI رد شود (فقط ASCII)،
 *    و هر رشته‌ای که می‌گیریم به‌صورت \uXXXX فرار خورده است (پنل این کار را می‌کند).
 *
 * توابع:
 *   $.getActiveSequenceName()              → نام سکانس (encodeURI شده)
 *   $.exportActiveSequenceAudio(panelDir)  → WAV میکس سکانس (encodeURI شده) یا "null"
 *   $.getSequenceAudioSource()             → فایل منبع + آفست (encodeURI شده)
 *   $.importSRT(srtContent)                → SRT + کپشن ترک روی تایم‌لاین (encodeURI شده)
 *
 * نکته: ExtendScript قدیمی است — فقط var، بدون arrow function.
 */

if (typeof $ === "undefined") { $ = {}; }

// ---------- نام سکانس فعال ----------

$.getActiveSequenceName = function () {
  if (!app.project || !app.project.activeSequence) {
    return encodeURI("سکانسی باز نیست");
  }
  return encodeURI(app.project.activeSequence.name);
};

// ---------- روش اصلی: خروجی WAV از میکس سکانس ----------

/**
 * صدای کل سکانس را با پریست همراه WAV_16kHz_Mono.epr خروجی می‌گیرد.
 * @param panelDirA مسیر نصب پنل (از getSystemPath — ممکن است file:/// باشد)
 * @param panelDirB مسیر جایگزین (از window.location)
 * خروجی: encodeURI("OK|" + مسیر) یا encodeURI("NULL|کدخطا|جزئیات")
 */
$.exportActiveSequenceAudio = function (panelDirA, panelDirB) {
  if (!app.project || !app.project.activeSequence) {
    return encodeURI("NULL|NO_SEQUENCE|");
  }
  var seq = app.project.activeSequence;

  var outputPath = Folder.temp.fsName + "/persian_captions_audio.wav";

  // نرمال‌کردن مسیرها: file:/// را بردار و decode کن
  function normalizeDir(d) {
    if (!d) return "";
    d = decodeURI(d);
    if (d.indexOf("file:///") === 0) { d = d.substring(8); }
    if (d.charAt(0) === "/" && d.charAt(2) === ":") { d = d.substring(1); } // /C:/... → C:/...
    return d;
  }

  var candidates = [];
  if (panelDirA) candidates.push(normalizeDir(panelDirA));
  if (panelDirB) candidates.push(normalizeDir(panelDirB));
  try { candidates.push(new File($.fileName).parent.parent.fsName); } catch (e) {}

  var tried = [];
  var presetFile = null;
  for (var i = 0; i < candidates.length; i++) {
    if (!candidates[i]) continue;
    var p = new File(candidates[i] + "/presets/WAV_16kHz_Mono.epr");
    tried.push(p.fsName);
    if (p.exists) { presetFile = p; break; }
  }
  if (!presetFile) {
    return encodeURI("NULL|PRESET_MISSING|" + tried.join(";"));
  }

  // ---------- خروجی با چند حالت مختلف بازه (نسخه‌های مختلف پریمیر متفاوت‌اند) ----------
  // نکته مهم: نام ثابت درست ENCODE_ENTIRE است (نه ENCODE_ENTIRE_SEQUENCE!)
  var ranges = [];
  var rangeNames = [];
  function addRange(name, val) {
    if (val === undefined || val === null) return;
    for (var r = 0; r < ranges.length; r++) { if (ranges[r] === val) return; }
    ranges.push(val); rangeNames.push(name + "=" + val);
  }
  try { addRange("ENTIRE", app.encoder.ENCODE_ENTIRE); } catch (e) {}
  try { addRange("IN_TO_OUT", app.encoder.ENCODE_IN_TO_OUT); } catch (e) {}
  try { addRange("WORKAREA", app.encoder.ENCODE_WORKAREA); } catch (e) {}
  // مقادیر عددی خام — بعضی نسخه‌ها ثابت‌ها را ندارند
  addRange("num0", 0); addRange("num1", 1); addRange("num2", 2);

  var outFile = new File(outputPath);
  var attempts = [];
  for (var a = 0; a < ranges.length; a++) {
    try {
      // پاک‌کردن خروجی قبلی تا فایل کهنه حساب نشود
      if (outFile.exists) { try { outFile.remove(); } catch (e2) {} }
      seq.exportAsMediaDirect(outputPath, presetFile.fsName, ranges[a]);
      // گاهی نوشتن فایل چند صد میلی‌ثانیه طول می‌کشد — صبر کوتاه
      for (var w = 0; w < 10; w++) {
        if (outFile.exists && outFile.length > 1000) { break; }
        $.sleep(300);
      }
      if (outFile.exists && outFile.length > 1000) {
        return encodeURI("OK|" + outputPath);
      }
      attempts.push(rangeNames[a] + ":" + (outFile.exists ? ("size" + outFile.length) : "nofile"));
    } catch (e) {
      attempts.push(rangeNames[a] + ":ERR " + e.toString());
    }
  }
  return encodeURI("NULL|EMPTY_EXPORT|" + attempts.join(" ; "));
};

// ---------- روش جایگزین: فایل منبع اولین کلیپ ----------

/**
 * خروجی (هر خط یک مقدار):
 *   OK
 *   <encodeURI مسیر فایل رسانه>
 *   <ثانیه شروع کلیپ روی تایم‌لاین>
 *   <inPoint کلیپ در فایل منبع>
 *   <encodeURI نام کلیپ>
 * یا: ERROR\n<پیام>
 */
$.getSequenceAudioSource = function () {
  if (!app.project || !app.project.activeSequence) {
    return "ERROR\nno active sequence";
  }
  var seq = app.project.activeSequence;

  var best = null;
  var t, c, track, clip, item, path;
  for (t = 0; t < seq.videoTracks.numTracks; t++) {
    track = seq.videoTracks[t];
    for (c = 0; c < track.clips.numItems; c++) {
      clip = track.clips[c];
      item = clip.projectItem;
      if (item) {
        try { path = item.getMediaPath(); } catch (e) { path = null; }
        if (path && (best === null || clip.start.seconds < best.start)) {
          best = { path: path, start: clip.start.seconds, inPoint: clip.inPoint.seconds, name: clip.name };
        }
      }
    }
  }
  for (t = 0; t < seq.audioTracks.numTracks; t++) {
    track = seq.audioTracks[t];
    for (c = 0; c < track.clips.numItems; c++) {
      clip = track.clips[c];
      item = clip.projectItem;
      if (item) {
        try { path = item.getMediaPath(); } catch (e) { path = null; }
        if (path && (best === null || clip.start.seconds < best.start)) {
          best = { path: path, start: clip.start.seconds, inPoint: clip.inPoint.seconds, name: clip.name };
        }
      }
    }
  }

  if (best === null) {
    return "ERROR\nno clip with media found";
  }
  return "OK\n" + encodeURI(best.path) + "\n" + best.start + "\n" + best.inPoint + "\n" + encodeURI(best.name);
};

// ---------- ساخت کپشن ترک (الگوی رسمی ادوبی) ----------

/**
 * SRT می‌نویسد، وارد پروژه می‌کند، کپشن ترک می‌سازد.
 * @param srtContent متن SRT (پنل آن را با \uXXXX فرار داده تا سالم برسد)
 */
// ---------- اطلاعات کلیپ انتخاب‌شده در تایم‌لاین ----------
// خروجی: encodeURI("OK|مسیر|شروع‌در‌تایم‌لاین|inPoint|outPoint|نام")
// یا encodeURI("NULL|کد|جزئیات")
$.getSelectedClipInfo = function () {
  if (!app.project || !app.project.activeSequence) {
    return encodeURI("NULL|NO_SEQUENCE|");
  }
  var seq = app.project.activeSequence;

  var sel = null;
  try {
    sel = seq.getSelection();
  } catch (e) {
    return encodeURI("NULL|NO_API|" + e.toString());
  }
  if (!sel || sel.length === 0) {
    return encodeURI("NULL|NO_SELECTION|");
  }

  var clip = null;
  for (var i = 0; i < sel.length; i++) {
    try {
      if (sel[i] && sel[i].projectItem) { clip = sel[i]; break; }
    } catch (e) {}
  }
  if (!clip) { return encodeURI("NULL|NO_SELECTION|"); }

  var path = "";
  try { path = clip.projectItem.getMediaPath(); } catch (e) {}
  if (!path) { return encodeURI("NULL|NO_MEDIA|" + clip.name); }

  var start = 0, inP = 0, outP = 0, nm = "";
  try { start = clip.start.seconds; } catch (e) {}
  try { inP = clip.inPoint.seconds; } catch (e) {}
  try { outP = clip.outPoint.seconds; } catch (e) {}
  try { nm = clip.name; } catch (e) {}

  return encodeURI("OK|" + path + "|" + start + "|" + inP + "|" + outP + "|" + nm);
};

$.importSRT = function (srtContent) {
  if (!app.project || !app.project.activeSequence) {
    return encodeURI("ERROR: سکانسی باز نیست");
  }
  var activeSeq = app.project.activeSequence;

  // گام ۱: نوشتن فایل SRT با UTF-8 (برای فارسی حیاتی است)
  var srtFile = new File(Folder.temp.fsName + "/persian_captions.srt");
  srtFile.encoding = "UTF-8";
  srtFile.lineFeed = "Unix";
  srtFile.open("w");
  srtFile.write(srtContent);
  srtFile.close();

  // گام ۲: وارد کردن — الگوی رسمی ادوبی
  var destBin = app.project.getInsertionBin();
  if (!destBin) {
    return encodeURI("ERROR: پنل مقصد پیدا نشد");
  }
  var prevItemCount = destBin.children.numItems;

  var suppressWarnings = true;
  var importAsStills = false;
  app.project.importFiles([srtFile.fsName], suppressWarnings, destBin, importAsStills);

  // گام ۳: آیتم جدید + createCaptionTrack
  var newItemCount = destBin.children.numItems;
  if (newItemCount > prevItemCount) {
    var importedSRT = destBin.children[(newItemCount - 1)];
    if (importedSRT) {
      var startAtTime = 0;
      try {
        activeSeq.createCaptionTrack(importedSRT, startAtTime);
        return encodeURI("OK: زیرنویس روی تایم‌لاین ساخته شد");
      } catch (e) {
        return encodeURI("ERROR: ساخت کپشن ترک ناموفق (" + e.toString() + ")");
      }
    }
    return encodeURI("ERROR: آیتم SRT واردشده پیدا نشد");
  }
  return encodeURI("ERROR: وارد کردن SRT ناموفق بود");
};
