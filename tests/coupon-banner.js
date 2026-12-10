// פס "יש לך קופון" באזור האישי: /api/me מחזיר active_coupon לזכאות בתוקף שהתקבלה בקוד קופון
// (כרטיס שלא הופעל – תוקף הקופון / שעות מההפעלה; כרטיס שהופעל ומנוי – רגע הסיום), ו-null בלי קופון.
// מסד זמני ופורט 3982 – לא נוגע במסד האמיתי. הפעלה: node tests/coupon-banner.js
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const PORT = 3982;
const BASE = `http://127.0.0.1:${PORT}`;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'trivia-coupon-banner-'));
const ENV = {
  ...process.env, PORT: String(PORT), PASSWORD_POLICY: 'test', QUESTION_FLOW: 'off', DB_FILE: path.join(TMP, 't.db'), ADMIN_PASSWORD: 'pw', ADMIN_EMAIL: 'boss@test.local',
  CONTACT_EMAIL: 'support@test.local', SESSION_SECRET: 's', YEMOT_TOKEN: 'tok', YEMOT_QUIET: '1',
  PUBLIC_URL: 'http://app.test', BREVO_API_KEY: '', NODE_ENV: 'test', PAYMENT_PROVIDER: 'mock',
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, c, d) => { results.push({ name, ok: Boolean(c) }); console.log(`${c ? 'PASS' : 'FAIL'}  ${name}${c ? '' : '  →  ' + JSON.stringify(d).slice(0, 600)}`); };

class Client {
  constructor() { this.cookie = ''; }
  async api(method, url, body) {
    const res = await fetch(BASE + url, {
      method, body: body === undefined ? undefined : JSON.stringify(body),
      headers: { cookie: this.cookie, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
    });
    const set = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
    if (set.length) this.cookie = set.map((c) => c.split(';')[0]).join('; ');
    const text = await res.text();
    try { return { status: res.status, data: JSON.parse(text) }; } catch { return { status: res.status, data: text }; }
  }
  get(u) { return this.api('GET', u); }
  post(u, b = {}) { return this.api('POST', u, b); }
}

let child = null;
async function startServer() {
  child = spawn(process.execPath, ['server.js'], { cwd: ROOT, env: ENV, stdio: ['ignore', 'pipe', 'pipe'] });
  child.log = '';
  child.stdout.on('data', (d) => { child.log += d; });
  child.stderr.on('data', (d) => { child.log += d; });
  for (let i = 0; i < 50; i++) {
    try { if ((await fetch(BASE + '/api/health')).ok) return; } catch { /* עוד לא עלה */ }
    await sleep(200);
  }
  throw new Error('server did not start');
}

const choiceQ = (text) => ({ text, type: 'choice', options: [{ text: 'א', percent: 100 }, { text: 'ב', percent: 0 }] });
const HOUR = 60 * 60 * 1000;

async function run() {
  const admin = new Client();
  const A = new Client();
  const B = new Client();
  const C = new Client();
  await admin.post('/api/login', { password: 'pw' });
  await A.post('/api/signup', { name: 'משפחת א', email: 'a@test.local', password: 'Password1!', accept: true });
  await B.post('/api/signup', { name: 'משפחת ב', email: 'b@test.local', password: 'Password2!', accept: true });
  await C.post('/api/signup', { name: 'משפחת ג', email: 'c@test.local', password: 'Password3!', accept: true });

  let r = await A.get('/api/me');
  check('no coupon → active_coupon null, cannot start', r.data.active_coupon === null && r.data.can_start === false, r.data);
  r = await admin.get('/api/me');
  check('admin → no active_coupon', !r.data.active_coupon, r.data);

  const ev = (await admin.post('/api/admin/products', {
    kind: 'event', name: 'אירוע', max_players: 30, price_agorot: 9900, valid_hours: 48, period_days: 30, active: true,
  })).data;
  const sub = (await admin.post('/api/admin/products', {
    kind: 'subscription', name: 'מנוי', max_players: 40, price_agorot: 19900, valid_hours: 48, period_days: 30, active: true,
  })).data;
  check('products created', ev && ev.id && sub && sub.id, { ev, sub });

  r = await admin.post('/api/admin/coupons', { code: 'BANNER80', kind: 'free', product_ids: [ev.id], max_players: 80, valid_until: '2099-03-31' });
  check('coupon with max_players + valid_until created', r.status === 201 || r.status === 200, r.data);
  await admin.post('/api/admin/coupons', { code: 'NODATE', kind: 'free', product_ids: [ev.id] });
  await admin.post('/api/admin/coupons', { code: 'SUBFREE', kind: 'free', product_ids: [sub.id] });

  // A: כרטיס אירוע מקופון עם תאריך סיום – עוד לא הופעל
  r = await A.post('/api/billing/coupon', { coupon: 'BANNER80' });
  check('coupon offers', r.data.ok === true && r.data.offers.some((o) => o.product.id === ev.id), r.data);
  r = await A.post('/api/billing/checkout', { product_id: ev.id, coupon: 'BANNER80' });
  check('coupon redeemed', r.data.done === true, r.data);
  r = await A.get('/api/me');
  let ac = r.data.active_coupon;
  check('unused pass: until = coupon date, 80 players', r.data.can_start === true && ac && ac.code === 'BANNER80' && ac.max_players === 80
    && ac.until === '2099-03-31' && ac.until_kind === 'date' && ac.kind === 'event' && ac.started === false, r.data);
  r = await A.get('/api/billing');
  check('GET /api/billing entitlement has active_coupon', r.data.entitlement.active_coupon && r.data.entitlement.active_coupon.code === 'BANNER80', r.data.entitlement);

  // הפעלת משחק – הכרטיס נצרך: התוקף הוא 48 שעות מעכשיו
  const q = (await A.post('/api/questions', choiceQ('שאלה'))).data;
  const g = (await A.post('/api/games', { name: 'משחק', question_ids: [q.id] })).data;
  const t0 = Date.now();
  r = await A.post(`/api/games/${g.id}/start`);
  check('game started with the coupon pass', r.status === 200 && r.data.plan === 'event' && r.data.max_players === 80, r.data);
  r = await A.get('/api/me');
  ac = r.data.active_coupon;
  const u = ac && Date.parse(ac.until);
  check('started pass: until = start + 48h (datetime)', ac && ac.until_kind === 'datetime' && ac.started === true
    && Math.abs(u - (t0 + 48 * HOUR)) < 60 * 1000, r.data);

  // B: קופון בלי תאריך סיום → "בתוקף ל-48 שעות מתחילת המשחק"
  r = await B.post('/api/billing/checkout', { product_id: ev.id, coupon: 'NODATE' });
  check('B redeemed', r.data.done === true, r.data);
  ac = (await B.get('/api/me')).data.active_coupon;
  check('unused pass, coupon without date → hours', ac && ac.until_kind === 'hours' && ac.until === null && ac.valid_hours === 48 && ac.max_players === 30, ac);

  // B: מנוי מקופון – הכי הרבה משתתפים (40) גובר; התוקף = סוף המנוי
  r = await B.post('/api/billing/checkout', { product_id: sub.id, coupon: 'SUBFREE' });
  check('B subscription redeemed', r.data.done === true, r.data);
  ac = (await B.get('/api/me')).data.active_coupon;
  check('subscription: best (40 players), until = end of period', ac && ac.kind === 'subscription' && ac.max_players === 40
    && ac.until_kind === 'datetime' && Math.abs(Date.parse(ac.until) - (Date.now() + 30 * 24 * HOUR)) < 5 * 60 * 1000, ac);

  // C: זכאות שלא מקופון (מתן ידני) → אין פס קופון, אבל אפשר להפעיל
  const accC = (await C.get('/api/me')).data.account;
  await admin.post(`/api/admin/accounts/${accC.id}/grant`, { product_id: ev.id });
  r = await C.get('/api/me');
  check('non-coupon entitlement → active_coupon null, can start', r.data.active_coupon === null && r.data.can_start === true, r.data);
}

(async () => {
  try {
    await startServer();
    await run();
  } catch (err) {
    check('no exception', false, err.stack);
  } finally {
    if (child) child.kill();
    const failed = results.filter((r) => !r.ok);
    if (failed.length && child) console.log('---- server log ----\n' + child.log.slice(-3000));
    console.log(`\n${results.length - failed.length}/${results.length} coupon-banner checks passed`);
    await sleep(300);
    try { fs.rmSync(TMP, { recursive: true, force: true }); } catch { /* קובץ נעול */ }
    process.exit(failed.length ? 1 : 0);
  }
})();
