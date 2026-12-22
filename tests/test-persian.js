// تست مقایسه‌ای: خروجی persian-text.js باید با مرجع Python یکسان باشد
const { execSync } = require('child_process');
const PT = require('../panel/js/persian-text.js');

const tests = [
  "سلام، حالت چطوره؟",
  "این یک آزمایش زیرنویس فارسی است.",
  "من می‌خواهم به مدرسه بروم.",
  "سال ۲۰۲۴ مبارک بود",
  "The weather is خیلی خوب today",
  "قیمت 250 دلار است!",
  "نسخه 3.14 پایتون",
  "او گفت: \"سلام دنیا\"",
  "پچژگ یک‌بار مصرف",
  "ویدیوی AGZ TEST.mp4 آماده است",
  "عدد 123 و ۴۵۶ با هم",
  "بله؟ نه! شاید...",
  "کتاب‌خانه و رایانه",
  "به‌روزرسانی نرم‌افزار",
  "می‌روم خانه، خداحافظ"
];

const jsOut = tests.map(t => PT.shapeForPremiere(t));
const pyOut = JSON.parse(execSync('python3 tests/ref.py', {
  input: JSON.stringify(tests),
  encoding: 'utf8',
  cwd: __dirname + '/..'
}));

let pass = 0, fail = 0;
for (let i = 0; i < tests.length; i++) {
  const ok = jsOut[i] === pyOut[i];
  if (ok) pass++; else fail++;
  console.log((ok ? 'PASS' : 'FAIL') + ' | in : ' + JSON.stringify(tests[i]));
  if (!ok) {
    console.log('     js : ' + JSON.stringify(jsOut[i]));
    console.log('     py : ' + JSON.stringify(pyOut[i]));
  }
}
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
