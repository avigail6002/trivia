// בדיקת: יומן הכניסות, כניסה / הרשמה עם Google (מול שרת Google מדומה), תשלום ידני עם אסמכתא וקישור למשחק,
// ורשימת המשחקים לפי אופן התשלום. מסד זמני ופורטים 3995 / 3996 – לא נוגע במסד האמיתי
// הפעלה: node tests/auth-payments.js
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { spawn } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const PORT = 3995;
const GPORT = 3996;
const BASE = `http://127.0.0.1:${PORT}`;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'trivia-authpay-'));
const ENV = {
  ...process.env, PORT: String(PORT), PASSWORD_POLICY: 'test', QUESTION_FLOW: 'off', DB_FILE: path.join(TMP, 't.db'), ADMIN_PASSWORD: 'pw', ADMIN_EMAIL: 'boss@test.local',
  CONTACT_EMAIL: 'support@test.local', SESSION_SECRET: 's', YEMOT_TOKEN: 'tok', YEMOT_QUIET: '1',
  PUBLIC_URL: BASE, BREVO_API_KEY: '', NODE_ENV: 'test', PAYMENT_PROVIDER: 'mock',
  GOOGLE_CLIENT_ID: 'test-client', GOOGLE_CLIENT_SECRET: 'test-secret', GOOGLE_TOKEN_URL: `http://127.0.0.1:${GPORT}/token`,
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, c, d) => { results.push({ name, ok: Boolean(c) }); console.log(`${c ? 'PASS' : 'FAIL'}  ${name}${c ? '' : '  →  ' + JSON.stringify(d).slice(0, 600)}`); };

class Client {
  constructor() { this.cookie = ''; }
  keep(res) {
    const set = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
    if (set.length) this.cookie = set.map((c) => c.split(';')[0]).join('; ');
  }
  async api(method, url, body) {
    const opts = { method, headers: { cookie: this.cookie } };
    if (body instanceof FormData) opts.body = body;
    else if (body !== undefined) { opts.body = JSON.stringify(body); opts.headers['content-type'] = 'application/json'; }
    const res = await fetch(BASE + url, opts);
    this.keep(res);
    const text = await res.text();
    try { return { status: res.status, data: JSON.parse(text), headers: res.headers }; } catch { return { status: res.status, data: text, headers: res.headers }; }
  }
  get(u) { return this.api('GET', u); }
  post(u, b = {}) { return this.api('POST', u, b); }
  // בקשה בלי מעקב אחרי הפניות (לזרימת Google)
  async raw(url) {
    const res = await fetch(url.startsWith('http') ? url : BASE + url, { headers: { cookie: this.cookie }, redirect: 'manual' });
    this.keep(res);
    return { status: res.status, location: res.headers.get('location') || '' };
  }
}

// ---------- שרת Google מדומה: מחזיר id_token לפי הקוד ----------
const PROFILES = {
  newuser: { sub: 'g-111', email: 'new@gmail.test', email_verified: true, name: 'משפחת גוגל' },
  linkA: { sub: 'g-222', email: 'a@test.local', email_verified: true, name: 'A' },
  early: { sub: 'g-555', email: 'early@test.local', email_verified: true },
  unverified: { sub: 'g-333', email: 'x@gmail.test', email_verified: false },
  admin: { sub: 'g-444', email: 'boss@test.local', email_verified: true },
};
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const fakeGoogle = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => { body += c; });
  req.on('end', () => {
    const p = new URLSearchParams(body);
    const prof = PROFILES[p.get('code')];
    const okClient = p.get('client_id') === 'test-client' && p.get('client_secret') === 'test-secret'
      && p.get('redirect_uri') === `${BASE}/api/auth/google/callback`;
    if (!prof || !okClient) { res.writeHead(400, { 'content-type': 'application/json' }); return res.end('{"error":"invalid_grant"}'); }
    const token = `${b64({ alg: 'RS256' })}.${b64({ iss: 'https://accounts.google.com', aud: 'test-client', exp: Math.floor(Date.now() / 1000) + 600, ...prof })}.sig`;
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ id_token: token, access_token: 'x' }));
  });
});

let child = null;
async function startServer() {
  await new Promise((r) => fakeGoogle.listen(GPORT, '127.0.0.1', r));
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

// כניסה מלאה עם Google: start → (Google) → callback עם הקוד
async function googleLogin(c, code, next) {
  const start = await c.raw(`/api/auth/google/start${next ? `?next=${encodeURIComponent(next)}` : ''}`);
  const state = new URL(start.location).searchParams.get('state');
  return c.raw(`/api/auth/google/callback?${new URLSearchParams({ code, state })}`);
}

const choiceQ = (text) => ({ text, type: 'choice', options: [{ text: 'א', percent: 100 }, { text: 'ב', percent: 0 }] });
const PNG = Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000', 'hex');

async function run() {
  const admin = new Client();
  const A = new Client();
  const B = new Client();
  const X = new Client();
  await admin.post('/api/login', { password: 'pw' });

  // ---------- יומן כניסות והרשמות ----------
  let r = await X.post('/api/signup', { name: 'x', email: 'not-an-email', password: 'password1', accept: true });
  check('signup invalid → 400', r.status === 400);
  await A.post('/api/signup', { name: 'משפחת א', email: 'a@test.local', password: 'password1', accept: true });
  await B.post('/api/signup', { name: 'משפחת ב', email: 'b@test.local', password: 'password2', accept: true });
  r = await X.post('/api/signup', { name: 'שוב', email: 'a@test.local', password: 'password1', accept: true });
  check('signup duplicate → 409', r.status === 409);
  await X.post('/api/login', { email: 'a@test.local', password: 'wrong-pass' });
  await X.post('/api/login', { email: 'ghost@test.local', password: 'whatever1' });
  await X.post('/api/login', { email: 'a@test.local', password: 'password1' });
  await X.post('/api/logout');
  await X.post('/api/forgot', { email: 'b@test.local' });

  r = await admin.get('/api/admin/auth-events?ok=0');
  const reasons = r.data.items.map((e) => `${e.kind}:${e.reason.split(':')[0]}`);
  check('auth log: failures with reasons', ['signup:invalid', 'signup:exists', 'login:bad_password', 'login:no_account'].every((x) => reasons.includes(x)), reasons);
  check('auth log: no passwords stored', !JSON.stringify(r.data).includes('wrong-pass') && !JSON.stringify(r.data).includes('whatever1'));
  r = await admin.get('/api/admin/auth-events?ok=1');
  const okKinds = r.data.items.map((e) => e.kind);
  check('auth log: successes (signup, login, logout, forgot)', ['signup', 'login', 'logout', 'forgot'].every((k) => okKinds.includes(k)), okKinds);
  check('auth log: user agent + ip recorded', r.data.items.every((e) => e.ip && e.user_agent !== undefined));
  r = await admin.get('/api/admin/auth-events?q=ghost@');
  check('auth log: search by email', r.data.total === 1 && r.data.items[0].reason === 'no_account', r.data);
  r = await admin.get('/api/admin/auth-events?kind=signup&ok=0');
  check('auth log: kind + result filter', r.data.total === 2, r.data.total);
  r = await admin.get('/api/admin/stats');
  check('dashboard: auth summary (24h)', r.data.auth.failed_logins >= 2 && r.data.auth.signups === 2, r.data.auth);
  check('auth log is admin-only', (await A.get('/api/admin/auth-events')).status === 403);

  // ---------- Google ----------
  check('providers: google on', (await X.get('/api/auth/providers')).data.google === true);
  const G = new Client();
  let s = await G.raw('/api/auth/google/start?next=/admin/games');
  const loc = new URL(s.location);
  check('google start → redirect to Google with state', s.status === 302 && loc.host === 'accounts.google.com'
    && loc.searchParams.get('client_id') === 'test-client' && loc.searchParams.get('state').length >= 32
    && loc.searchParams.get('redirect_uri') === `${BASE}/api/auth/google/callback`, s.location);
  s = await G.raw(`/api/auth/google/callback?code=newuser&state=forged`);
  check('google callback: wrong state → back to login', s.status === 302 && s.location === '/login?google=expired', s);
  s = await googleLogin(G, 'newuser', '/admin/games');
  check('google: new user → account created, back to next', s.status === 302 && s.location === '/admin/games', s);
  r = await G.get('/api/me');
  check('google: logged in, signup_method google, no password', r.data.account && r.data.account.email === 'new@gmail.test'
    && r.data.account.signup_method === 'google' && r.data.account.has_password === false, r.data.account);
  r = await X.post('/api/login', { email: 'new@gmail.test', password: 'anything1' });
  check('google-only account: password login fails', r.status === 401);
  const G2 = new Client();
  s = await googleLogin(G2, 'newuser');
  r = await G2.get('/api/me');
  check('google: second login → same account', s.location === '/admin' && r.data.account.email === 'new@gmail.test', r.data);
  const A2 = new Client();
  s = await googleLogin(A2, 'linkA');
  r = await A2.get('/api/me');
  const accA = r.data.account;
  check('google: existing email → linked to the password account', accA && accA.email === 'a@test.local' && accA.google === true
    && accA.signup_method === 'password', accA);
  A.cookie = A2.cookie;   // החיבור הישן של A נסגר בקישור (ראו למטה) – ממשיכים מהחיבור של Google
  // המייל לא אומת בהרשמה עם סיסמה: הקישור ל-Google מבטל את הסיסמה הישנה ואת החיבורים הפתוחים (הגנה מהרשמה מוקדמת של זר)
  check('google link: old password cleared', accA && accA.has_password === false, accA);
  r = await new Client().post('/api/login', { email: 'a@test.local', password: 'good-pass-1' });
  check('google link: old password no longer works', r.status === 401, r.status);
  const early = new Client();
  await early.post('/api/signup', { email: 'early@test.local', name: 'E', phone: '0501234567', password: 'good-pass-9', accept: true });
  check('google link: the early session was open', (await early.get('/api/me')).data.account);
  const owner = new Client();
  await googleLogin(owner, 'early');
  check('google link: the early session is closed, the owner is in', !(await early.get('/api/me')).data.account
    && (await owner.get('/api/me')).data.account);
  s = await googleLogin(new Client(), 'unverified');
  check('google: unverified email refused', s.location === '/login?google=unverified', s);
  s = await googleLogin(new Client(), 'admin');
  check('google: admin account refused', s.location === '/login?google=admin', s);
  s = await new Client().raw('/api/auth/google/start?next=//evil.example');
  check('google: next must be a local path', s.status === 302);
  r = await admin.get('/api/admin/auth-events?kind=google');
  const gReasons = r.data.items.map((e) => `${e.ok ? 'ok' : 'fail'}:${e.reason}`);
  check('auth log: google events', ['ok:new_account', 'ok:linked', 'fail:google_unverified', 'fail:admin_google', 'fail:google_state'].every((x) => gReasons.includes(x)), gReasons);
  r = await admin.get('/api/admin/accounts');
  const byEmail = Object.fromEntries(r.data.map((a) => [a.email, a]));
  check('customers list: signup method', byEmail['new@gmail.test'].signup_method === 'google' && byEmail['b@test.local'].signup_method === 'password'
    && byEmail['a@test.local'].google === 1, r.data.map((a) => [a.email, a.signup_method, a.google]));
  r = await admin.get(`/api/admin/accounts/${accA.id}`);
  check('customer detail: recent logins', r.data.auth_events.length >= 3 && r.data.auth_events.every((e) => e.account_id === accA.id), r.data.auth_events.length);

  // ---------- תשלום ידני וקישור למשחק ----------
  const q = (await A.post('/api/questions', choiceQ('שאלה'))).data;
  const g = (await A.post('/api/games', { name: 'משחק א', question_ids: [q.id] })).data;
  const qb = (await B.post('/api/questions', choiceQ('שאלה ב'))).data;
  const gb = (await B.post('/api/games', { name: 'משחק ב', question_ids: [qb.id] })).data;
  check('before payment: game locked', g.locked === true);
  const products = (await admin.get('/api/admin/products')).data;
  const small = products.find((p) => p.kind === 'event' && p.max_players === 30);
  const form = (fields, file) => {
    const fd = new FormData();
    for (const [k, v] of Object.entries(fields)) fd.append(k, String(v));
    if (file) fd.append('receipt', new Blob([file.data], { type: file.type }), file.name);
    return fd;
  };
  r = await admin.post('/api/admin/purchases/manual', form({ account_id: accA.id, product_id: small.id, amount: '69', pay_method: 'transfer' }));
  check('manual transfer without reference or receipt → 400', r.status === 400 && /אסמכתא/.test(r.data.error), r.data);
  r = await admin.post('/api/admin/purchases/manual', form({ account_id: accA.id, product_id: small.id, amount: '69', pay_method: 'transfer', ref: 'TR-1' },
    { data: Buffer.from('not really a png'), type: 'image/png', name: 'x.png' }));
  check('manual: fake image rejected', r.status === 400, r.data);
  r = await admin.post('/api/admin/purchases/manual', form({ account_id: accA.id, product_id: small.id, amount: '69', pay_method: 'transfer', ref: 'TR-1', game_id: gb.id }));
  check('manual: game of another customer → 400', r.status === 400 && /לקוח אחר/.test(r.data.error), r.data);
  r = await admin.post('/api/admin/purchases/manual', form({ account_id: accA.id, product_id: small.id, amount: '60', pay_method: 'transfer', ref: 'TR-777', game_id: g.id, note: 'הועבר' },
    { data: PNG, type: 'image/png', name: 'receipt.png' }));
  const mp = r.data;
  check('manual payment recorded + linked to the game', r.status === 201 && mp.status === 'paid' && mp.method === 'manual'
    && mp.paid_agorot === 6000 && mp.discount_agorot === small.price_agorot - 6000 && mp.game_id === g.id && mp.valid_until === null
    && mp.provider_ref === 'TR-777' && mp.has_receipt, mp);
  r = await A.get(`/api/games/${g.id}`);
  check('linked draft game: unlocked', r.data.locked === false && r.data.join_code, r.data.locked);
  check('the pass is reserved: no free passes for other games', (await admin.get(`/api/admin/accounts/${accA.id}`)).data.entitlement.event_passes === 0);
  r = await A.post(`/api/games/${g.id}/start`);
  check('start the linked game → event plan, cap 30', r.status === 200 && r.data.plan === 'event' && r.data.max_players === 30, r.data);
  r = await admin.get(`/api/admin/purchases?method=manual`);
  check('validity starts at start', r.data.items.length === 1 && r.data.items[0].valid_until > Date.now(), r.data.items[0]);
  r = await admin.get(`/api/admin/purchases/${mp.id}/receipt`);
  check('receipt: admin can view (png)', r.status === 200 && r.headers.get('content-type').startsWith('image/png'));
  check('receipt: customer cannot', (await A.get(`/api/admin/purchases/${mp.id}/receipt`)).status === 403);

  // קופון חינם למשחק של B, ואחר כך קישור ידני של כרטיס שנרכש למשחק שכבר רץ
  await admin.post('/api/admin/coupons', { code: 'GIFT', kind: 'free', product_ids: [small.id] });
  r = await B.post('/api/billing/checkout', { product_id: small.id, coupon: 'GIFT' });
  check('free coupon redeemed', r.data.done === true, r.data);
  r = await B.post(`/api/games/${gb.id}/start`);
  check('B game started with the coupon pass', r.status === 200 && r.data.plan === 'event', r.data);

  const gc = (await A.post('/api/games', { name: 'משחק ג', question_ids: [q.id] })).data;
  const grantP = (await admin.post(`/api/admin/accounts/${accA.id}/grant`, { product_id: small.id })).data.purchase;
  r = await admin.post(`/api/admin/purchases/${grantP.id}/link-game`, { game_id: g.id });
  check('link: game already covered by another pass → 400', r.status === 400 && /כבר משויך/.test(r.data.error), r.data);
  r = await admin.post(`/api/admin/purchases/${grantP.id}/link-game`, { game_id: gc.id });
  check('link a granted pass to another draft game', r.status === 200 && r.data.game_id === gc.id, r.data);

  // ---------- כל המשחקים ----------
  r = await admin.get('/api/admin/games');
  const rows = Object.fromEntries(r.data.items.map((x) => [x.id, x]));
  check('games list: manual payment with ref', rows[g.id].pay === 'manual' && rows[g.id].purchase.provider_ref === 'TR-777'
    && rows[g.id].purchase.has_receipt && rows[g.id].owner.email === 'a@test.local', rows[g.id]);
  check('games list: coupon with code + id', rows[gb.id].pay === 'coupon' && rows[gb.id].purchase.coupon_code === 'GIFT'
    && rows[gb.id].purchase.coupon_id, rows[gb.id]);
  check('games list: granted pass', rows[gc.id].pay === 'grant', rows[gc.id]);
  check('games list: counts by payment', r.data.counts.manual === 1 && r.data.counts.coupon === 1 && r.data.counts.grant === 1, r.data.counts);
  r = await admin.get('/api/admin/games?pay=coupon');
  check('games list: filter by payment', r.data.items.length === 1 && r.data.items[0].id === gb.id, r.data.items.map((x) => x.id));
  r = await admin.get('/api/admin/games?q=TR-777');
  check('games list: search by reference', r.data.items.length === 1 && r.data.items[0].id === g.id, r.data.items.map((x) => x.id));
  r = await admin.get(`/api/admin/games?q=${gb.id}`);
  check('games list: search by game number', r.data.items.some((x) => x.id === gb.id), r.data.items.map((x) => x.id));
  check('games list is admin-only', (await A.get('/api/admin/games')).status === 403);

  // ---------- רשימות בעמודים (טעינה בגלילה באזור הניהול) ----------
  const all = (await admin.get('/api/admin/games')).data;
  r = await admin.get('/api/admin/games?limit=2');
  check('games paged: first page + more + full counts', r.data.items.length === 2 && r.data.more === true
    && r.data.total === all.total && JSON.stringify(r.data.counts) === JSON.stringify(all.counts), r.data);
  const pages = [];
  for (let off = 0; off < all.total; off += 2) pages.push(...(await admin.get(`/api/admin/games?limit=2&offset=${off}`)).data.items.map((x) => x.id));
  check('games paged: all pages = full list, in order', JSON.stringify(pages) === JSON.stringify(all.items.map((x) => x.id)), pages);
  r = await admin.get(`/api/admin/games?limit=2&offset=${all.total - 1}`);
  check('games paged: last page has no more', r.data.items.length === 1 && r.data.more === false, r.data);
  r = await admin.get('/api/admin/games?pay=coupon&limit=1');
  check('games paged: pay filter in SQL', r.data.items.length === 1 && r.data.items[0].pay === 'coupon' && r.data.more === false, r.data);
  const payOk = all.items.every((x) => x.pay === (x.owner && x.owner.email === 'boss@test.local' ? 'admin' : x.purchase ? x.purchase.method : x.plan === 'trial' ? 'trial' : 'none'));
  check('games: pay column matches purchase method', payOk, all.items.map((x) => [x.id, x.pay, x.purchase && x.purchase.method]));

  r = await admin.get('/api/admin/accounts');
  check('accounts without limit: full array (customer pickers)', Array.isArray(r.data) && r.data.length >= 3, r.data);
  const nAcc = r.data.length;
  r = await admin.get('/api/admin/accounts?limit=2&sort=email&dir=asc');
  const emails = r.data.items.map((x) => x.email);
  check('accounts paged + sorted on server', r.data.items.length === 2 && r.data.more === true && r.data.total === nAcc
    && emails[0].localeCompare(emails[1]) <= 0, r.data);
  r = await admin.get('/api/admin/accounts?limit=500&sort=games_count&dir=desc');
  check('accounts sorted by games (desc)', r.data.items.every((x, i, a) => i === 0 || a[i - 1].games_count >= x.games_count), r.data.items.map((x) => x.games_count));

  r = await admin.get('/api/admin/purchases?limit=1');
  check('purchases paged: one row, totals for all', r.data.items.length === 1 && r.data.more === true && r.data.totals.count > 1, r.data);
  r = await admin.get('/api/admin/auth-events?limit=1');
  check('auth events paged: more flag', r.data.items.length === 1 && r.data.more === true && r.data.total > 1, r.data);
  r = await admin.get('/api/admin/audit?limit=1');
  check('audit paged: more flag', r.data.items.length === 1 && r.data.more === true, r.data);
}

(async () => {
  try {
    await startServer();
    await run();
  } catch (err) {
    check('no exception', false, err.stack);
  } finally {
    if (child) child.kill();
    fakeGoogle.close();
    const failed = results.filter((r) => !r.ok);
    if (failed.length && child) console.log('---- server log ----\n' + child.log.slice(-3000));
    console.log(`\n${results.length - failed.length}/${results.length} auth & payment checks passed`);
    await sleep(300);
    try { fs.rmSync(TMP, { recursive: true, force: true }); } catch { /* קובץ נעול */ }
    process.exit(failed.length ? 1 : 0);
  }
})();
