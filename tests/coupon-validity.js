// בדיקת תוקף קופונים: תאריך ושעה (datetime-local, שעון ישראל) לצד תאריך בלבד (יום שלם, תאימות לאחור),
// ופרטי התוקף של החבילה בבקשת רכישה בפנייה (valid_hours / period_days) – בשביל קופון שתוקפו לפי החבילה.
// מסד זמני ופורט 3983 – לא נוגע במסד האמיתי. הפעלה: node tests/coupon-validity.js
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const PORT = 3983;
const BASE = `http://127.0.0.1:${PORT}`;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'trivia-coupon-validity-'));
const ENV = {
  ...process.env, PORT: String(PORT), PASSWORD_POLICY: 'test', QUESTION_FLOW: 'off', DB_FILE: path.join(TMP, 't.db'), ADMIN_PASSWORD: 'pw', ADMIN_EMAIL: 'boss@test.local',
  CONTACT_EMAIL: 'support@test.local', SESSION_SECRET: 's', YEMOT_TOKEN: 'tok', YEMOT_QUIET: '1',
  PUBLIC_URL: 'http://app.test', BREVO_API_KEY: '', NODE_ENV: 'test', PAYMENT_PROVIDER: 'mock',
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, c, d) => { results.push({ name, ok: Boolean(c) }); console.log(`${c ? 'PASS' : 'FAIL'}  ${name}${c ? '' : '  →  ' + JSON.stringify(d).slice(0, 600)}`); };

// זמן בשעון ישראל (כמו שדה datetime-local אצל המנהלת) – בלי תלות באזור הזמן של תהליך הבדיקה
const IL = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
const ilParts = (ms) => Object.fromEntries(IL.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
const ilLocal = (ms, sep = 'T') => { const p = ilParts(ms); return `${p.year}-${p.month}-${p.day}${sep}${p.hour}:${p.minute}`; };
const ilDate = (ms) => { const p = ilParts(ms); return `${p.year}-${p.month}-${p.day}`; };
const MIN = 60 * 1000;
const DAY = 24 * 60 * MIN;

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

async function run() {
  const admin = new Client();
  const A = new Client();
  await admin.post('/api/login', { password: 'pw' });
  await A.post('/api/signup', { name: 'משפחת א', email: 'a@test.local', password: 'password1', accept: true });

  // חבילה רגילה לבדיקת המחיר עם קופון
  let r = await admin.post('/api/admin/products', {
    kind: 'event', name: 'אירוע לבדיקה', max_players: 50, price_agorot: 10000, valid_hours: 48, period_days: 30, active: true,
  });
  const prod = r.data;
  check('product created', prod && prod.id, r);

  const now = Date.now();
  const mk = async (code, extra) => admin.post('/api/admin/coupons', { code, kind: 'percent', value: 10, product_ids: [], max_uses: null, per_account: 0, ...extra });
  const quote = (code) => A.post('/api/billing/quote', { product_id: prod.id, coupon: code });

  // תאריך ושעה בעתיד הקרוב (30 דקות): אם השרת היה קורא את זה כ-UTC, בישראל הקופון כבר היה פג
  const soon = ilLocal(now + 30 * MIN);
  r = await mk('SOON30', { valid_until: soon });
  check('datetime valid_until accepted and stored as sent', r.status === 201 && r.data.valid_until === soon, r);
  r = await quote('SOON30');
  check('future datetime → coupon ok', r.data.coupon_ok === true && r.data.discount === 1000, r.data);

  // תאריך ושעה שעברו לפני 30 דקות (כ-UTC זה היה עוד בעתיד)
  r = await mk('PAST30', { valid_until: ilLocal(now - 30 * MIN) });
  check('past datetime accepted by admin', r.status === 201, r);
  r = await quote('PAST30');
  check('past datetime → "תוקף הקופון פג"', r.data.coupon_ok === false && r.data.message === 'תוקף הקופון פג', r.data);

  // 48 שעות מעכשיו (כמו קופון מבקשת רכישה) – עם רווח במקום T
  r = await mk('H48', { valid_until: ilLocal(now + 48 * 60 * MIN, ' ') });
  check('"YYYY-MM-DD HH:MM" accepted', r.status === 201, r);
  r = await quote('H48');
  check('48h coupon ok', r.data.coupon_ok === true, r.data);

  // valid_from בתאריך ושעה בעתיד
  r = await mk('LATER', { valid_from: ilLocal(now + 2 * 60 * MIN), valid_until: ilLocal(now + 5 * 60 * MIN) });
  check('datetime range accepted', r.status === 201, r);
  r = await quote('LATER');
  check('future datetime valid_from → not yet valid', r.data.coupon_ok === false && r.data.message === 'הקופון עדיין אינו בתוקף', r.data);
  r = await mk('BADRANGE', { valid_from: ilLocal(now + 5 * 60 * MIN), valid_until: ilLocal(now + 2 * 60 * MIN) });
  check('datetime until before from rejected', r.status === 400, r);
  r = await mk('BADDATE', { valid_until: 'מחר בבוקר' });
  check('garbage date rejected', r.status === 400, r);

  // תאימות לאחור: תאריך בלבד = עד סוף היום
  r = await mk('TODAYONLY', { valid_until: ilDate(now) });
  check('date-only (today) stored as-is', r.status === 201 && r.data.valid_until === ilDate(now), r);
  r = await quote('TODAYONLY');
  check('date-only today → ok until end of day', r.data.coupon_ok === true, r.data);
  r = await mk('YESTERDAY', { valid_until: ilDate(now - DAY) });
  r = await quote('YESTERDAY');
  check('date-only yesterday → expired', r.data.coupon_ok === false && r.data.message === 'תוקף הקופון פג', r.data);

  const list = (await admin.get('/api/admin/coupons')).data;
  const soonRow = Array.isArray(list) && list.find((c) => c.code === 'SOON30');
  check('admin list keeps datetime value', soonRow && soonRow.valid_until === soon, soonRow);

  // בקשת רכישה בהעברה: הפנייה כוללת את תוקף החבילה, ואחרי קישור הקופון – גם את תוקף הקופון
  r = await admin.post('/api/admin/products', {
    kind: 'event', name: 'אירוע בהעברה', max_players: 50, price_agorot: 15000, valid_hours: 36, period_days: 30, active: true, coupon_only: true,
  });
  const tprod = r.data;
  r = await A.post('/api/tickets', { product_id: tprod.id, players: 40 });
  const t = r.data.ticket;
  check('request ticket created', r.status === 201 && t && t.request, r.data);
  r = await admin.get(`/api/admin/tickets/${t.id}`);
  const req = r.data.ticket && r.data.ticket.request;
  check('ticket request includes valid_hours / period_days', req && req.valid_hours === 36 && req.period_days === 30, req);
  const until = ilLocal(now + 36 * 60 * MIN);
  r = await admin.post('/api/admin/coupons', {
    code: '', kind: 'free', value: 0, product_ids: [tprod.id], allowed_emails: 'a@test.local', max_uses: 1, per_account: 1, max_players: 40, valid_until: until,
  });
  const c = r.data;
  check('ticket coupon with datetime validity created', r.status === 201 && c.valid_until === until, r);
  r = await admin.post(`/api/admin/tickets/${t.id}/coupon`, { coupon_id: c.id });
  check('ticket request shows coupon_valid_until', r.data.ticket && r.data.ticket.request.coupon_valid_until === until, r.data);
  r = await A.post('/api/billing/quote', { product_id: tprod.id, coupon: c.code });
  check('customer quote with ticket coupon: free', r.data.coupon_ok === true && r.data.total === 0 && !r.data.transfer_only, r.data);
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
    console.log(`\n${results.length - failed.length}/${results.length} coupon-validity checks passed`);
    await sleep(300);
    try { fs.rmSync(TMP, { recursive: true, force: true }); } catch { /* קובץ נעול */ }
    process.exit(failed.length ? 1 : 0);
  }
})();
