// מגבלת המשתתפים בלובי, קישורי איפוס ישנים, טפסים ענקיים ותשלום דמה בייצור
// הרצה: node tests/limits.js
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const PORT = 3967;
const BASE = `http://127.0.0.1:${PORT}`;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'trivia-limits-'));
const ENV = {
  ...process.env, PORT: String(PORT), DB_FILE: path.join(TMP, 't.db'), ADMIN_PASSWORD: 'admin-pass-for-tests-only-123', ADMIN_EMAIL: 'boss@test.local',
  SESSION_SECRET: 's', YEMOT_TOKEN: 'tok', YEMOT_QUIET: '1', PUBLIC_URL: 'http://app.test', BREVO_API_KEY: '', SITE_MODE: '',
  NODE_ENV: 'test', PAYMENT_PROVIDER: 'mock', PASSWORD_POLICY: '', QUESTION_FLOW: 'off',
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let bad = 0;
let total = 0;
const check = (name, c, d) => { total += 1; if (!c) bad += 1; console.log(`${c ? 'PASS' : 'FAIL'}  ${name}${c ? '' : '  →  ' + JSON.stringify(d).slice(0, 400)}`); };

class Client {
  cookie = '';
  async api(method, url, body) {
    const res = await fetch(BASE + url, {
      method, headers: { cookie: this.cookie, 'content-type': 'application/json', 'x-forwarded-proto': 'https' }, body: body === undefined ? undefined : JSON.stringify(body),
    });
    const set = res.headers.getSetCookie();
    if (set.length) this.cookie = set.map((c) => c.split(';')[0]).join('; ');
    const text = await res.text();
    try { return { status: res.status, data: JSON.parse(text) }; } catch { return { status: res.status, data: text }; }
  }
  get(u) { return this.api('GET', u); }
  post(u, b = {}) { return this.api('POST', u, b); }
  put(u, b) { return this.api('PUT', u, b); }
}

let child;
async function up(extra = {}) {
  child = spawn(process.execPath, ['server.js'], { cwd: ROOT, env: { ...ENV, ...extra }, stdio: ['ignore', 'pipe', 'pipe'] });
  child.stdout.on('data', () => {});
  child.stderr.on('data', () => {});
  for (let i = 0; i < 50; i++) {
    try { if ((await fetch(BASE + '/api/health')).ok) return; } catch { /* עוד לא עלה */ }
    await sleep(150);
  }
  throw new Error('server did not start');
}
const down = () => new Promise((r) => { child.once('exit', r); child.kill(); });

let calls = 0;
// שיחה שלמה: התקשרות והקשת הקוד. post – כמו שימות שולחת, כטופס
async function join(phone, code, post = false) {
  const base = [['ApiCallId', `c${++calls}`], ['ApiPhone', phone], ['token', 'tok']];
  const hit = async (p) => (post
    ? await fetch(BASE + '/yemot', { method: 'POST', body: new URLSearchParams([...base, ...p]) })
    : await fetch(`${BASE}/yemot?${new URLSearchParams([...base, ...p])}`)).text();
  const m = (await hit([])).match(/read=[^=]*=([^,]+),/);
  return hit(m ? [[m[1], String(code)]] : []);
}
const PW = 'Zq7!mkLp29-xw';
let users = 0;
async function user() {
  const c = new Client();
  c.email = `u${++users}@test.local`;
  await c.post('/api/signup', { name: 'לקוח', email: c.email, password: PW, accept: true });
  return c;
}
async function newGame(c) {
  const q = await c.post('/api/questions', { text: `שאלה ${Math.random()}`, type: 'choice', options: [{ text: 'א', percent: 100 }, { text: 'ב', percent: 0 }] });
  return (await c.post('/api/games', { name: 'משחק', question_ids: [q.data.id] })).data;
}

async function run() {
  await up();
  const admin = new Client();
  await admin.post('/api/login', { password: ENV.ADMIN_PASSWORD });
  await admin.put('/api/admin/settings', { trial_enabled: true, trial_players: 3 });

  // ---------- מגבלת המשתתפים ----------
  const a = await user();
  const g = await newGame(a);
  const full = (t) => t.includes('המשחק מלא');
  const lobby = [];
  for (let i = 0; i < 5; i++) lobby.push(await join(`052111000${i}`, g.join_code, i % 2 === 1));
  check('בלובי נכנסים רק עד מגבלת החבילה', lobby.map(full).join() === 'false,false,false,true,true', lobby);
  check('מי שכבר בפנים חוזר גם כשמלא', !full(await join('0521110000', g.join_code)));
  let r = await a.post(`/api/games/${g.id}/start`);
  check('ההפעלה עובדת כשהלובי במגבלה', r.status === 200 && r.data.players.length === 3, r);
  check('אחרי ההפעלה חדש נחסם', full(await join('0521110009', g.join_code)));

  const b = await user();
  const g2 = await newGame(b);
  for (let i = 0; i < 3; i++) await join(`052222000${i}`, g2.join_code);
  await admin.put('/api/admin/settings', { trial_enabled: true, trial_players: 2 });
  r = await b.post(`/api/games/${g2.id}/start`);
  check('החבילה קטנה ממספר השחקנים בלובי: לא מפעילים, ויש הסבר', r.status === 409 && /3 שחקנים.*עד 2/.test(r.data.error), r);
  check('המשחק נשאר טיוטה', (await b.get(`/api/games/${g2.id}`)).data.status === 'draft');

  const g3 = await newGame(admin);
  const adminLobby = [];
  for (let i = 0; i < 4; i++) adminLobby.push(full(await join(`052333000${i}`, g3.join_code)));
  check('במשחק של המנהלת אין מגבלה', !adminLobby.includes(true), adminLobby);

  // ---------- קישורי איפוס ----------
  const list = (await admin.get('/api/admin/accounts')).data;
  const id = (Array.isArray(list) ? list : list.items || list.rows).find((x) => x.email === a.email).id;
  const link = async () => JSON.stringify((await admin.post(`/api/admin/accounts/${id}/reset-link`)).data).match(/reset\/([0-9a-f]{64})/)[1];
  const [t1, t2] = [await link(), await link()];
  const anon = new Client();
  r = await anon.post('/api/reset', { token: t1, password: 'Nw8#qpLs55-aa' });
  check('קישור איפוס תקף עובד', r.status === 200, r);
  r = await anon.post('/api/reset', { token: t2, password: 'Nw8#qpLs55-bb' });
  check('אחרי האיפוס קישור ישן אחר מבוטל', r.status === 400, r);
  const t3 = await link();
  r = await admin.put(`/api/admin/accounts/${id}`, { email: 'new@test.local' });
  check('שינוי מייל נשמר', r.status === 200, r);
  r = await anon.post('/api/reset', { token: t3, password: 'Nw8#qpLs55-cc' });
  check('אחרי שינוי מייל הקישור הקודם מבוטל', r.status === 400, r);

  // ---------- טופס ענק ומקונן ----------
  const form = (size) => Array.from({ length: size }, (_, i) => `a[${i}][b]=1`).join('&');
  const t0 = Date.now();
  let res = await fetch(BASE + '/', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: form(20000) });
  check('טופס ענק נדחה מיד', res.status === 413 && Date.now() - t0 < 1500, { s: res.status, ms: Date.now() - t0 });
  const long = new URLSearchParams([['ApiCallId', 'long'], ['ApiPhone', '0524440000'], ['token', 'tok']]);
  for (let i = 0; i < 5000; i++) long.append(`v${i}`, '1');
  res = await fetch(BASE + '/yemot', { method: 'POST', body: long });
  check('שיחה ארוכה מימות (5,000 ערכים) עדיין נקלטת', res.status === 200, res.status);
  res = await fetch(BASE + '/yemot', { method: 'POST', body: new URLSearchParams({ ApiCallId: 'x', ApiPhone: '0524440001', token: 'no' }) });
  check('טוקן שגוי בטופס של ימות נדחה', res.status === 403, res.status);
  const prod = (await admin.get('/api/admin/products')).data.find((x) => x.kind === 'event');
  await admin.put(`/api/admin/products/${prod.id}`, { ...prod, active: true, coupon_only: false });
  await down();

  // ---------- תשלום דמה בייצור ----------
  await up({ NODE_ENV: 'production' });
  const p = await user();
  r = await p.post('/api/billing/checkout', { product_id: prod.id });
  check('בייצור אין תשלום דמה, גם אם המשתנה מוגדר', r.status === 503, r);
  r = await p.post('/api/billing/mock/1/confirm');
  check('אישור דמה חסום בייצור', r.status === 404 || r.status === 403, r);
  r = await p.post('/api/billing/webhook/constructor');
  check('ספק תשלום לא מוכר: 404', r.status === 404, r);
  await down();
}

run().catch((e) => { bad += 1; console.error(e); }).finally(() => {
  child?.kill();
  fs.rmSync(TMP, { recursive: true, force: true });
  console.log(`${total - bad}/${total} עברו`);
  process.exit(bad ? 1 : 0);
});
