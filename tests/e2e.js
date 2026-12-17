// בדיקת קצה-לקצה v3: מרים שרת משלו (פורט 3999, מסד זמני – לא נוגע ב-data/trivia.db), מכניס נתוני דוגמה,
// ומדמה טלפונים דרך /yemot (כולל שמירת הערכים לאורך השיחה כמו ימות).
//   - בדיקות יחידה ל-services/scoring.js
//   - מאגר שאלות: ולידציה לכל הסוגים, CSV
//   - משחק 1 (מצב out): פרק מלא עם 8 טלפונים, 6 שאלות הדחה (אמריקאית/מספרית/סקר+הערכה), שוויון על קו החיתוך,
//     מוביל שנכשל בשאלה מודח (ההדחה לפי הניקוד בשאלה), מצטרף באמצע פרק = צופה, בום עם התחממת/התקררת ופגיעה מדויקת.
//     פרק 2: הכול מתאפס, הגנה מפני פחות מ-2, בום שבו שחקן נפסל על זמן (טיימר בשרת) והאחרון שניחש מנצח
//   - משחק 2 (מצב gallery): מודח ממשיך לענות מהיציע, ערך ריק (None) בבום = הדחה
// הפעלה: node tests/e2e.js     (בסוף מריץ גם את tests/migration.js)
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, execFileSync } = require('node:child_process');
const scoring = require('../services/scoring');

const ROOT = path.join(__dirname, '..');
const PORT = 3999;
const BASE = `http://127.0.0.1:${PORT}`;
const TOKEN = 'e2e-token';
const PASSWORD = 'e2e-password';
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'trivia-e2e-'));
const DB_FILE = path.join(TMP, 'trivia.db');

const ENV = {
  ...process.env,
  PORT: String(PORT), DB_FILE, PASSWORD_POLICY: 'test', QUESTION_FLOW: 'off', ADMIN_PASSWORD: PASSWORD, SESSION_SECRET: 'e2e-secret',
  YEMOT_TOKEN: TOKEN, YEMOT_WAIT_SEC: '4', YEMOT_READ_QUESTION: '1', YEMOT_PHONE: '035550000',
  YEMOT_TTS_MS_PER_CHAR: '10', BOOM_FIRST_LEAD_MS: '2000',
  YEMOT_QUIET: '0', // הבדיקות בודקות את נוסח ההקראות המלא
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
function check(name, cond, detail) {
  results.push({ name, ok: Boolean(cond) });
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${!cond && detail !== undefined ? '  →  ' + JSON.stringify(detail) : ''}`);
}
const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;
const sameSet = (a, b) => [...a].sort((x, y) => x - y).join() === [...b].sort((x, y) => x - y).join();

// ---------- בדיקות יחידה: services/scoring.js ----------
async function unitScoring() {
  const S = scoring;
  const num = (extra) => ({ type: 'number', answer_value: 40, scale: 'percent', tolerance: 100, ...extra });
  check('unit: percent scale 40 vs 30 → 0.75', near(S.accuracy(num(), 30), 0.75));
  check('unit: percent scale double or more → 0', S.accuracy(num(), 80) === 0 && S.accuracy(num(), 0) === 0);
  check('unit: percent scale T=50', near(S.accuracy(num({ tolerance: 50 }), 30), 0.5));
  check('unit: percent scale default T when null', near(S.accuracy(num({ tolerance: null }), 30), 0.75));
  check('unit: percent scale truth 0 → linear', near(S.accuracy(num({ answer_value: 0, tolerance: 100 }), 25), 0.75));
  const log = { type: 'number', answer_value: 9.8, scale: 'log', tolerance: 10 };
  check('unit: log scale 9.8 vs 8 ≈ 0.91', near(S.accuracy(log, 8), 1 - Math.abs(Math.log(8 / 9.8)) / Math.log(10)) && Math.round(S.accuracy(log, 8) * 100) === 91);
  check('unit: log scale guess 0 → 0', S.accuracy(log, 0) === 0);
  check('unit: log scale ×10 → 0', near(S.accuracy(log, 98), 0));
  check('unit: linear scale', near(S.accuracy({ type: 'number', answer_value: 1948, scale: 'linear', tolerance: 20 }, 1958), 0.5));
  check('unit: exact number → 1', S.accuracy(num(), 40) === 1);
  const ch = { type: 'choice', options: [{ percent: 100 }, { percent: 70 }, { percent: 0 }] };
  check('unit: choice percent/100', S.accuracy(ch, 1) === 1 && near(S.accuracy(ch, 2), 0.7) && S.accuracy(ch, 3) === 0 && S.accuracy(ch, 9) === 0);
  check('unit: poll estimate linear range 50', near(S.accuracy({ type: 'poll' }, 60, 60), 1) && near(S.accuracy({ type: 'poll' }, 35, 60), 0.5) && S.accuracy({ type: 'poll' }, 0, 60) === 0);
  check('unit: speed ≤2000ms = 1', S.speed(0, 20) === 1 && S.speed(1000, 20) === 1 && S.speed(2000, 20) === 1);
  check('unit: speed falls evenly to 0 at the limit', near(S.speed(5000, 20), 15 / 18) && near(S.speed(11000, 20), 0.5) && S.speed(20000, 20) === 0 && S.speed(25000, 20) === 0);
  check('unit: points = 85% accuracy + 15% speed, up to 1000', near(S.points(1, 0, 20, 0), 1000) && near(S.points(1, 20000, 20, 0), 850) && near(S.points(0.5, 11000, 20, 0), 425 + 75));
  check('unit: points unrounded REAL', near(S.points(0.75, 5000, 20, 200), 850 * 0.75 + 150 * 15 / 18) && !Number.isInteger(S.points(0.7, 3333, 20, 200)));
  check('unit: no points (not even for speed) at acc 0', S.points(0, 0, 20, 200) === 0);
  check('unit: points exact bonus only at acc 1', near(S.points(1, 1000, 20, 200), 1200) && near(S.points(0.999, 1000, 20, 200), 999.15) && near(S.points(1, 1000, 20, 50), 1050));
  // הנכונות קודמת למהירות: אלפי חידונים אקראיים – מי שדייק יותר תמיד מעל, אף אחד לא מאבד נקודות, ואף פעם לא מעל 1000 (בלי בונוס)
  let accOk = true;
  for (let k = 0; k < 4000 && accOk; k++) {
    const bonus = [0, 50, 200][k % 3];
    const ans = Array.from({ length: 2 + Math.floor(Math.random() * 60) }, () => {
      const acc = k % 2 ? [0, 0.1, 0.4, 0.7, 1][Math.floor(Math.random() * 5)] : Math.min(1, Math.random() * 1.1);
      const ms = Math.random() * 20000;
      const p = S.points(acc, ms, 20, bonus);
      return { accuracy: acc, ms, points: p, was: p };
    });
    S.accuracyFirst(ans);
    accOk = ans.every((a) => a.points >= a.was && a.points <= 1000 + bonus
      && ans.every((b) => (a.accuracy > b.accuracy ? a.points > b.points : a.accuracy === b.accuracy && a.was > b.was ? a.points > b.points : true)));
    if (!accOk) console.log(ans);
  }
  check('unit: the more accurate answer always scores more, however slow', accOk);
  // ...ובמסך: מי שהניקוד שלו גבוה יותר לעולם לא מוצג נמוך יותר, גם בצפיפות
  // (קובץ של הלקוח הוא ESM בתוך פרויקט CommonJS – נטען דרך data URL)
  // ייבוא יחסי (shared/wordScore.mjs) לא עובד מתוך data URL – מחליפים לכתובת file:// מלאה
  const heatDir = path.join(ROOT, 'client/src/screen');
  const src = Buffer.from(fs.readFileSync(path.join(heatDir, 'heat.js'), 'utf8')
    .replace(/from '(\.[^']+)'/g, (_, rel) => `from '${require('url').pathToFileURL(path.join(heatDir, rel)).href}'`)).toString('base64');
  const { placeByHeight } = await import(`data:text/javascript;base64,${src}`);
  let placeOk = true;
  for (let k = 0; k < 2000 && placeOk; k++) {
    const list = Array.from({ length: 1 + Math.floor(Math.random() * 120) }, (_, i) => ({ key: i, wx: Math.random() * 1000, wy: k % 3 ? Math.random() * 600 : Math.random() * 60 + (k % 2 ? 540 : 0) }));
    const pos = placeByHeight(list, { x0: 0, x1: 1000, y0: 0, y1: 600 }, { w: 100, h: 110 });
    placeOk = list.every((a) => list.every((b) => a.wy >= b.wy || pos.get(a.key).y <= pos.get(b.key).y)) && [...pos.values()].every((p) => p.y >= 0 && p.y <= 600.001);
  }
  check('unit: screen – a higher score is never shown below a lower one', placeOk);
  check('unit: correct = acc ≥ 0.9', S.isCorrect(0.9) && !S.isCorrect(0.8999));
  check('unit: boomHeat', S.boomHeat(4321, 4321) === 1 && near(S.boomHeat(1000, 4321), 1000 / 4321) && near(S.boomHeat(400, 2700), 400 / 2700) && near(S.boomHeat(5400, 4000), 1 - 1400 / 4000) && S.boomHeat(8000, 4000) === 0 && S.boomHeat(9999, 1000) === 0 && S.boomHeat(0, 9000) === 0 && S.boomHeat(4320, 4321) > S.boomHeat(4300, 4321));
  check('unit: boomHeat one off is boiling but not a hit', [1000, 4321, 9999, 10341].every((t) => { const h = S.boomHeat(t - 1, t); return h >= 0.999 && h < 1; }));
  check('unit: boomTrend by distance (also past double the target, where heat is 0)', S.boomTrend(null, 5, 10) === null && S.boomTrend(9000, 6000, 2700) === 'warmer' && S.boomTrend(6000, 9000, 2700) === 'colder' && S.boomTrend(2600, 2800, 2700) === 'same');
  check('unit: heat bands', S.bandOf(0.95).name === 'רותח' && S.bandOf(0.9).name === 'רותח' && S.bandOf(0.75).name === 'חם' && S.bandOf(0.5).name === 'פושר' && S.bandOf(0.2).name === 'קר' && S.bandOf(0.1).name === 'קפוא');
  check('unit: trend', S.trend(null, 0.5) === null && S.trend(0.4, 0.5) === 'warmer' && S.trend(0.6, 0.5) === 'colder' && S.trend(0.5, 0.5) === 'same');
  // הדגמת הספק: 10 שחקנים → 1,1,2,1,2,1
  const seq = [];
  let n = 10;
  for (let r = 6; r >= 1; r--) { const k = S.elimQuota(n, r); seq.push(k); n -= k; }
  check('unit: elimQuota 10 players → 1,1,2,1,2,1 → 2', seq.join() === '1,1,2,1,2,1' && n === 2, seq);
  check('unit: elimQuota caps & edges', S.elimQuota(2, 3) === 0 && S.elimQuota(3, 1) === 1 && S.elimQuota(20, 6) === 3 && S.elimQuota(9, 1) === 7 && S.elimQuota(4, 1, 3) === 1 && S.elimQuota(1, 1) === 0);
  let primeOk = true;
  for (let i = 0; i < 200; i++) { const p = S.drawTarget(true); if (!S.isPrime(p) || p < 1000 || p > 9999) primeOk = false; }
  const anyT = S.drawTarget(false);
  check('unit: drawTarget (prime only / range)', primeOk && anyT >= 1000 && anyT <= 9999);
}

// ---------- HTTP ----------
let cookie = '';
async function api(method, url, body, { raw = false } = {}) {
  const opts = { method, headers: { cookie } };
  if (body instanceof FormData) opts.body = body;
  else if (body !== undefined) { opts.body = JSON.stringify(body); opts.headers['content-type'] = 'application/json'; }
  const res = await fetch(BASE + url, opts);
  const set = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
  if (set.length) cookie = set.map((c) => c.split(';')[0]).join('; ');
  if (raw) return res;
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); } catch { data = text; }
  return { status: res.status, data };
}
const host = async (gid) => (await api('GET', `/api/games/${gid}/host`)).data;
const screen = async (gid) => (await fetch(`${BASE}/api/screen/${gid}`, { headers: { cookie } })).json(); // מסך ההקרנה: בעלת המשחק מחוברת (או ?k=)
async function control(gid, action, body) {
  const r = await api('POST', `/api/games/${gid}/${action}`, body);
  if (r.status !== 200) throw new Error(`${action} failed: ${JSON.stringify(r.data)}`);
  return r.data;
}

// ---------- טלפון מדומה ----------
// ימות שולחת בכל בקשה את כל הערכים שנאספו בשיחה. הקשה = הערך של משתנה ה-read האחרון; אי-הקשה = None
class Phone {
  constructor(name, phone, callId) {
    this.name = name;
    this.phone = phone;
    this.params = { ApiCallId: callId, ApiPhone: phone, ApiDID: '035550000', token: TOKEN };
    this.lastVar = null;
    this.last = '';
  }
  async send() {
    const res = await fetch(`${BASE}/yemot?${new URLSearchParams(this.params)}`);
    this.last = await res.text();
    const m = this.last.match(/read=[^=]*=([^,]+),/);
    this.lastVar = m ? m[1] : null;
    return this.last;
  }
  start() { return this.send(); }
  press(digits) {
    if (this.lastVar) this.params[this.lastVar] = String(digits);
    return this.send();
  }
  timeout() {
    if (this.lastVar) this.params[this.lastVar] = 'None';
    return this.send();
  }
  // פרמטרים של ה-read האחרון: [שם, לבקש שוב, max, min, שניות, ...]
  get readOps() {
    const m = this.last.match(/read=[^=]*=(.*)$/);
    return m ? m[1].split(',') : [];
  }
  get digitsAllowed() { return this.readOps[9] ?? null; }
}

const resp = (snap, pid, kind = 'answer') => snap.responses.find((r) => r.player_id === pid && r.kind === kind);
const playerOf = (snap, pid) => snap.players.find((p) => p.id === pid);
const pollAll = async (phones) => { for (const ph of phones) await ph.timeout(); };

async function main() {
  await unitScoring();

  // נתוני דוגמה במסד הזמני
  const seedOut = execFileSync(process.execPath, ['seed.js'], { cwd: ROOT, env: ENV, encoding: 'utf8' });
  const seeded = Number((seedOut.match(/הוכנסו (\d+)/) || [])[1]);
  check('seed inserts sample questions of all 4 types', seeded >= 16 && /מספריות/.test(seedOut) && /בום/.test(seedOut), seedOut);
  const seedAgain = execFileSync(process.execPath, ['seed.js'], { cwd: ROOT, env: ENV, encoding: 'utf8' });
  check('seed only when bank is empty', /לא הוכנסו/.test(seedAgain), seedAgain);

  const child = spawn(process.execPath, ['server.js'], { cwd: ROOT, env: ENV, stdio: ['ignore', 'pipe', 'pipe'] });
  let serverLog = '';
  child.stdout.on('data', (d) => { serverLog += d; });
  child.stderr.on('data', (d) => { serverLog += d; });
  try {
    for (let i = 0; i < 50; i++) {
      try { if ((await fetch(BASE + '/api/health')).ok) break; } catch { /* עוד לא עלה */ }
      await sleep(200);
    }
    await run(seeded);
  } finally {
    child.kill();
    if (results.some((r) => !r.ok)) console.log('---- server log ----\n' + serverLog.slice(-3000));
  }
}

async function run(seeded) {
  // ---------- התחברות ומאגר ----------
  check('admin API requires login', (await api('GET', '/api/questions')).status === 401);
  check('login', (await api('POST', '/api/login', { password: PASSWORD })).status === 200);
  const bank = (await api('GET', '/api/questions')).data;
  check('questions list', bank.total === seeded && bank.items.every((q) => ['choice', 'number', 'poll', 'boom'].includes(q.type)), bank.total);
  const byText = (s) => bank.items.find((q) => q.text.includes(s));
  const qYears = byText('במדבר');          // choice: 40=100, 39=80, 50=40, 20=10
  const qVerses = byText('פסוקים');        // number 5845
  const qPoll = byText('מאכל שבת');        // poll, ask_option 1
  const qSpider = byText('עכביש');         // choice: 8=100 ... 4=10
  const qMetu = byText('מתושלח');          // number 969
  const qTribes = byText('שבטים');         // choice
  const qParshiot = byText('פרשיות');      // choice
  const qKing = byText('המלך הראשון');     // choice: שאול=100
  const qBooks = byText('ספרים');          // choice: 24=100 ... 12=5
  const qMitzvot = byText('מצוות');        // number 613
  const qPrimeBoom = byText('ראשוני');
  check('seed shapes', qVerses.type === 'number' && qVerses.answer_value === 5845 && qVerses.scale === 'percent' && qVerses.tolerance === 100 && qVerses.options.length === 0
    && qPoll.type === 'poll' && qPoll.ask_option === 1 && qPoll.options.every((o) => o.percent === null)
    && qPrimeBoom.type === 'boom' && qPrimeBoom.target === null && qPrimeBoom.target_prime === 1, [qVerses, qPoll, qPrimeBoom]);

  // ולידציה
  const bad = async (body) => (await api('POST', '/api/questions', body)).status === 400;
  check('validation: choice needs a percent > 0', await bad({ text: 'בדיקה', options: [{ text: 'א', percent: 0 }, { text: 'ב', percent: 0 }] }));
  check('validation: choice 2–4 options', await bad({ text: 'בדיקה', options: [{ text: 'א', percent: 50 }] })
    && await bad({ text: 'בדיקה', options: [1, 2, 3, 4, 5].map((n) => ({ text: String(n), percent: 100 })) }));
  check('validation: number needs answer_value', await bad({ text: 'בדיקה', type: 'number' }));
  check('validation: linear scale needs range', await bad({ text: 'בדיקה', type: 'number', answer_value: 5, scale: 'linear' }));
  check('validation: log scale needs K>1 and positive truth', await bad({ text: 'בדיקה', type: 'number', answer_value: 5, scale: 'log', tolerance: 1 })
    && await bad({ text: 'בדיקה', type: 'number', answer_value: -5, scale: 'log' }));
  check('validation: boom target up to 9 digits / prime', await bad({ text: 'בדיקה', type: 'boom', target: -5 })
    && await bad({ text: 'בדיקה', type: 'boom', target: 1234567890 })
    && await bad({ text: 'בדיקה', type: 'boom', target: 1000, target_prime: 1 }));
  const bigBoom = await api('POST', '/api/questions', { text: 'בום גדול לבדיקה', type: 'boom', target: 10341 });
  check('boom target above 9999 allowed (10341)', bigBoom.status === 201 && bigBoom.data.target === 10341, bigBoom.data);
  if (bigBoom.data && bigBoom.data.id) await api('DELETE', `/api/questions/${bigBoom.data.id}`);
  check('validation: poll ask_option in range', await bad({ text: 'בדיקה', type: 'poll', options: [{ text: 'א' }, { text: 'ב' }], ask_option: 3 }));
  const okNum = await api('POST', '/api/questions', { text: 'שאלת מספר לבדיקה', type: 'number', answer_value: '1,000', unit: 'מטרים', scale: 'log' });
  check('number question defaults (log K=10)', okNum.status === 201 && okNum.data.answer_value === 1000 && okNum.data.tolerance === 10 && okNum.data.unit === 'מטרים', okNum.data);
  const boom1 = (await api('POST', '/api/questions', { text: 'מספר סודי לפרק 1', type: 'boom', target: 4321 })).data;
  const boom2 = (await api('POST', '/api/questions', { text: 'מספר סודי לפרק 2', type: 'boom', target: 5555 })).data;
  const boom3 = (await api('POST', '/api/questions', { text: 'מספר ראשוני סודי', type: 'boom', target: 2221 })).data;
  check('boom questions created', boom1.target === 4321 && boom1.target_prime === 0 && boom3.target_prime === 1, [boom1, boom3]);

  const putQ = await api('PUT', `/api/questions/${qTribes.id}`, { ...qTribes, time_limit_sec: 30 });
  check('PUT question', putQ.status === 200 && putQ.data.time_limit_sec === 30, putQ.data);

  // CSV: תבנית + ייבוא
  const tpl = await api('GET', '/api/questions/template.csv', undefined, { raw: true });
  const tplText = await tpl.text();
  const tplLines = tplText.trim().split('\r\n');
  // docs/SPEC-modes.md: שאלת מילה במקום הסוגים הקבוצתיים (האופן הקבוצתי נקבע במשחק)
  check('CSV template: 28 columns, all 6 types', tplLines[0].split(',').length === 28 && ['אמריקאית', 'שאלת מספר', 'שאלת מילה', 'סקר', 'בום', 'שדה מוקשים']

    .every((t) => tplLines.some((l) => l.split(',')[1] === `"${t}"`)), tplLines[0]);
  const csv = 'שאלה;סוג;קטגוריה;זמן מענה;ערך;יחידה;סולם;גבול טעות;שואלים על;ראשוני;תשובה 1;אחוז 1;תשובה 2;אחוז 2;תשובה 3;אחוז 3\n'
    + 'כמה ימים יש בשבוע?;;כללי;15;;;;;;;7;100;6;70;10;20\n'
    + 'כמה דקות יש ביממה?;מספרית;כללי;;1440;דקות;linear;500;;;;;;;;\n'
    + 'מה הצבע האהוב עליכם?;סקר;סקרים;;;;;;2;;כחול;;ירוק;;אדום;\n'
    + 'בום מהקובץ;בום;;;7919;;;;;כן;;;;;;\n'
    + 'כמה שנים הלכו בני ישראל במדבר?;;;;;;;;;;40;100;39;80;;\n'
    + 'שאלה שבורה;מספרית;;;;;;;;;;;;;;\n'
    + 'כמה ימים יש בשבוע?;;כללי;15;;;;;;;7;100;6;70;;\n';
  const fd = new FormData();
  fd.append('file', new Blob([csv], { type: 'text/csv' }), 'q.csv');
  const imp = await api('POST', '/api/questions/import', fd);
  // כפולה = אותו נוסח באותה קטגוריה (השורה האחרונה). "כמה שנים הלכו" כבר במאגר בקטגוריה תנ"ך – כאן בלי קטגוריה, אז נוספת
  check('CSV import (all types, duplicate, error)', imp.data.inserted === 5 && imp.data.duplicates === 1 && imp.data.errors.length === 1 && imp.data.errors[0].line === 7, imp.data);
  const imported = (await api('GET', '/api/questions?q=' + encodeURIComponent('דקות יש ביממה'))).data.items[0];
  const impPoll = (await api('GET', '/api/questions?q=' + encodeURIComponent('הצבע האהוב'))).data.items[0];
  const impBoom = (await api('GET', '/api/questions?q=' + encodeURIComponent('בום מהקובץ'))).data.items[0];
  check('CSV import values', imported.type === 'number' && imported.answer_value === 1440 && imported.scale === 'linear' && imported.tolerance === 500
    && impPoll.ask_option === 2 && impBoom.target === 7919 && impBoom.target_prime === 1, [imported, impPoll, impBoom]);
  // windows-1255, תבנית ישנה (v2)
  const win = Buffer.from([0xF9, 0xE0, 0xEC, 0xE4]); // "שאלה" ב-1255
  const fd2 = new FormData();
  fd2.append('file', new Blob([Buffer.concat([win, Buffer.from(',x\n')]), Buffer.from([0xEE, 0xE4, ...Buffer.from(' 1+1?,,,,2,100,3,0\n')])]), 'w.csv');
  const imp2 = await api('POST', '/api/questions/import', fd2);
  const winQ = (await api('GET', '/api/questions?q=' + encodeURIComponent('מה 1+1'))).data;
  check('CSV import windows-1255 + legacy layout', imp2.data.inserted === 1 && winQ.items.length === 1 && winQ.items[0].type === 'choice' && winQ.items[0].options.length === 2, [imp2.data, winQ]);

  // ---------- שחקנים ואייקון ----------
  const pA = (await api('POST', '/api/players', { name: 'אברהם כהן', phone: '0500000001', avatar_color: '#123456' })).data;
  check('player avatar defaults', pA.avatar && pA.avatar.text === 'אברהם' && pA.avatar.color === '#123456' && pA.avatar.url === null, pA);
  const png = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8cfc0f01f0005000201a2dd1f0b0000000049454e44ae426082', 'hex');
  const fdA = new FormData();
  fdA.append('file', new Blob([png], { type: 'image/png' }), 'a.png');
  const up = await api('POST', `/api/players/${pA.id}/avatar`, fdA);
  check('avatar upload', up.status === 200 && /^\/avatars\/[0-9a-f]{32}\.png$/.test(up.data.avatar.url), up.data);
  check('avatar served publicly', (await fetch(BASE + up.data.avatar.url)).status === 200);
  const fdBad = new FormData();
  fdBad.append('file', new Blob(['hello'], { type: 'text/plain' }), 'a.txt');
  check('avatar mime whitelist', (await api('POST', `/api/players/${pA.id}/avatar`, fdBad)).status === 400);

  // ---------- משחק 1: מצב out ----------
  const created = await api('POST', '/api/games', {
    name: 'משחק בדיקה',
    settings: { eliminated_mode: 'out', boom_guess_sec: 3 },
    chapters: [{ number: 1, title: 'פרק ראשון' }],
    items: [qYears, qVerses, qPoll, qSpider, qMetu, qTribes, boom1, qParshiot, qKing, boom2].map((q) => ({ question_id: q.id })),
  });
  const G = created.data;
  check('create game: settings defaults + chapters derived from boom', created.status === 200
    && G.settings.eliminated_mode === 'out' && G.settings.exact_bonus === 200 && G.settings.boom_bonus === 500 && G.settings.boom_guess_sec === 3 && G.settings.finalists === 2
    && G.items.map((i) => i.chapter).join() === '1,1,1,1,1,1,1,2,2,2'
    && G.chapters.length === 2 && G.chapters[0].recommended === true && G.chapters[1].recommended === false && G.chapters[0].title === 'פרק ראשון', created.data);
  const gid = G.id;
  check('same question twice rejected', (await api('PUT', `/api/games/${gid}`, { name: 'x', items: [{ question_id: qYears.id }, { question_id: qYears.id }] })).status === 400);
  check('bad settings rejected', (await api('PUT', `/api/games/${gid}`, { name: 'x', settings: { eliminated_mode: 'freeze' } })).status === 400
    && (await api('PUT', `/api/games/${gid}`, { name: 'x', settings: { boom_guess_sec: 1 } })).status === 400);
  check('v2 actions removed', (await api('POST', `/api/games/${gid}/open_bet`)).status === 404);

  await control(gid, 'start');
  const P = Array.from({ length: 8 }, (_, i) => new Phone(`P${i + 1}`, `050000000${i + 1}`, `call-${i + 1}`));
  for (const ph of P) {
    const r1 = await ph.start();
    const r2 = await ph.press(G.join_code);
    if (!(r1.includes('קוד') && r2.includes('הצטרפתם') && ph.lastVar.startsWith('wait_'))) check(`${ph.name} joined`, false, [r1, r2]);
  }
  let s = await host(gid);
  const id = {};
  for (const ph of P) id[ph.name] = s.players.find((p) => p.phone === ph.phone).id;
  check('8 phones joined, lobby snapshot', s.players.length === 8 && s.stage === 'idle' && s.index === -1 && s.chapter === null && s.question === null
    && s.players.every((p) => p.status === 'active'), s);
  check('next without chapter rejected', (await api('POST', `/api/games/${gid}/next`)).status === 400);

  await control(gid, 'chapter');
  s = await host(gid);
  let sc = await screen(gid);
  check('chapter 1 opened (idle on first item)', s.stage === 'idle' && s.index === 0 && s.chapter.number === 1 && s.chapter.count === 2
    && s.chapter.first === true && s.chapter.item_no === 1 && s.chapter.items === 7 && s.chapter.elim_left === 6 && s.chapter.title === 'פרק ראשון'
    && s.question && s.question.id === qYears.id && sc.question === null, [s.chapter, sc.question]);
  check('snapshot top-level shape (§14.4)', ['game', 'server_now', 'yemotPhone', 'stage', 'index', 'total', 'opened_at', 'time_limit_sec', 'chapter', 'question',
    'players', 'responses', 'counts', 'poll', 'elimination', 'boom', 'showLeaderboard'].every((k) => k in sc)
    && ['id', 'name', 'avatar', 'status', 'chapter_score', 'evening_score', 'chapter_wins', 'rank', 'chapter_rank', 'eliminated_at'].every((k) => k in sc.players[0])
    && !('phone' in sc.players[0]) && sc.yemotPhone === '035550000', Object.keys(sc));

  // ---- שאלה 1 (אמריקאית): P7, P8 לא עונים → שוויון 0 על קו החיתוך → שניהם מודחים ----
  await control(gid, 'next');
  await pollAll(P);
  check('choice prompt', P[0].lastVar.startsWith(`ans_${qYears.id}_`) && P[0].last.includes('שאלה 1') && P[0].last.includes('הקישו 1 עד 4') && P[0].digitsAllowed === '', P[0].last);
  sc = await screen(gid);
  check('screen: question shown, percents hidden while open', sc.stage === 'open' && sc.question.type === 'choice' && sc.question.options.every((o) => o.percent === null) && sc.time_limit_sec === 15, sc.question);
  const picks1 = [1, 1, 1, 2, 2, 1];
  for (let i = 0; i < 6; i++) await P[i].press(picks1[i]);
  check('answer receipt', P[0].last.includes('קלטנו את תשובה 1'), P[0].last);
  sc = await screen(gid);
  check('screen: responses hidden (only player_id/kind/ms)', sc.responses.length === 6 && sc.responses.every((r) => r.digit === null && r.accuracy === null && r.points === null && r.value === null && r.correct === null && typeof r.ms === 'number')
    && sc.counts.answered === 6 && sc.counts.active === 8 && sc.elimination === null, sc.responses[0]);
  s = await host(gid);
  const r1 = resp(s, id.P1);
  check('host sees accuracy/points; points unrounded per formula', r1.accuracy === 1 && r1.correct === true && near(r1.points, scoring.points(1, r1.ms, 20, 200))
    && near(resp(s, id.P4).points, scoring.points(0.8, resp(s, id.P4).ms, 20, 200)) && resp(s, id.P4).correct === false && s.question.options[0].percent === 100, [r1, resp(s, id.P4)]);
  await control(gid, 'reveal');
  sc = await screen(gid);
  check('reveal Q1: tie at cut → both eliminated', sc.stage === 'revealed' && sc.elimination.quota === 1 && sameSet(sc.elimination.eliminated, [id.P7, id.P8])
    && sc.elimination.ranking.length === 8 && sc.elimination.ranking[0].score >= sc.elimination.ranking[7].score
    && playerOf(sc, id.P7).status === 'eliminated' && playerOf(sc, id.P7).eliminated_at === 1 && sc.counts.active === 6, sc.elimination);
  check('screen after reveal: answers + percents visible', sc.question.options[0].percent === 100 && resp(sc, id.P1).digit === 1 && resp(sc, id.P1).accuracy === 1, sc.responses);
  await P[0].timeout();
  check('phone feedback: band, accuracy, points, survived', P[0].last.includes('אש') && P[0].last.includes('דיוק 100 אחוז') && /קיבלת 1[12]\d\d נקודות/.test(P[0].last) && P[0].last.includes('שרדת'), P[0].last);
  await P[6].timeout();
  check('phone: eliminated (out) → "הודחת. נתראה בפרק הבא"', P[6].last.includes('הודחת נתראה בפרק הבא') || P[6].last.includes('הודחת. נתראה בפרק הבא'), P[6].last);

  // ---- שאלה 2 (מספרית): P6, שהיה בין המובילים, נכשל ומודח – הניקוד מהשאלה הקודמת לא מגן עליו ----
  await control(gid, 'next');
  await pollAll(P);
  check('number prompt: max 9, min 1, unit, # instruction', P[1].lastVar.startsWith(`num_${qVerses.id}_`) && P[1].readOps[2] === '9' && P[1].readOps[3] === '1' && P[1].readOps[7] === 'no'
    && P[1].last.includes('סולמית') && P[1].last.includes('פסוקים'), P[1].last);
  check('eliminated (out) gets no prompt', P[6].lastVar.startsWith('wait_') && P[7].lastVar.startsWith('wait_'));
  const nums2 = { 0: '5845', 1: '5845', 2: '5845', 3: '5845', 4: '5000', 5: '1000' };
  for (const [i, v] of Object.entries(nums2)) await P[i].press(v);
  check('number receipt', P[1].last.includes('קלטנו את המספר 5845'), P[1].last);
  sc = await screen(gid);
  check('screen: number answer_value hidden', sc.question.answer_value === null && sc.question.unit === 'פסוקים', sc.question);
  s = await host(gid);
  check('number accuracy (percent scale)', resp(s, id.P2).accuracy === 1 && near(resp(s, id.P5).accuracy, 1 - 845 / 5845) && near(resp(s, id.P6).accuracy, 1 - 4845 / 5845) && resp(s, id.P5).value === 5000, [resp(s, id.P5)]);
  await control(gid, 'reveal');
  sc = await screen(gid);
  check('reveal Q2: lowest score in this question is eliminated (P6), despite a higher chapter score before it', sc.elimination.quota === 1 && sameSet(sc.elimination.eliminated, [id.P6])
    && resp(sc, id.P6).points < resp(sc, id.P5).points && playerOf(sc, id.P1).status === 'active' && sc.question.answer_value === 5845 && sc.counts.active === 5, sc.elimination);

  // ---- שאלה 3 (סקר + הערכה): 60% בחרו בתשובה 1; P5 מעריך 0 ומודח ----
  await control(gid, 'next');
  await pollAll(P);
  check('poll vote prompt', P[0].lastVar.startsWith(`vote_${qPoll.id}_`) && P[0].last.includes('שאלת סקר'), P[0].last);
  const votes = [1, 1, 2, 1, 3];
  for (let i = 0; i < 5; i++) await P[i].press(votes[i]);
  sc = await screen(gid);
  check('screen: votes hidden, poll null before reveal', sc.poll === null && sc.responses.every((r) => r.kind === 'vote' && r.digit === null) && sc.counts.answered === 5);
  s = await host(gid);
  check('host: live poll result', s.poll && s.poll.votes.join() === '3,1,1,0' && near(s.poll.percents[0], 60) && s.poll.ask_option === 1, s.poll);
  check('open_estimate requires closed vote', (await api('POST', `/api/games/${gid}/open_estimate`)).status === 400);
  await control(gid, 'close');
  await control(gid, 'open_estimate');
  await pollAll(P);
  check('estimate prompt', P[0].lastVar.startsWith(`est_${qPoll.id}_`) && P[0].last.includes('כמה אחוז בחרו בתשובה 1') && P[0].readOps[2] === '9', P[0].last);
  for (let i = 0; i < 4; i++) await P[i].press(60);
  await P[4].press(0);
  s = await host(gid);
  check('estimate accuracy vs actual vote % (linear 50)', s.stage === 'est_open' && resp(s, id.P1, 'estimate').accuracy === 1 && resp(s, id.P5, 'estimate').accuracy === 0 && s.counts.answered === 5, s.responses);
  await control(gid, 'reveal');
  sc = await screen(gid);
  check('poll: results stage first (poll shown, no elimination yet, estimates hidden)', sc.stage === 'poll_result' && sc.poll && near(sc.poll.percents[0], 60)
    && sc.elimination === null && sc.counts.active === 5 && sc.responses.filter((r) => r.kind === 'estimate').every((r) => r.value === null), [sc.stage, sc.elimination]);
  await control(gid, 'reveal');
  sc = await screen(gid);
  check('reveal poll: percents visible, P5 eliminated', sc.poll && near(sc.poll.percents[0], 60) && sameSet(sc.elimination.eliminated, [id.P5]) && sc.counts.active === 4, [sc.poll, sc.elimination]);
  await P[1].timeout();
  check('phone poll feedback', P[1].last.includes('60 אחוז בחרו בתשובה 1') && P[1].last.includes('שרדת'), P[1].last);

  // ---- שאלה 4 (אמריקאית): P4 עונה 10% ומודח ----
  await control(gid, 'next');
  await pollAll(P.slice(0, 4));
  for (const [i, d] of [[0, 1], [1, 1], [2, 1], [3, 4]]) await P[i].press(d);
  await control(gid, 'reveal');
  sc = await screen(gid);
  check('reveal Q4: P4 eliminated', sameSet(sc.elimination.eliminated, [id.P4]) && sc.counts.active === 3, sc.elimination);

  // ---- שאלה 5 (מספרית): P1 לא עונה → round(1/2)=1 → P1 מודח ----
  await control(gid, 'next');
  await pollAll(P.slice(0, 3));
  await P[1].press('969');
  await P[2].press('969');
  await control(gid, 'reveal');
  sc = await screen(gid);
  check('reveal Q5: P1 eliminated, 2 left', sameSet(sc.elimination.eliminated, [id.P1]) && sc.counts.active === 2 && sc.chapter.elim_left === 2, [sc.elimination, sc.chapter]);

  // ---- שאלה 6: 2 נשארו → אף אחד לא מודח (גם מי שלא ענה) ----
  await control(gid, 'next');
  await pollAll(P.slice(1, 3));
  await P[1].press(1);
  await control(gid, 'reveal');
  sc = await screen(gid);
  check('reveal Q6: quota 0, exactly 2 reach the boom', sc.elimination.quota === 0 && sc.elimination.eliminated.length === 0 && sc.counts.active === 2
    && sc.players.filter((p) => p.status === 'active').map((p) => p.id).sort().join() === [id.P2, id.P3].sort().join(), sc.elimination);
  await P[2].timeout();
  check('phone: no answer but survived', P[2].last.includes('לא נקלטה תשובה') && P[2].last.includes('שרדת'), P[2].last);
  // מצטרף כשלא נשארו שאלות הדחה בפרק (לפני הבום) – צופה, ומשחק מהפרק הבא
  const P9 = new Phone('P9', '0500000009', 'call-9');
  await P9.start();
  const j9 = await P9.press(G.join_code);
  check('joiner before boom: spectator message', j9.includes('הצטרפתם') && j9.includes('נקלטתם') && j9.includes('מהפרק הבא') && P9.lastVar.startsWith('wait_'), j9);
  sc = await screen(gid);
  id.P9 = sc.players.find((p) => p.name === 'שחקן 0009').id;
  check('joiner before boom is spectator', playerOf(sc, id.P9).status === 'spectator', playerOf(sc, id.P9));
  check('chapter ranks', playerOf(sc, id.P2).chapter_rank <= 2 && playerOf(sc, id.P3).chapter_rank <= 2 && playerOf(sc, id.P1).chapter_rank === 3 && playerOf(sc, id.P9).chapter_rank === null, sc.players.map((p) => [p.name, p.chapter_rank]));

  // ---- בום: התחממת/התקררת, פגיעה מדויקת ----
  await control(gid, 'next');
  sc = await screen(gid);
  check('boom stage', sc.stage === 'boom' && sc.question.type === 'boom' && sc.question.target === null && sc.boom && sc.boom.target === null
    && sameSet(sc.boom.finalists, [id.P2, id.P3]) && sc.boom.deadlines[id.P2] > sc.server_now && sc.time_limit_sec === null, sc.boom);
  check('host sees boom target', (await host(gid)).boom.target === 4321);
  await pollAll([P[0], P[1], P[2]]);
  check('boom prompt: max = digits of target (4), min 1, wait = boom_guess_sec', P[1].last.includes('שאלת בום') && P[1].lastVar.startsWith(`boom_${boom1.id}_`)
    && P[1].readOps[2] === '4' && P[1].readOps[3] === '1' && P[1].readOps[4] === '3', P[1].last);
  check('non-finalist does not get boom prompt', P[0].lastVar.startsWith('wait_'), P[0].last);
  const fb1 = await P[1].press(1000);
  const fb2 = await P[1].press(4000);
  const fb3 = await P[1].press(1000);
  check('boom feedback: band then warmer/colder', /קפוא|קר|פושר|חם|רותח/.test(fb1) && !/התחממת|התקררת/.test(fb1) && fb2.includes('התחממת') && fb3.includes('התקררת')
    && P[1].lastVar.startsWith(`boom_${boom1.id}_`) && new Set(Object.keys(P[1].params).filter((k) => k.startsWith('boom_'))).size === 3, [fb1, fb2, fb3]);
  await P[2].press(5000);
  sc = await screen(gid);
  const gs = sc.boom.guesses.filter((x) => x.player_id === id.P2);
  check('screen: guesses live with heat/trend, target hidden', gs.length === 3 && gs.map((x) => x.trend).join() === ',warmer,colder' && gs[1].value === 4000
    && near(gs[1].heat, scoring.boomHeat(4000, 4321)) && gs[0].seq === 1 && gs[2].seq === 3 && typeof gs[0].at === 'number' && sc.boom.target === null, gs);
  const hit = await P[2].press(4321);
  check('exact hit wins (phone hears win + evening standing once)', hit.includes('פגעת') && hit.split('ניצחת בפרק').length === 2 && hit.includes('בטבלת הערב'), hit);
  sc = await screen(gid);
  check('chapter_end: winner, others out, target revealed', sc.stage === 'chapter_end' && sc.chapter.winner_id === id.P3 && sc.boom.winner_id === id.P3
    && sc.boom.target === 4321 && sc.question.target === 4321 && sc.boom.out.includes(id.P2) && playerOf(sc, id.P2).status === 'eliminated'
    && playerOf(sc, id.P3).chapter_wins === 1 && playerOf(sc, id.P3).rank === 1 + sc.players.filter((p) => p.evening_score > playerOf(sc, id.P3).evening_score).length && sc.boom.bonus === 500 && Object.keys(sc.boom.deadlines).length === 0, sc.boom);
  s = await host(gid);
  const p2pts = s.players.find((p) => p.id === id.P2);
  const p3 = s.players.find((p) => p.id === id.P3);
  check('evening score: chapter points + 20 per boom guess / + boom bonus', near(p2pts.evening_score, p2pts.chapter_score + 3 * 20) && near(p3.evening_score, p3.chapter_score + 500), [p2pts, p3]);
  await P[1].timeout();
  check('phone: chapter winner announced', P[1].last.includes('המנצח בפרק') && P[1].last.includes('בטבלת הערב'), P[1].last);
  await P[2].timeout();
  check('phone winner: no repeated news, waits', P[2].lastVar.startsWith('wait_') && !P[2].last.includes('ניצחת'), P[2].last);
  await control(gid, 'leaderboard', { show: true });
  check('leaderboard toggle', (await screen(gid)).showLeaderboard === true);
  check('next after chapter_end rejected', (await api('POST', `/api/games/${gid}/next`)).status === 400);

  // ---------- פרק 2: הכול מתאפס ----------
  await control(gid, 'chapter');
  sc = await screen(gid);
  check('chapter 2 resets: all 9 active, chapter scores 0, wins kept', sc.chapter.number === 2 && sc.stage === 'idle' && sc.chapter.first
    && sc.players.length === 9 && sc.players.every((p) => p.status === 'active' && p.chapter_score === 0 && p.eliminated_at === null)
    && playerOf(sc, id.P3).chapter_wins === 1 && playerOf(sc, id.P9).status === 'active' && sc.showLeaderboard === false && sc.chapter.winner_id === null, sc.players);
  const all9 = [...P, P9];
  // שאלה 1: אף אחד לא עונה → כולם בשוויון 0 → ההדחה הייתה משאירה 0 → אף אחד לא מודח
  await control(gid, 'next');
  await control(gid, 'reveal');
  sc = await screen(gid);
  check('never fewer than 2: all tied → nobody eliminated', sc.elimination.quota === 4 && sc.elimination.eliminated.length === 0 && sc.counts.active === 9, sc.elimination);
  // שאלה 2: רק P1, P2 עונים → 7 מודחים
  await control(gid, 'next');
  await pollAll(all9);
  await P[0].press(1);
  await P[1].press(1);
  await control(gid, 'reveal');
  sc = await screen(gid);
  check('quota 7 of 9 → 2 finalists', sc.elimination.quota === 7 && sc.elimination.eliminated.length === 7 && sc.counts.active === 2
    && playerOf(sc, id.P1).status === 'active' && playerOf(sc, id.P2).status === 'active', sc.elimination);
  // בום: P2 מקבל הוראה ואז שותק → נפסל בטיימר השרת → P1, שניחש, מנצח
  await control(gid, 'next');
  await P[0].timeout();
  await P[1].timeout();
  check('boom 2 prompts', P[0].lastVar.startsWith(`boom_${boom2.id}_`) && P[1].lastVar.startsWith(`boom_${boom2.id}_`), [P[0].last, P[1].last]);
  const t0 = Date.now();
  let ended = false;
  while (Date.now() - t0 < 20000) {
    await P[0].press(1234);
    await sleep(1500);
    sc = await screen(gid);
    if (sc.stage === 'chapter_end') { ended = true; break; }
  }
  check('timeout elimination by server timer → last guesser wins', ended && sc.chapter.winner_id === id.P1 && sc.boom.out.includes(id.P2)
    && playerOf(sc, id.P2).eliminated_at === 3 && sc.boom.target === 5555, [ended, sc.stage, sc.boom]);
  const late = await P[1].press(1234);
  check('timed-out phone hears chapter end', late.includes('המנצח בפרק'), late);
  check('no more chapters', (await api('POST', `/api/games/${gid}/chapter`)).status === 400);
  await control(gid, 'end');
  const endMsg = await P[0].timeout();
  check('final hangup message', endMsg.includes('המשחק הסתיים') && endMsg.includes('מקומך') && endMsg.trim().endsWith('go_to_folder=hangup'), endMsg);
  check('bad token rejected', (await fetch(`${BASE}/yemot?ApiCallId=x&token=bad`)).status === 403);

  // ---------- משחק 2: מצב יציע ----------
  const g2 = (await api('POST', '/api/games', {
    name: 'משחק יציע',
    settings: { eliminated_mode: 'gallery', boom_guess_sec: 3, boom_bonus: 300 },
    question_ids: [qBooks.id, qMitzvot.id, boom3.id],
  })).data;
  await control(g2.id, 'start');
  const Gp = [1, 2, 3, 4].map((n) => new Phone(`G${n}`, `050000000${n}`, `call-g${n}`));
  for (const ph of Gp) { await ph.start(); await ph.press(g2.join_code); }
  await control(g2.id, 'chapter');
  await control(g2.id, 'next');
  await pollAll(Gp);
  for (const [i, d] of [[0, 1], [1, 1], [2, 1], [3, 4]]) await Gp[i].press(d);
  await control(g2.id, 'reveal');
  sc = await screen(g2.id);
  const gid4 = sc.players.find((p) => p.name === 'שחקן 0004').id;
  const gid1 = sc.players.find((p) => p.name === 'אברהם כהן').id;
  const gid2 = sc.players.find((p) => p.name === 'שחקן 0002').id;
  const gid3 = sc.players.find((p) => p.name === 'שחקן 0003').id;
  check('gallery: eliminated → status gallery', sameSet(sc.elimination.eliminated, [gid4]) && playerOf(sc, gid4).status === 'gallery' && playerOf(sc, gid4).eliminated_at === 1, sc.elimination);
  await Gp[3].timeout();
  check('phone: eliminated to gallery message', Gp[3].last.includes('מהיציע'), Gp[3].last);
  const before4 = playerOf(await host(g2.id), gid4);
  await control(g2.id, 'next');
  await pollAll(Gp);
  check('gallery player still prompted', Gp[3].lastVar.startsWith(`num_${qMitzvot.id}_`), Gp[3].last);
  const G5 = new Phone('G5', '0500000005', 'call-g5');
  await G5.start();
  const j5 = await G5.press(g2.join_code);
  check('mid-chapter joiner: active at once, hears "נקלטתם", prompted for the open question',
    j5.includes('נקלטתם') && G5.lastVar.startsWith(`num_${qMitzvot.id}_`), j5);
  await G5.press('300');
  await Gp[0].press('613');
  await Gp[1].press('613');
  await Gp[2].press('100');
  await Gp[3].press('613');
  s = await host(g2.id);
  const gid5 = s.players.find((p) => p.name === 'שחקן 0005').id;
  check('gallery answer stored as kind gallery; late joiner active and answer counted', resp(s, gid4, 'gallery') && resp(s, gid4, 'gallery').accuracy === 1 && !resp(s, gid4, 'answer')
    && playerOf(s, gid5).status === 'active' && resp(s, gid5, 'answer') && resp(s, gid5, 'answer').value === 300 && s.counts.answered === 4 && s.counts.gallery === 1, s.responses);
  await control(g2.id, 'reveal');
  s = await host(g2.id);
  const after4 = playerOf(s, gid4);
  check('gallery points only in evening score', near(after4.chapter_score, before4.chapter_score) && after4.evening_score > before4.evening_score + 1000
    && sameSet(s.elimination.eliminated, [gid3, gid5]) && s.elimination.ranking.every((r) => r.player_id !== gid4), [before4, after4, s.elimination]);
  // בום: G2 מנחש, G1 לא מקיש (None) → מודח → G2 מנצח מיד
  await control(g2.id, 'next');
  await pollAll(Gp);
  check('gallery not in boom', Gp[3].lastVar.startsWith('wait_') && Gp[0].lastVar.startsWith('boom_') && Gp[1].lastVar.startsWith('boom_'));
  await Gp[1].press(1111);
  // "אין הקשה" מיידי (תקלה בקו) – לא מדיח
  await Gp[0].timeout();
  sc = await screen(g2.id);
  check('instant None in boom (line glitch) does not eliminate', sc.stage === 'boom' && !sc.boom.out.includes(gid1) && Gp[0].lastVar.startsWith('boom_'), sc.boom);
  await sleep(3600);
  const none = await Gp[0].timeout();
  sc = await screen(g2.id);
  check('None in boom = eliminated → remaining guesser wins', none.includes('הודחת') && sc.stage === 'chapter_end' && sc.chapter.winner_id === gid2 && sc.boom.out.includes(gid1) && sc.boom.target === 2221, [none, sc.boom]);
  s = await host(g2.id);
  check('boom bonus from settings', near(playerOf(s, gid2).evening_score, playerOf(s, gid2).chapter_score + 300) && near(playerOf(s, gid1).evening_score, playerOf(s, gid1).chapter_score), s.players);

  // איפוס
  await control(g2.id, 'reset');
  s = await host(g2.id);
  check('reset', s.game.status === 'draft' && s.players.length === 0 && s.responses.length === 0 && s.chapter === null && s.stage === 'idle');
  const del = await api('DELETE', `/api/players/${pA.id}/avatar`);
  check('avatar delete', del.status === 200 && del.data.avatar.url === null, del.data);
  const list = (await api('GET', '/api/games')).data;
  check('games list', list.length === 2 && list.find((x) => x.id === gid).boom_count === 2, list);
}

main()
  .catch((err) => { console.error(err); results.push({ name: 'exception: ' + err.message, ok: false }); })
  .finally(() => {
    let migOk = true;
    try {
      console.log(execFileSync(process.execPath, [path.join(__dirname, 'migration.js')], { encoding: 'utf8' }).trim());
    } catch (err) {
      migOk = false;
      console.log(String(err.stdout || '') + String(err.stderr || ''));
    }
    try { fs.rmSync(TMP, { recursive: true, force: true }); } catch { /* קבצים נעולים */ }
    const failed = results.filter((r) => !r.ok);
    console.log(`\n${results.length - failed.length}/${results.length} e2e checks passed${failed.length ? '; FAILED: ' + failed.map((f) => f.name).join(' | ') : ''}; migration ${migOk ? 'passed' : 'FAILED'}`);
    process.exit(failed.length || !migOk ? 1 : 0);
  });
