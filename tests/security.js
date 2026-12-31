// בדיקות אבטחה: התיקונים מדוח האבטחה (2026-12-09) – העלאת קבצים, עקיפת תשלום ב-restart, הגבלת ניסיונות,
// מדיניות סיסמאות, כותרות אבטחה ודליפות מידע.
// מסד זמני ופורט 4012 – לא נוגע במסד האמיתי. בלי PASSWORD_POLICY=test – כלל הסיסמאות האמיתי
// הפעלה: node tests/security.js
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const PORT = 4012;
const BASE = `http://127.0.0.1:${PORT}`;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'trivia-sec-'));
const ADMIN_PW = 'admin-pass-for-tests-only-123';
const ENV = {
  ...process.env, PORT: String(PORT), DB_FILE: path.join(TMP, 't.db'), ADMIN_PASSWORD: ADMIN_PW, ADMIN_EMAIL: 'boss@test.local',
  SESSION_SECRET: 's', YEMOT_TOKEN: 'tok', YEMOT_QUIET: '1', PUBLIC_URL: 'http://app.test', BREVO_API_KEY: '',
  NODE_ENV: 'test', PAYMENT_PROVIDER: 'mock', PASSWORD_POLICY: '', QUESTION_FLOW: 'off',
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, c, d) => { results.push({ name, ok: Boolean(c) }); console.log(`${c ? 'PASS' : 'FAIL'}  ${name}${c ? '' : '  →  ' + JSON.stringify(d).slice(0, 600)}`); };

class Client {
  constructor() { this.cookie = ''; }
  async raw(method, url, { body, form } = {}) {
    const opts = { method, headers: { cookie: this.cookie } };
    if (form) opts.body = form;
    else if (body !== undefined) { opts.body = JSON.stringify(body); opts.headers['content-type'] = 'application/json'; }
    const res = await fetch(BASE + url, opts);
    const set = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
    if (set.length) this.cookie = set.map((c) => c.split(';')[0]).join('; ');
    return res;
  }
  async api(method, url, body, form) {
    const res = await this.raw(method, url, { body, form });
    const text = await res.text();
    try { return { status: res.status, data: JSON.parse(text), headers: res.headers }; } catch { return { status: res.status, data: text, headers: res.headers }; }
  }
  get(u) { return this.api('GET', u); }
  post(u, b = {}) { return this.api('POST', u, b); }
  upload(u, content, type, name) {
    const fd = new FormData();
    fd.append('file', new Blob([content], { type }), name);
    return this.api('POST', u, undefined, fd);
  }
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

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const HTML = Buffer.from('<!DOCTYPE html><html><body><script>console.log("x")</script></body></html>');
const SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>console.log("x")</script></svg>');
const choiceQ = (text) => ({ text, type: 'choice', options: [{ text: 'א', percent: 100 }, { text: 'ב', percent: 0 }] });

async function run() {
  const A = new Client();
  const anon = new Client();

  // ---------- ממצא 6: מדיניות סיסמאות ----------
  let r = await A.post('/api/signup', { name: 'א', email: 'a@test.local', password: 'abcd', accept: true });
  check('F6: 4-char password rejected on signup', r.status === 400, r);
  r = await A.post('/api/signup', { name: 'א', email: 'a@test.local', password: 'Tr33-La', accept: true });
  check('F6: 7-char password rejected', r.status === 400, r);
  r = await A.post('/api/signup', { name: 'א', email: 'a@test.local', password: '1234567890', accept: true });
  check('F6: common password (10 chars) rejected', r.status === 400, r);
  r = await A.post('/api/signup', { name: 'א', email: 'a@test.local', password: 'password1', accept: true });
  check('F6: common password (9 chars) rejected', r.status === 400, r);
  r = await new Client().post('/api/signup', { name: 'ב', email: 'b@test.local', password: 'Tr33-Lam', accept: true });
  check('F6: 8-char password accepted', r.status === 200, r);
  r = await A.post('/api/signup', { name: 'א', email: 'a@test.local', password: 'Tree-Lamp-Cloud-42', accept: true });
  check('F6: strong password accepted', r.status === 200, r);

  // ---------- ממצא 1: העלאת קבצים ----------
  r = await A.upload('/api/questions/media', HTML, 'image/png', 'x.html');
  check('F1: HTML labelled image/png named x.html → rejected', r.status === 400, r);
  r = await A.upload('/api/questions/media', SVG, 'image/svg+xml', 'x.svg');
  check('F1: SVG with script → rejected', r.status === 400, r);
  r = await A.upload('/api/questions/media', HTML, 'image/png', 'x.png');
  check('F1: HTML disguised as .png → rejected', r.status === 400, r);
  r = await A.upload('/api/questions/media', PNG, 'text/html', 'evil.html');
  check('F1: real PNG named .html → saved as .png (extension from content)', r.status === 200 && /^[a-f0-9]{24}\.png$/.test(r.data.file) && r.data.kind === 'image', r);
  const media = await anon.raw('GET', '/media/' + r.data.file);
  check('F1: /media served with nosniff', media.headers.get('x-content-type-options') === 'nosniff');
  check('F1: /media served with sandbox CSP', /sandbox/.test(media.headers.get('content-security-policy') || ''), media.headers.get('content-security-policy'));
  check('F1: /media content-type is image/png', media.headers.get('content-type') === 'image/png', media.headers.get('content-type'));
  check('F1: temp upload folder is empty (rejected files removed)', fs.readdirSync(path.join(TMP, 'media-tmp')).length === 0);

  // קובץ HTML שכבר נמצא בתיקייה (מלפני התיקון) – לא מוגש, ובהפעלה הבאה מועבר להסגר
  fs.writeFileSync(path.join(TMP, 'media', '6c46d9a8224281e6d8a29dd4.html'), HTML);
  fs.writeFileSync(path.join(TMP, 'media', '846d765105f1627dba438173.png'), HTML);
  r = await anon.raw('GET', '/media/6c46d9a8224281e6d8a29dd4.html');
  check('F1: existing .html in /media is not served', r.status === 404, r.status);

  // אייקון שחקן: HTML שהוצהר כתמונה – נדחה (רישום שחקן מראש – למנהלת)
  const admin = new Client();
  await admin.post('/api/login', { password: ADMIN_PW });
  const pl = await admin.post('/api/players', { phone: '0501234567', name: 'שחקן' });
  check('setup: player created', pl.status === 201, pl);
  {
    r = await admin.upload(`/api/players/${pl.data.id}/avatar`, HTML, 'image/png', 'a.png');
    check('F1: avatar upload with HTML content → rejected', r.status === 400, r);
    r = await admin.upload(`/api/players/${pl.data.id}/avatar`, fs.readFileSync(path.join(ROOT, 'client', 'public', 'favicon-32.png')), 'image/jpeg', 'a.jpg');
    check('F1: real PNG avatar (labelled jpeg) accepted with .png extension', r.status === 200 && /\.png$/.test(r.data.avatar && r.data.avatar.url || ''), r);
  }

  // ---------- ממצא 2: עקיפת תשלום ----------
  const q = (await A.post('/api/questions', choiceQ('שאלה'))).data;
  const g = (await A.post('/api/games', { name: 'משחק נעול', question_ids: [q.id] })).data;
  check('F2: new game is locked draft', g.locked === true && g.status === 'draft', g);
  for (const action of ['start', 'restart', 'auto', 'resume', 'leaderboard', 'avatars', 'next', 'back', 'end', 'chapter']) {
    r = await A.post(`/api/games/${g.id}/${action}`, { on: true, show: true });
    check(`F2: ${action} on locked game → 402`, r.status === 402 && r.data.need_purchase === true, r);
  }
  r = await A.get(`/api/games/${g.id}`);
  check('F2: game still draft + locked + no join code', r.data.status === 'draft' && r.data.locked === true && r.data.join_code === null, r.data);

  // ---------- כל נתיבי ה-API: זר ולקוח לא מגיעים לניהול, ולקוח לא מגיע למשחק של לקוח אחר ----------
  {
    const routesOf = (file) => [...fs.readFileSync(path.join(ROOT, 'routes', file), 'utf8').matchAll(/router\.(get|post|put|delete)\('([^']+)'/g)].map((m) => [m[1].toUpperCase(), m[2]]);
    const B = new Client();
    await B.post('/api/signup', { name: 'ב2', email: 'b2@test.local', password: 'Tree-Lamp-Cloud-77', accept: true });
    const leaks = [];
    const probe = async (c, who, [m, p], base, ok) => {
      const u = base + p.replace(/:runId|:fileId|:qid/g, '1').replace(':id', String(g.id));
      const res = await c.api(m, u, m === 'GET' ? undefined : {});
      if (!ok.includes(res.status)) leaks.push([who, m, u, res.status]);
    };
    const adminRoutes = routesOf('admin.js');
    for (const r2 of adminRoutes) { await probe(anon, 'anon', r2, '/api/admin', [401]); await probe(B, 'customer', r2, '/api/admin', [403]); }
    let n = adminRoutes.length;
    for (const f of ['games', 'questions', 'players', 'ideas', 'tickets']) {
      for (const r2 of routesOf(`${f}.js`)) { n++; await probe(anon, 'anon', r2, `/api/${f}`, [401]); }
    }
    const own = routesOf('games.js').filter(([, p]) => p.startsWith('/:id'));
    for (const r2 of own) await probe(B, 'other customer', r2, '/api/games', [403, 404]);
    check(`access: ${n} API routes closed to strangers, ${adminRoutes.length} admin routes closed to customers, ${own.length} game routes closed to other customers`, n > 100 && own.length > 15 && !leaks.length, leaks);
    r = await A.get(`/api/games/${g.id}`);
    check('access: the owner still sees the game', r.status === 200 && r.data.id === g.id, r);
  }

  // ---------- ממצא 3: הגבלת סיסמת המנהלת ----------
  const atk = new Client();
  const codes = [];
  for (let i = 0; i < 7; i++) codes.push((await atk.post('/api/login', { password: 'guess' + i })).status);
  check('F3: admin password – 5 failures then 429', codes.slice(0, 5).every((c) => c === 401) && codes.slice(5).every((c) => c === 429), codes);
  r = await atk.post('/api/login', { password: ADMIN_PW });
  check('F3: correct admin password also blocked while locked', r.status === 429, r.status);

  // ---------- ממצא 4: הגבלה לפי IP ולא רק לפי מייל ----------
  // (הבקשות כולן מאותו IP; ה-IP כבר צבר 5 כשלונות מהבדיקה הקודמת)
  const spray = [];
  for (let i = 0; i < 18; i++) spray.push((await atk.post('/api/login', { email: `u${i}@test.local`, password: 'Summer2026!' })).status);
  check('F4: password spraying across many emails is blocked per IP', spray.includes(429), spray);

  // ---------- ממצא 7: שחזור סיסמה ----------
  const fresh = new Client();
  for (let i = 0; i < 5; i++) await fresh.post('/api/forgot', { email: 'a@test.local' });
  await sleep(300);
  const sent = child.log.split('\n').filter((l) => l.includes('[mail]') && l.includes('to=a@test.local')).length;
  check('F7: at most 3 reset emails per hour per address', sent <= 3, sent);
  const resets = [];
  for (let i = 0; i < 12; i++) resets.push((await fresh.post('/api/reset', { token: 'x'.repeat(64), password: 'Tree-Lamp-Cloud-43' })).status);
  check('F7: bogus reset tokens are rate limited', resets.includes(429), resets);

  // ---------- ממצא 8: כותרות אבטחה ----------
  const home = await anon.raw('GET', '/api/public/config');
  check('F8: no X-Powered-By', !home.headers.get('x-powered-by'), home.headers.get('x-powered-by'));
  const csp = home.headers.get('content-security-policy') || '';
  check('F8: CSP with frame-ancestors none', /frame-ancestors 'none'/.test(csp) && /script-src 'self'/.test(csp), csp);
  check('F8: X-Frame-Options DENY', home.headers.get('x-frame-options') === 'DENY');
  check('F8: nosniff + Referrer-Policy', home.headers.get('x-content-type-options') === 'nosniff' && home.headers.get('referrer-policy') === 'strict-origin-when-cross-origin');
  // ההדמיה של המסך בדף הבית (iframe) – מותר להטמיע רק באותו אתר. דף בית, מסך אמיתי וכל השאר – בשום מקום
  const reel = await anon.raw('GET', '/screen/reel');
  const reelCsp = reel.headers.get('content-security-policy') || '';
  check('F8: /screen/reel framable only by the site itself', /frame-ancestors 'self'/.test(reelCsp) && !/frame-ancestors 'none'/.test(reelCsp) && reel.headers.get('x-frame-options') === 'SAMEORIGIN', reelCsp);
  for (const p of ['/', '/screen/demo', `/screen/${g.id}`, '/screen/reel/x']) {
    const r2 = await anon.raw('GET', p);
    check(`F8: ${p} not framable`, /frame-ancestors 'none'/.test(r2.headers.get('content-security-policy') || '') && r2.headers.get('x-frame-options') === 'DENY');
  }

  // ---------- ממצא 10: דליפות מידע ----------
  r = await anon.get('/api/health');
  check('F10: /api/health returns only ok', JSON.stringify(r.data) === '{"ok":true}', r.data);
  const missing = await anon.get('/api/screen/999999');
  const exists = await anon.get(`/api/screen/${g.id}`);
  check('F10: screen – existing game without key looks exactly like missing game', missing.status === 404 && exists.status === 404
    && JSON.stringify(missing.data) === JSON.stringify(exists.data), [missing, exists]);
  r = await anon.raw('GET', '/%E0%A4%A');
  check('F10: malformed URL → 400', r.status === 400, r.status);

  // ---------- הפעלה מחדש: קבצים שאינם מדיה עוברים להסגר ----------
  child.kill();
  await sleep(500);
  await startServer();
  const left = fs.readdirSync(path.join(TMP, 'media'));
  check('F1: non-media files moved to quarantine on startup', !left.includes('6c46d9a8224281e6d8a29dd4.html') && !left.includes('846d765105f1627dba438173.png')
    && fs.existsSync(path.join(TMP, 'quarantine', 'media', '6c46d9a8224281e6d8a29dd4.html')), left);
  check('F1: real media files are kept', left.some((f) => f.endsWith('.png')), left);
}

(async () => {
  let code = 0;
  try {
    await startServer();
    await run();
  } catch (err) {
    console.error(err);
    if (child) console.error(child.log.slice(-3000));
    code = 1;
  } finally {
    if (child) child.kill();
  }
  const failed = results.filter((x) => !x.ok).length;
  console.log(`\n${results.length - failed}/${results.length} security checks passed`);
  await sleep(300);
  try { fs.rmSync(TMP, { recursive: true, force: true }); } catch { /* קובץ נעול */ }
  process.exit(code || (failed ? 1 : 0));
})();
