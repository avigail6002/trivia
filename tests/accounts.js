// בדיקת חשבונות, הפרדה בין לקוחות, מסך הקרנה, זכאות ורכישות, קופונים, רשימות רעיונות ואזור הניהול.
// מסד זמני ופורט 3992 – לא נוגע במסד האמיתי. מיילים לא נשלחים (בלי BREVO_API_KEY הקישור מודפס ליומן השרת)
// הפעלה: node tests/accounts.js
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { io: ioClient } = require('socket.io-client');

const ROOT = path.join(__dirname, '..');
const PORT = 3992;
const BASE = `http://127.0.0.1:${PORT}`;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'trivia-accounts-'));
const ENV = {
  ...process.env, PORT: String(PORT), PASSWORD_POLICY: 'test', QUESTION_FLOW: 'off', DB_FILE: path.join(TMP, 't.db'), ADMIN_PASSWORD: 'pw', ADMIN_EMAIL: 'boss@test.local',
  SESSION_SECRET: 's', YEMOT_TOKEN: 'tok', YEMOT_WAIT_SEC: '4', YEMOT_QUIET: '1', PUBLIC_URL: 'http://app.test',
  BREVO_API_KEY: '', NODE_ENV: 'test', PAYMENT_PROVIDER: 'mock',
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, c, d) => { results.push({ name, ok: Boolean(c) }); console.log(`${c ? 'PASS' : 'FAIL'}  ${name}${c ? '' : '  →  ' + JSON.stringify(d).slice(0, 600)}`); };

// לקוח HTTP עם עוגייה משלו
class Client {
  constructor() { this.cookie = ''; }
  async api(method, url, body) {
    const opts = { method, headers: { cookie: this.cookie } };
    if (body !== undefined) { opts.body = JSON.stringify(body); opts.headers['content-type'] = 'application/json'; }
    const res = await fetch(BASE + url, opts);
    const set = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
    if (set.length) this.cookie = set.map((c) => c.split(';')[0]).join('; ');
    const text = await res.text();
    try { return { status: res.status, data: JSON.parse(text) }; } catch { return { status: res.status, data: text }; }
  }
  get(u) { return this.api('GET', u); }
  post(u, b = {}) { return this.api('POST', u, b); }
  put(u, b = {}) { return this.api('PUT', u, b); }
  del(u) { return this.api('DELETE', u); }
}

class Phone {
  constructor(phone, callId) {
    this.base = [['ApiCallId', callId], ['ApiPhone', phone], ['token', 'tok']];
    this.pairs = [];
    this.lastVar = null;
    this.last = '';
  }
  async send() {
    const res = await fetch(`${BASE}/yemot?${new URLSearchParams([...this.base, ...this.pairs])}`);
    this.last = await res.text();
    const m = this.last.match(/read=[^=]*=([^,]+),/);
    this.lastVar = m ? m[1] : null;
    return this.last;
  }
  press(v) { if (this.lastVar) this.pairs.push([this.lastVar, String(v)]); return this.send(); }
}
async function callAndJoin(phone, callId, code) {
  const ph = new Phone(phone, callId);
  await ph.send();
  return ph.press(code);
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

// הקישור האחרון שנשלח במייל (מודפס ליומן השרת) למייל מסוים
async function mailToken(email) {
  for (let i = 0; i < 20; i++) {
    const lines = child.log.split('\n').filter((l) => l.includes('[mail]') && l.includes(`to=${email}`));
    const m = lines.length && lines[lines.length - 1].match(/\/reset\/([a-f0-9]{64})/);
    if (m) return m[1];
    await sleep(100);
  }
  return null;
}

const choiceQ = (text) => ({ text, type: 'choice', options: [{ text: 'א', percent: 100 }, { text: 'ב', percent: 0 }] });

async function run() {
  const anon = new Client();
  const admin = new Client();
  const A = new Client();
  const B = new Client();
  const C = new Client();

  // ---------- הרשמה וכניסה ----------
  let r = await anon.post('/api/signup', { name: 'א', email: 'a@test.local', password: 'password1' });
  check('signup requires accepting terms', r.status === 400, r);
  r = await anon.post('/api/signup', { name: 'א', email: 'a@test.local', password: 'ab1', accept: true });
  check('signup rejects 3-char password', r.status === 400 && /לפחות 4 תווים/.test(r.data.error), r);
  r = await anon.post('/api/signup', { name: 'א', email: 'bad', password: 'password1', accept: true });
  check('signup rejects bad email', r.status === 400, r);
  r = await A.post('/api/signup', { name: 'משפחת א', email: 'A@Test.local', password: 'password1', phone: '0501111111', accept: true });
  check('signup A logs in', r.status === 200 && r.data.account.email === 'a@test.local' && r.data.account.role === 'owner', r);
  r = await A.get('/api/me');
  check('me: owner account, not admin', r.data.admin === false && r.data.account && r.data.account.email === 'a@test.local', r.data);
  r = await anon.post('/api/signup', { name: 'כפול', email: 'a@test.local', password: 'password1', accept: true });
  check('signup duplicate email → 409', r.status === 409, r);
  r = await B.post('/api/signup', { name: 'משפחת ב', email: 'b@test.local', password: 'password2', accept: true });
  check('signup B', r.status === 200, r);
  r = await C.post('/api/signup', { name: 'משפחת ג', email: 'c@test.local', password: 'p3!x', accept: true });
  check('signup accepts 4-char password', r.status === 200, r);
  r = await anon.get('/api/me');
  check('me anonymous', r.data.admin === false && r.data.account === null, r.data);

  await A.post('/api/logout');
  check('logout clears session', (await A.get('/api/games')).status === 401);
  r = await A.post('/api/login', { email: 'a@test.local', password: 'wrong-pass' });
  check('login wrong password → 401', r.status === 401, r);
  r = await A.post('/api/login', { email: 'A@test.local', password: 'password1' });
  check('login email+password (case-insensitive email)', r.status === 200 && r.data.account.id > 0, r);

  // הגבלת ניסיונות לפי מייל
  const rl = new Client();
  for (let i = 0; i < 5; i++) await rl.post('/api/login', { email: 'c@test.local', password: 'nope-' + i });
  r = await rl.post('/api/login', { email: 'c@test.local', password: 'p3!x' });
  check('login rate limit per email → 429 even with right password', r.status === 429, r);

  // ---------- מנהלת ----------
  r = await admin.post('/api/login', { password: 'pw' });
  check('legacy admin login {password}', r.status === 200, r);
  r = await admin.get('/api/me');
  check('me: admin', r.data.admin === true && r.data.account && r.data.account.role === 'admin' && r.data.account.email === 'boss@test.local', r.data);
  const admin2 = new Client();
  r = await admin2.post('/api/login', { email: 'boss@test.local', password: 'pw' });
  check('admin email login (password from .env)', r.status === 200 && r.data.admin === true, r);

  for (const u of ['/api/admin/stats', '/api/admin/accounts', '/api/admin/products', '/api/admin/coupons', '/api/admin/audit', '/api/admin/settings']) {
    r = await A.get(u);
    if (r.status !== 403) { check(`owner forbidden ${u}`, false, r); }
  }
  check('owner gets 403 on admin endpoints', true);
  check('anonymous gets 401 on admin endpoints', (await anon.get('/api/admin/stats')).status === 401);
  check('owner 403 on yemot log files', (await A.get('/api/games/logs/files')).status === 403);

  // ---------- שחזור סיסמה ----------
  r = await anon.post('/api/forgot', { email: 'nobody@test.local' });
  check('forgot unknown email → ok', r.status === 200 && r.data.ok === true, r);
  r = await anon.post('/api/forgot', { email: 'a@test.local' });
  check('forgot known email → ok', r.status === 200 && r.data.ok === true, r);
  const tokenA = await mailToken('a@test.local');
  check('reset link logged with PUBLIC_URL', Boolean(tokenA) && child.log.includes(`http://app.test/reset/${tokenA}`), child.log.slice(-500));
  r = await anon.post('/api/reset', { token: 'f'.repeat(64), password: 'newpassword1' });
  check('reset with bad token → 400', r.status === 400, r);
  r = await anon.post('/api/reset', { token: tokenA, password: 'abc' });
  check('reset rejects 3-char password', r.status === 400 && /לפחות 4 תווים/.test(r.data.error), r);
  r = await anon.post('/api/reset', { token: tokenA, password: 'np1a' });
  check('reset with token (4-char password)', r.status === 200, r);
  r = await anon.post('/api/reset', { token: tokenA, password: 'another-pass' });
  check('reset token single use', r.status === 400, r);
  check('reset logged out old sessions', (await A.get('/api/games')).status === 401);
  r = await A.post('/api/login', { email: 'a@test.local', password: 'password1' });
  check('old password no longer works', r.status === 401, r);
  r = await A.post('/api/login', { email: 'a@test.local', password: 'np1a' });
  check('new password works', r.status === 200, r);

  const accs = (await admin.get('/api/admin/accounts?q=test.local')).data;
  const accA = accs.find((a) => a.email === 'a@test.local');
  const accB = accs.find((a) => a.email === 'b@test.local');
  check('admin accounts search with login stats', accA && accB && accA.login_count >= 2 && accA.last_login && accA.phone === '0501111111', accs);
  r = await admin.post(`/api/admin/accounts/${accB.id}/reset-link`, { send: false });
  check('admin reset link returns url', r.status === 200 && /^http:\/\/app\.test\/reset\/[a-f0-9]{64}$/.test(r.data.url), r);
  const tokenB = r.data.url.split('/').pop();
  r = await anon.post('/api/reset', { token: tokenB, password: 'password2b' });
  check('admin-created reset link works', r.status === 200, r);
  r = await B.post('/api/login', { email: 'b@test.local', password: 'password2b' });
  check('B logs in with new password', r.status === 200, r);
  r = await admin.post(`/api/admin/accounts/${accB.id}/reset-link`, { send: true });
  check('admin reset link send:true emails customer', r.status === 200 && Boolean(await mailToken('b@test.local')), r);

  // ---------- הפרדה בין לקוחות ----------
  const qa1 = (await A.post('/api/questions', choiceQ('שאלה של א 1'))).data;
  const qa2 = (await A.post('/api/questions', choiceQ('שאלה של א 2'))).data;
  const qb1 = (await B.post('/api/questions', choiceQ('שאלה של ב 1'))).data;
  check('owners create questions', qa1.id && qa2.id && qb1.id, [qa1, qb1]);
  let list = (await A.get('/api/questions')).data;
  check('question list only own', list.total === 2 && list.items.every((q) => [qa1.id, qa2.id].includes(q.id)), list);
  check('B cannot edit A question → 404', (await B.put(`/api/questions/${qa1.id}`, choiceQ('גניבה'))).status === 404);
  check('B cannot delete A question → 404', (await B.del(`/api/questions/${qa1.id}`)).status === 404);
  r = await B.post('/api/questions/bulk', { ids: [qa1.id], set: { difficulty: 3 } });
  check('bulk ignores foreign questions', r.status === 200 && r.data.changed === 0, r);
  check('categories scoped', (await B.post('/api/questions', { ...choiceQ('קט'), category: 'רק-ב' })).status === 201
    && !(await A.get('/api/questions/categories')).data.includes('רק-ב'));

  r = await A.post('/api/games', { name: 'משחק א', question_ids: [qa1.id, qa2.id] });
  const gA = r.data;
  check('A creates game with screen_key', r.status === 200 && /^[a-f0-9]{24}$/.test(gA.screen_key) && gA.owner_id === accA.id, r);
  r = await B.post('/api/games', { name: 'גניבה', question_ids: [qa1.id] });
  check('B cannot use A question in a game', r.status === 400, r);
  for (const [m, u] of [['get', `/api/games/${gA.id}`], ['get', `/api/games/${gA.id}/host`], ['put', `/api/games/${gA.id}`],
    ['post', `/api/games/${gA.id}/start`], ['del', `/api/games/${gA.id}`], ['get', `/api/games/${gA.id}/report`],
    ['get', `/api/games/${gA.id}/yemot-log`], ['get', `/api/games/${gA.id}/presses`]]) {
    r = await B[m](u, m === 'put' ? { name: 'x' } : undefined);
    if (r.status !== 404) check(`B ${m} ${u} → 404`, false, r);
  }
  check('B gets 404 on all of A game routes', true);
  check('A owner may read own yemot-log', (await A.get(`/api/games/${gA.id}/yemot-log`)).status === 200);
  check('B games list excludes A', !(await B.get('/api/games')).data.some((g) => g.id === gA.id));
  check('admin sees A game', (await admin.get(`/api/games/${gA.id}`)).status === 200);
  check('admin default list = own games, ?owner=all = everyone',
    !(await admin.get('/api/games')).data.some((g) => g.id === gA.id)
    && (await admin.get('/api/games?owner=all')).data.some((g) => g.id === gA.id && g.owner_email === 'a@test.local'));

  // ---------- מסך ההקרנה ----------
  check('screen without key → 404 (same as missing game)', (await anon.get(`/api/screen/${gA.id}`)).status === 404);
  check('screen wrong key → 404 (same as missing game)', (await anon.get(`/api/screen/${gA.id}?k=${'0'.repeat(24)}`)).status === 404);
  r = await anon.get(`/api/screen/${gA.id}?k=${gA.screen_key}`);
  check('screen with key → 200, key not exposed', r.status === 200 && !JSON.stringify(r.data).includes(gA.screen_key), r.status);
  check('screen as owner session → 200', (await A.get(`/api/screen/${gA.id}`)).status === 200);
  check('screen as other owner → 404 (same as missing game)', (await B.get(`/api/screen/${gA.id}`)).status === 404);
  check('host snapshot has screen_key', (await A.get(`/api/games/${gA.id}/host`)).data.screen_key === gA.screen_key);

  // socket: {id,k} מקבל עדכונים, מספר בלבד בלי חיבור – לא
  const sKey = ioClient(BASE, { transports: ['websocket'] });
  const sBare = ioClient(BASE, { transports: ['websocket'] });
  const got = { key: 0, bare: 0 };
  sKey.on('changed', () => got.key++);
  sBare.on('changed', () => got.bare++);
  await Promise.all([new Promise((res) => sKey.on('connect', res)), new Promise((res) => sBare.on('connect', res))]);
  sKey.emit('watch', { id: gA.id, k: gA.screen_key });
  sBare.emit('watch', gA.id);
  await sleep(200);
  await A.post(`/api/games/${gA.id}/leaderboard`, { show: true });
  await sleep(600);
  check('socket watch {id,k} gets updates; bare id without session does not', got.key > 0 && got.bare === 0, got);
  sKey.close();
  sBare.close();

  // ---------- זכאות ומגבלת משתתפים ----------
  r = await admin.put('/api/admin/settings', { trial_enabled: false });
  check('admin turns the free trial off', r.status === 200 && r.data.trial_enabled === false, r);
  r = await A.post(`/api/games/${gA.id}/start`);
  check('start without entitlement → 402 need_purchase', r.status === 402 && r.data.need_purchase === true, r);
  check('game stays draft after 402', (await A.get(`/api/games/${gA.id}`)).data.status === 'draft');
  await admin.put('/api/admin/settings', { trial_enabled: true, trial_players: 5 });
  r = await A.post(`/api/games/${gA.id}/start`);
  check('start as trial → cap 5', r.status === 200 && r.data.plan === 'trial' && r.data.max_players === 5, r.data && { plan: r.data.plan, max: r.data.max_players });
  const code = (await A.get(`/api/games/${gA.id}`)).data.join_code;
  for (let i = 1; i <= 5; i++) {
    const out = await callAndJoin(`05200000${i}0`, `cap-${i}`, code);
    if (!out.includes('הצטרפתם')) check(`phone ${i} joins`, false, out);
  }
  let out = await callAndJoin('0520000060', 'cap-6', code);
  check('6th phone hears "המשחק מלא" and hangs up', out.includes('המשחק מלא') && out.includes('hangup'), out);
  out = await callAndJoin('0520000010', 'cap-1b', code);
  check('returning player always allowed', out.includes('חזרתם'), out);
  check('5 players in game', (await A.get(`/api/games/${gA.id}/host`)).data.players.length === 5);

  // שחקנים: כל לקוח רואה רק את שלו
  const gAowner = (await A.get(`/api/games/${gA.id}`)).data.owner_id;
  const playersA = (await A.get('/api/players')).data;
  check('A sees the 5 players of A games', playersA.length === 5, playersA.length);
  check('B sees none of them', (await B.get('/api/players')).data.length === 0);
  const pid = playersA[0].id;
  check('B cannot edit A player → 404', (await B.put(`/api/players/${pid}`, { phone: '0520000010', name: 'x' })).status === 404);
  check('B cannot delete A player → 404', (await B.del(`/api/players/${pid}`)).status === 404);
  r = await A.put(`/api/players/${pid}`, { phone: playersA[0].phone, name: 'שם חדש' });
  check('A edits own player', r.status === 200 && r.data.name === 'שם חדש', r);
  check('owner cannot pre-register players → 403', (await A.post('/api/players', { phone: '0529999999', name: 'x' })).status === 403);
  check('owner cannot reset all icons → 403', (await A.post('/api/players/reset-icons')).status === 403);
  check('owner cannot delete all → 403', (await A.post('/api/players/delete-all', { confirm: 'DELETE_ALL' })).status === 403);
  check('B asking for everyone / for A / for A game gets nothing of A',
    (await B.get('/api/players?owner=all')).data.length === 0
    && (await B.get(`/api/players?owner=${gAowner}`)).data.length === 0
    && (await B.get('/api/players?owner=none')).data.length === 0
    && (await B.get(`/api/players?game=${gA.id}`)).status === 404);
  check('A filters players by own game', (await A.get(`/api/players?game=${gA.id}`)).data.length === 5);
  check('admin default: only players of own games', (await admin.get('/api/players')).data.every((p) => !playersA.some((x) => x.id === p.id)));
  check('admin sees all players with owner=all', (await admin.get('/api/players?owner=all')).data.length >= 5);
  check('admin sees players of one game / one owner', (await admin.get(`/api/players?game=${gA.id}`)).data.length === 5
    && (await admin.get(`/api/players?owner=${gAowner}`)).data.length === 5);
  r = await admin.post('/api/players', { phone: '0529999998', name: 'רשום מראש' });
  const idle = (await admin.get('/api/players?owner=none')).data;
  check('admin: players in no game', idle.some((p) => p.id === r.data.id) && !idle.some((p) => playersA.some((x) => x.id === p.id)), idle);
  // עריכה מלוח המנחה: הפרטים של השחקן מגיעים במצב המנחה, והשם החדש מופיע מיד
  const hostP = (await A.get(`/api/games/${gA.id}/host`)).data.players.find((p) => p.id === pid);
  check('host state carries editable player fields', hostP.name === 'שם חדש' && hostP.phone === playersA[0].phone && hostP.avatar_text === '' && hostP.avatar_color === '', hostP);
  const sEdit = ioClient(BASE, { transports: ['websocket'] });
  let edits = 0;
  sEdit.on('changed', () => { edits += 1; });
  await new Promise((ok) => sEdit.on('connect', ok));
  sEdit.emit('watch', { id: gA.id, k: (await A.get(`/api/games/${gA.id}`)).data.screen_key });
  await sleep(300);
  edits = 0;
  await A.put(`/api/players/${pid}`, { phone: hostP.phone, name: 'שם מהמנחה' });
  await sleep(500);
  check('player edit updates the game screens', edits > 0, edits);
  sEdit.close();

  // ---------- רכישה (ספק דמה) ----------
  const pub = (await anon.get('/api/public/products')).data;
  check('public products: 4 seeded (69/119/189/39)', pub.length === 4 && pub.map((p) => p.price_agorot).join() === '6900,11900,18900,3900', pub);
  const small = pub.find((p) => p.max_players === 30);
  const sub = pub.find((p) => p.kind === 'subscription');
  r = await A.get('/api/billing');
  check('billing: no passes yet', r.status === 200 && r.data.entitlement.event_passes === 0 && r.data.entitlement.trial_players === 5 && r.data.entitlement.subscription_until === null, r.data);
  r = await A.post('/api/billing/checkout', { product_id: small.id });
  check('checkout returns mock url', r.status === 200 && /^\/billing\/mock\/\d+$/.test(r.data.url), r);
  const purchaseId = Number(r.data.url.split('/').pop());
  check('other account cannot see mock purchase', (await B.get(`/api/billing/mock/${purchaseId}`)).status === 404);
  r = await A.get(`/api/billing/mock/${purchaseId}`);
  check('mock page data', r.status === 200 && r.data.purchase.paid_agorot === 6900 && r.data.purchase.status === 'pending', r);
  check('pending purchase is not a pass', (await A.get('/api/billing')).data.entitlement.event_passes === 0);
  r = await A.post(`/api/billing/mock/${purchaseId}/confirm`);
  check('mock confirm → paid', r.status === 200 && r.data.purchase.status === 'paid', r);
  check('one event pass', (await A.get('/api/billing')).data.entitlement.event_passes === 1);
  const gA2 = (await A.post('/api/games', { name: 'משחק א 2', question_ids: [qa1.id] })).data;
  r = await A.post(`/api/games/${gA2.id}/start`);
  check('start consumes event pass → cap 30', r.status === 200 && r.data.plan === 'event' && r.data.max_players === 30, r.data && { plan: r.data.plan, max: r.data.max_players });
  r = await A.get('/api/billing');
  const used = r.data.purchases.find((p) => p.id === purchaseId);
  check('pass bound to game with validity', r.data.entitlement.event_passes === 0 && used.game_id === gA2.id && used.valid_until > Date.now(), used);

  // ---------- קופונים ----------
  const mk = async (body) => (await admin.post('/api/admin/coupons', body)).data;
  const rc = (await admin.get('/api/admin/coupons/random-code')).data.code;
  check('random coupon code', /^[A-Z0-9]{8}$/.test(rc), rc);
  const cPct = await mk({ code: 'pct20', kind: 'percent', value: 20, per_account: 0 });
  check('coupon code stored uppercase', cPct.code === 'PCT20', cPct);
  await mk({ code: 'FIX10', kind: 'fixed', value: 1000, per_account: 0 });
  const cFree = await mk({ code: 'FREE1', kind: 'free', per_account: 1 });
  await mk({ code: 'OLD', kind: 'percent', value: 50, valid_until: '2020-01-01' });
  await mk({ code: 'ONCE', kind: 'free', max_uses: 1, per_account: 0 });
  await mk({ code: 'SUBONLY', kind: 'percent', value: 10, product_ids: [sub.id] });
  check('auto-generated code when empty', /^[A-Z0-9]{8}$/.test((await mk({ kind: 'percent', value: 5 })).code));
  check('duplicate coupon code rejected', (await admin.post('/api/admin/coupons', { code: 'PCT20', kind: 'percent', value: 1 })).status === 400);

  r = await A.post('/api/billing/quote', { product_id: small.id, coupon: 'pct20' });
  check('percent coupon (case-insensitive): 6900 − 20%', r.data.coupon_ok === true && r.data.price === 6900 && r.data.discount === 1380 && r.data.total === 5520, r.data);
  r = await A.post('/api/billing/quote', { product_id: small.id, coupon: 'FIX10' });
  check('fixed coupon: 6900 − 1000', r.data.coupon_ok === true && r.data.total === 5900, r.data);
  r = await A.post('/api/billing/quote', { product_id: small.id });
  check('quote without coupon', r.data.total === 6900 && r.data.coupon_ok === null, r.data);
  r = await A.post('/api/billing/quote', { product_id: small.id, coupon: 'OLD' });
  check('expired coupon rejected', r.data.coupon_ok === false && r.data.total === 6900 && /פג/.test(r.data.message), r.data);
  r = await A.post('/api/billing/quote', { product_id: small.id, coupon: 'SUBONLY' });
  check('product-restricted coupon rejected for other product', r.data.coupon_ok === false, r.data);
  r = await A.post('/api/billing/quote', { product_id: sub.id, coupon: 'SUBONLY' });
  check('product-restricted coupon ok for its product', r.data.coupon_ok === true && r.data.total === 3510, r.data);
  r = await A.post('/api/billing/checkout', { product_id: small.id, coupon: 'FREE1' });
  check('free coupon → done without payment', r.status === 200 && r.data.done === true && r.data.purchase.status === 'paid' && r.data.purchase.paid_agorot === 0, r);
  check('free purchase gives a pass', (await A.get('/api/billing')).data.entitlement.event_passes === 1);
  r = await A.post('/api/billing/checkout', { product_id: small.id, coupon: 'FREE1' });
  check('per_account limit', r.status === 400 && /כבר השתמשת/.test(r.data.error), r);
  r = await B.post('/api/billing/checkout', { product_id: small.id, coupon: 'ONCE' });
  check('max_uses: first use ok', r.status === 200 && r.data.done === true, r);
  r = await A.post('/api/billing/checkout', { product_id: small.id, coupon: 'ONCE' });
  check('max_uses: second use rejected', r.status === 400 && /נוצל/.test(r.data.error), r);
  r = await A.post('/api/billing/checkout', { product_id: small.id, coupon: 'PCT20' });
  check('paid coupon checkout → pending with discount', r.status === 200 && r.data.url, r);
  const pendingId = Number(r.data.url.split('/').pop());
  r = await A.post(`/api/billing/mock/${pendingId}/confirm`, { cancel: true });
  check('cancelled purchase releases coupon use', r.data.purchase.status === 'failed'
    && (await admin.get(`/api/admin/coupons`)).data.find((c) => c.code === 'PCT20').used_count === 0, r.data);
  const uses = (await admin.get(`/api/admin/coupons/${cFree.id}/uses`)).data;
  check('coupon uses list shows who used it', uses.length === 1 && uses[0].email === 'a@test.local', uses);

  // ---------- רשימות רעיונות ----------
  const qAdmin = (await admin.post('/api/questions', choiceQ('שאלה מהמאגר של המנהלת'))).data;
  const pack = (await admin.post('/api/admin/ideas', { title: 'תנ"ך לכל המשפחה', category: 'תנ"ך' })).data;
  r = await admin.post(`/api/admin/ideas/${pack.id}/questions`, { question: choiceQ('רעיון 1') });
  const idea1 = r.data;
  check('admin adds idea question', r.status === 201 && idea1.id && idea1.pack_id === pack.id, r);
  r = await admin.post(`/api/admin/ideas/${pack.id}/questions`, { from_question_ids: [qAdmin.id, qa1.id] });
  check('admin copies only own bank questions into pack', r.status === 201 && r.data.added === 1, r);
  check('owner 403 on admin ideas', (await A.post('/api/admin/ideas', { title: 'x' })).status === 403);
  const packs = (await A.get('/api/ideas')).data;
  check('owner lists active packs', packs.some((p) => p.id === pack.id && p.question_count === 2), packs);
  const full = (await A.get(`/api/ideas/${pack.id}`)).data;
  check('owner sees pack questions', full.questions.length === 2, full);
  r = await A.post('/api/ideas/copy', { question_ids: full.questions.map((q) => q.id) });
  check('copy to my bank', r.status === 200 && r.data.copied === 2, r);
  const copiedId = r.data.ids[0];
  const mine = (await A.get('/api/questions')).data.items.find((q) => q.id === copiedId);
  check('copied question is in A bank', mine && mine.text === 'רעיון 1', mine);
  r = await A.put(`/api/questions/${copiedId}`, choiceQ('רעיון 1 – ערוך'));
  check('copied question editable by owner', r.status === 200 && r.data.text === 'רעיון 1 – ערוך', r);
  check('editing the copy does not change the pack', (await admin.get(`/api/admin/ideas/${pack.id}`)).data.questions.some((q) => q.text === 'רעיון 1'));
  check('B cannot edit A copy', (await B.put(`/api/questions/${copiedId}`, choiceQ('x'))).status === 404);
  r = await A.post('/api/ideas/copy', { question_ids: [full.questions.find((q) => q.id !== idea1.id).id] });
  check('copy skips texts already in bank', r.data.copied === 0 && r.data.skipped === 1, r.data);
  await admin.put(`/api/admin/ideas/${pack.id}`, { active: false });
  check('inactive pack hidden from owners', (await A.get(`/api/ideas/${pack.id}`)).status === 404);

  // ---------- אזור הניהול ----------
  r = await admin.get('/api/admin/stats');
  check('admin stats', r.status === 200 && r.data.customers === 3 && r.data.signups_week === 3 && r.data.revenue_month_agorot === 6900, r.data);
  // לוח הבקרה: גרף 6 חודשים (האחרון = החודש), השוואה, פעילות אחרונה ומשחקים פעילים
  check('dashboard: 6 months of revenue, last = this month',
    r.data.revenue_months.length === 6 && r.data.revenue_months[5].month === r.data.month && r.data.revenue_months[5].agorot === 6900, r.data.revenue_months);
  check('dashboard: comparison fields', r.data.signups_prev_week === 0 && r.data.revenue_prev_same_agorot === 0
    && typeof r.data.played_30.games === 'number' && typeof r.data.transfer_waiting === 'number' && typeof r.data.mail.configured === 'boolean', r.data);
  check('dashboard: recent activity (signups + purchases, newest first)',
    r.data.recent.some((e) => e.kind === 'signup') && r.data.recent.some((e) => e.kind === 'purchase')
    && r.data.recent.every((e, i, a) => !i || a[i - 1].at >= e.at), r.data.recent);
  check('dashboard: live games list', Array.isArray(r.data.live_games) && r.data.live_games.length === r.data.active_games, r.data.live_games);
  // דף הבית של הלקוח: רק המשחקים שלו
  r = await A.get('/api/games/home');
  check('customer home: own games, totals, entitlement, explore', r.status === 200 && r.data.games.total === 2 && r.data.recent.length === 2
    && r.data.recent.every((g) => typeof g.question_count === 'number') && typeof r.data.totals.answers === 'number'
    && 'can_start' in r.data.entitlement && typeof r.data.explore.ready_games === 'number', r.data);
  r = await admin.get(`/api/admin/accounts/${accA.id}`);
  check('admin account detail: games + purchases', r.status === 200 && r.data.games.length === 2 && r.data.purchases.length >= 3, r.data && { g: r.data.games?.length, p: r.data.purchases?.length });
  r = await admin.post(`/api/admin/accounts/${accB.id}/block`, { blocked: true });
  check('admin blocks B', r.status === 200 && r.data.account.status === 'blocked', r);
  check('blocked B session rejected', (await B.get('/api/games')).status === 401);
  r = await B.post('/api/login', { email: 'b@test.local', password: 'password2b' });
  check('blocked B cannot log in', r.status === 403, r);
  await admin.post(`/api/admin/accounts/${accB.id}/block`, { blocked: false });
  r = await B.post('/api/login', { email: 'b@test.local', password: 'password2b' });
  check('unblocked B can log in', r.status === 200, r);
  r = await admin.post(`/api/admin/accounts/${accB.id}/grant`, { product_id: sub.id });
  check('admin grants subscription', r.status === 200 && r.data.purchase.status === 'granted', r);
  check('B has active subscription', Boolean((await B.get('/api/billing')).data.entitlement.subscription_until));
  const gB = (await B.post('/api/games', { name: 'משחק ב', question_ids: [qb1.id] })).data;
  r = await B.post(`/api/games/${gB.id}/start`);
  check('subscription start → cap 200', r.status === 200 && r.data.plan === 'subscription' && r.data.max_players === 200, r.data && r.data.plan);

  r = await admin.post('/api/admin/products', { kind: 'event', name: 'אירוע ענק', max_players: 500, price_agorot: 29900 });
  const prod = r.data;
  check('admin creates product', r.status === 201 && prod.id, r);
  r = await admin.put(`/api/admin/products/${prod.id}`, { price_agorot: 27900, active: false });
  check('admin edits product', r.status === 200 && r.data.price_agorot === 27900 && r.data.active === false, r);
  check('inactive product hidden publicly', !(await anon.get('/api/public/products')).data.some((p) => p.id === prod.id));
  check('admin deletes product → archive', (await admin.del(`/api/admin/products/${prod.id}`)).data.archived === true
    && !(await admin.get('/api/admin/products')).data.some((p) => p.id === prod.id));
  r = await admin.get('/api/admin/purchases?status=paid');
  check('admin purchases with totals', r.status === 200 && r.data.items.every((p) => p.status === 'paid') && r.data.totals.paid_agorot === 6900, r.data && r.data.totals);
  const month = new Date().toISOString().slice(0, 7);
  check('admin purchases by month', (await admin.get(`/api/admin/purchases?month=${month}`)).data.items.length >= 5);

  // הגבלת ניסיונות קופון (בסוף – ה-IP נחסם לשעה)
  let limited = false;
  for (let i = 0; i < 12 && !limited; i++) {
    r = await C.post('/api/billing/quote', { product_id: small.id, coupon: 'NOPE' + i });
    if (r.status === 429) limited = true;
  }
  check('coupon attempts rate-limited → 429', limited, r);
  r = await C.post('/api/billing/quote', { product_id: small.id, coupon: 'PCT20' });
  check('after limit even valid code is blocked', r.status === 429, r);
  r = await C.post('/api/billing/quote', { product_id: small.id });
  check('quote without coupon still works', r.status === 200 && r.data.total === 6900, r);

  const auditList = (await admin.get('/api/admin/audit?limit=500')).data.items;
  const actions = new Set(auditList.map((a) => a.action));
  const want = ['reset_link', 'password_reset_used', 'settings_update', 'coupon_create', 'coupon_fail', 'idea_pack_create',
    'idea_question_create', 'idea_questions_copy', 'account_block', 'account_unblock', 'grant', 'product_create', 'product_update', 'product_delete'];
  check('audit log has every admin action + failures', want.every((a) => actions.has(a)), want.filter((a) => !actions.has(a)));
  check('audit entries carry the admin actor', auditList.filter((a) => a.action === 'grant').every((a) => a.actor_email === 'boss@test.local'));

  // חיבורים נשמרים במסד: אתחול השרת לא מנתק
  child.kill();
  await sleep(300);
  await startServer();
  check('session survives server restart', (await A.get('/api/me')).data.account?.email === 'a@test.local');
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
    console.log(`\n${results.length - failed.length}/${results.length} account checks passed`);
    await sleep(300);
    try { fs.rmSync(TMP, { recursive: true, force: true }); } catch { /* קובץ נעול */ }
    process.exit(failed.length ? 1 : 0);
  }
})();
