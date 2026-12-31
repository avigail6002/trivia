// בדיקת עומס מאזור הניהול: מפעיל את scripts/load-test.js בתהליך נפרד, עם מסד זמני. בדיקה אחת בכל רגע.
// לא מתחילה כשיש טלפונים על הקו, ונעצרת מיד אם מישהו מתקשר באמצע – המשחק האמיתי קודם
const fs = require('node:fs');
const path = require('node:path');
const { fork } = require('node:child_process');
const { DATA_DIR } = require('../db');
const audit = require('./audit');
const mailer = require('./mailer');

const SIZES = [100, 400, 600];
const PREFIX = 'load-test-';
const MAX_MS = 5 * 60 * 1000;
const FREE_MB = 700;          // הזיכרון הפנוי שצריך: השרת הנפרד והשיחות המדומות
let run = null;               // { child, calls, step, pct }
let failed = '';              // למה הבדיקה האחרונה לא הסתיימה

const conflict = (message) => Object.assign(new Error(message), { status: 409 });
const onLine = () => require('../routes/yemot').onLine();
const lastResult = () => { const r = audit.list({ action: 'load_test', limit: 1 }).items[0]; return r ? { ...r.details, at: r.at } : null; };

function status() {
  return { sizes: SIZES, on_line: onLine(), running: run ? { calls: run.calls, step: run.step, pct: run.pct } : null, failed, last: lastResult() };
}

function sweep() {
  for (const f of fs.readdirSync(DATA_DIR)) if (f.startsWith(PREFIX)) fs.rmSync(path.join(DATA_DIR, f), { recursive: true, force: true });
}

function start(actor, size) {
  const calls = Number(size);
  if (!SIZES.includes(calls)) throw Object.assign(new Error('מספר שיחות לא תקין'), { status: 400 });
  if (run) throw conflict('בדיקה כבר רצה');
  if (onLine()) throw conflict('יש עכשיו טלפונים על הקו. אפשר להריץ בדיקה כשאין משחק פעיל');
  const free = Math.round(process.availableMemory() / 1048576);
  if (free < FREE_MB) throw conflict(`אין מספיק זיכרון פנוי בשרת לבדיקה בטוחה (${free} מ"ב פנויים, צריך ${FREE_MB})`);
  sweep();
  failed = '';
  // על אותו דיסק כמו המסד האמיתי, כדי למדוד את המהירות שלו. סודות האתר לא עוברים לתהליך
  const dir = fs.mkdtempSync(path.join(DATA_DIR, PREFIX));
  const url = mailer.publicUrl();
  const child = fork(path.join(__dirname, '..', 'scripts', 'load-test.js'), [String(calls), dir, url.startsWith('https://') ? url : ''],
    { env: { PATH: process.env.PATH }, execArgv: ['--no-warnings'], stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
  const me = run = { child, calls, step: 'מתחילים', pct: 0 };
  const guard = setInterval(() => { if (onLine()) stop('הבדיקה נעצרה כי מישהו התקשר לקו'); }, 1000);
  const limit = setTimeout(() => stop('הבדיקה לא הסתיימה בזמן ונעצרה'), MAX_MS);
  const finish = (error = '') => {
    if (run !== me) return;
    clearInterval(guard); clearTimeout(limit);
    run = null;
    failed = error || me.stopped || '';
  };
  child.on('message', (m) => {
    if (m.step) Object.assign(me, { step: m.step, pct: m.pct });
    if (m.error) me.error = m.error;
    if (m.result && !me.stopped) { me.finished = true; audit.log(actor, 'load_test', `${calls} שיחות`, m.result); }
  });
  child.on('error', (err) => finish(err.message));
  child.on('exit', () => finish(me.finished ? '' : me.stopped || me.error || 'הבדיקה נעצרה באמצע. ייתכן שלשרת לא היה מספיק זיכרון'));
  return status();
}

function stop(reason = 'הבדיקה נעצרה') {
  if (run) { run.stopped = reason; run.child.kill('SIGTERM'); }
  return status();
}

module.exports = { status, start, stop };
