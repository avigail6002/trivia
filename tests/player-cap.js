// תקרת 100 השחקנים במשחק רגיל (services/playerCap.js): כל הדרכים להיכנס למשחק או להגדיל את המגבלה
// הרצה: node tests/player-cap.js
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { DatabaseSync } = require('node:sqlite');

const PORT = 3969;
const BASE = `http://127.0.0.1:${PORT}`;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'trivia-cap-'));
const ENV = {
  ...process.env, PORT: String(PORT), DB_FILE: path.join(TMP, 't.db'), ADMIN_PASSWORD: 'admin-pass-for-tests-only-123', ADMIN_EMAIL: 'boss@test.local',
  SESSION_SECRET: 's', YEMOT_TOKEN: 'tok', YEMOT_QUIET: '1', PUBLIC_URL: 'http://app.test', BREVO_API_KEY: '', SITE_MODE: '',
  NODE_ENV: 'test', PAYMENT_PROVIDER: 'mock', PASSWORD_POLICY: '', QUESTION_FLOW: 'off',
};
let bad = 0;
let total = 0;
const check = (name, c, d) => { total += 1; if (!c) bad += 1; console.log(`${c ? 'PASS' : 'FAIL'}  ${name}${c ? '' : '  →  ' + String(JSON.stringify(d)).slice(0, 400)}`); };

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

// ---------- טלפון ----------
let calls = 0;
const hit = async (id, phone, vars = [], post = false) => {
  const q = new URLSearchParams([['ApiCallId', id], ['ApiPhone', phone], ['token', 'tok'], ...vars]);
  return (await (post ? fetch(BASE + '/yemot', { method: 'POST', body: q }) : fetch(`${BASE}/yemot?${q}`))).text();
};
const asked = (t) => (t.match(/read=[^=]*=([^,]+),/) || [])[1];
async function call(phone, code, post = false) {
  const c = { id: `c${++calls}`, phone, vars: [] };
  c.t = await hit(c.id, phone, [], post);
  return press(c, String(code), post);
}
async function press(c, value, post = false) {
  c.vars.push([asked(c.t), value]);
  c.t = await hit(c.id, c.phone, c.vars, post);
  c.full = c.t.includes('המשחק מלא');
  return c;
}
const phoneOf = (prefix, i) => `05${prefix}${String(i).padStart(6, '0')}`;
const crowd = (n, prefix, code) => Promise.all(Array.from({ length: n }, (_, i) => call(phoneOf(prefix, i), code, i % 2 === 1)));

let db;
const row = (id) => db.prepare('SELECT * FROM games WHERE id = ?').get(id);
const joined = (id) => db.prepare('SELECT COUNT(*) AS n FROM game_players WHERE game_id = ?').get(id).n;
let users = 0;
async function user() {
  const c = new Client();
  const email = `u${++users}@test.local`;
  await c.post('/api/signup', { name: 'לקוח', email, password: 'Zq7!mkLp29-xw', accept: true });
  c.id = db.prepare('SELECT id FROM accounts WHERE email = ?').get(email).id;
  return c;
}
async function newGame(c) {
  const q = await c.post('/api/questions', { text: `שאלה ${Math.random()}`, type: 'choice', options: [{ text: 'א', percent: 100 }, { text: 'ב', percent: 0 }] });
  const { id } = (await c.post('/api/games', { name: 'משחק', question_ids: [q.data.id] })).data;
  return { id, code: row(id).join_code };
}

let child;
async function run() {
  child = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..'), env: ENV, stdio: 'ignore' });
  for (let i = 0; i < 60; i++) {
    try { if ((await fetch(BASE + '/api/health')).ok) break; } catch { /* עוד לא עלה */ }
    await new Promise((r) => setTimeout(r, 150));
  }
  db = new DatabaseSync(ENV.DB_FILE);
  db.exec('PRAGMA busy_timeout = 5000');
  const admin = new Client();
  await admin.post('/api/login', { password: ENV.ADMIN_PASSWORD });
  const trial = (n) => admin.put('/api/admin/settings', { trial_enabled: n > 0, trial_players: n || 5 });
  const grant = (c, productId) => admin.post(`/api/admin/accounts/${c.id}/grant`, { product_id: productId, note: 'בדיקה' });
  let r;

  // ---------- ההגדרות לא מקבלות יותר מ-100 ----------
  check('חבילות ברירת המחדל עד 100', db.prepare('SELECT MAX(max_players) AS n FROM products').get().n === 100);
  check('ניסיון עד 100', (await trial(101)).status === 400 && (await trial(100)).status === 200);
  check('חבילה עד 100', (await admin.put('/api/admin/products/1', { max_players: 101 })).status === 400);
  const coupon = { code: 'BIG', kind: 'free', value: 0, max_uses: null };
  check('קופון עד 100', (await admin.post('/api/admin/coupons', { ...coupon, max_players: 101 })).status === 400);

  // ---------- לפני ההתחלה, אחריה, ואחרי איפוס ----------
  const a = await user();
  const g = await newGame(a);
  await a.post(`/api/games/${g.id}/players`, { players: Array.from({ length: 150 }, (_, i) => ({ name: `ר${i}`, phone: phoneOf('21', i) })) });
  const lobby = await crowd(130, '21', g.code);
  check('130 שיחות יחד לפני ההתחלה: נכנסים 100', joined(g.id) === 100 && lobby.filter((c) => c.full).length === 30, joined(g.id));
  await a.put(`/api/games/${g.id}`, { name: 'x', max_players: 999, plan: 'event', free_players: 999, owner_id: 1 });
  check('שדות מזויפים בעריכת משחק לא נקלטים', row(g.id).max_players === null && row(g.id).free_players === 0 && row(g.id).owner_id === a.id, row(g.id));
  await a.post(`/api/games/${g.id}/start`);
  await crowd(30, '31', g.code);
  await hit('fake', phoneOf('31', 1), [['ans_1_3', '1']]);   // מתחזה לשיחה שכבר באמצע
  check('אחרי ההתחלה אין כניסה נוספת', joined(g.id) === 100, joined(g.id));
  await a.post(`/api/games/${g.id}/reset`);
  await crowd(40, '32', g.code);
  const back = [];
  for (const c of lobby.filter((x) => !x.full)) back.push(await press(c, 'None'));
  check('אחרי איפוס: 100, ומי שנשאר בחוץ שומע שהמשחק מלא', joined(g.id) === 100 && back.filter((c) => c.full).length === 40, [joined(g.id), back.filter((c) => c.full).length]);
  await trial(0);

  // ---------- נתונים ישנים במסד עם מספר גדול יותר ----------
  db.prepare('UPDATE products SET max_players = 200 WHERE id IN (3, 4)').run();
  for (const pid of [3, 4]) {
    const c = await user();
    const x = await newGame(c);
    await grant(c, pid);
    db.prepare('UPDATE purchases SET max_players = 200 WHERE account_id = ?').run(c.id);
    await crowd(120, `5${pid}`, x.code);
    const before = joined(x.id);
    r = await c.post(`/api/games/${x.id}/start`);
    db.prepare('UPDATE games SET max_players = 200 WHERE id = ?').run(x.id);
    await crowd(130, `5${pid}`, x.code);
    check(`חבילה ישנה של 200 (#${pid}): 100 לפני ואחרי ההתחלה`, before === 100 && r.status === 200 && joined(x.id) === 100, [before, r.status, joined(x.id)]);
  }
  await admin.post('/api/admin/coupons', { ...coupon, max_players: 100 });
  db.prepare("UPDATE coupons SET max_players = 500 WHERE code = 'BIG'").run();
  const cu = await user();
  await cu.post('/api/billing/checkout', { product_id: 1, code: 'BIG', coupon: 'BIG' });
  check('קופון ישן של 500 נותן 100', db.prepare('SELECT max_players AS n FROM purchases WHERE account_id = ?').get(cu.id)?.n === 100);

  // ---------- המנהלת ----------
  const own = await newGame(admin);
  await crowd(110, '57', own.code);
  r = await admin.post(`/api/games/${own.id}/start`);
  await crowd(120, '57', own.code);
  check('משחק רגיל של המנהלת: 100', r.status === 200 && joined(own.id) === 100, [r.status, joined(own.id)]);
  for (const how of ['start', 'restart']) {
    const c = await user();
    const x = await newGame(c);
    await grant(c, 1);
    r = await admin.post(`/api/games/${x.id}/${how}`);
    await crowd(40, how === 'start' ? '58' : '59', x.code);
    check(`המנהלת מפעילה משחק של לקוח (${how}): המגבלה של הלקוח נשמרת`, r.status === 200 && joined(x.id) === 30, [r.status, joined(x.id)]);
    check('והכרטיס שלו לא נוצל', db.prepare('SELECT game_id FROM purchases WHERE account_id = ?').get(c.id).game_id === null);
  }

  // ---------- התחלה מחדש ----------
  const d = await user();
  const old = await newGame(d);
  await grant(d, 2);
  await d.post(`/api/games/${old.id}/start`);
  await crowd(40, '61', old.code);
  r = await d.post(`/api/games/${old.id}/restart`);
  check('כרטיס בתוקף: התחלה מחדש עובדת כרגיל', r.status === 200 && joined(old.id) === 40 && row(old.id).max_players === 80, r.data?.error);
  await d.post(`/api/games/${old.id}/end`);
  db.prepare('UPDATE purchases SET valid_until = 1000 WHERE account_id = ?').run(d.id);
  check('כרטיס שפג: 402', (await d.post(`/api/games/${old.id}/restart`)).status === 402);
  await grant(d, 1);
  const pass = () => db.prepare('SELECT game_id FROM purchases WHERE account_id = ? ORDER BY id DESC LIMIT 1').get(d.id).game_id;
  r = await d.post(`/api/games/${old.id}/restart`);
  check('כרטיס חדש קטן ממספר השחקנים: לא מתחיל והכרטיס לא נוצל', r.status === 409 && row(old.id).status === 'ended' && pass() === null, r);
  await d.post(`/api/games/${old.id}/reset`);
  await crowd(40, '61', row(old.id).join_code);
  r = await d.post(`/api/games/${old.id}/start`);
  check('אחרי איפוס: לפי הכרטיס החדש, והוא נוצל', r.status === 200 && joined(old.id) === 30 && row(old.id).max_players === 30 && pass() === old.id, [r.status, joined(old.id)]);

  // ---------- שחזור מהארכיון ----------
  await trial(100);
  const y = await user();
  const gy = await newGame(y);
  const line = await crowd(100, '62', gy.code);
  await y.post(`/api/games/${gy.id}/start`);
  await y.post(`/api/games/${gy.id}/end`);
  for (const c of line) await hit(c.id, c.phone, [['hangup', 'yes']]);
  const ids = db.prepare('SELECT player_id AS id FROM game_players WHERE game_id = ? LIMIT 20').all(gy.id).map((x) => x.id);
  await y.post('/api/players/bulk-delete', { ids, with_results: true });
  await y.post(`/api/games/${gy.id}/restart`);
  await crowd(15, '63', row(gy.id).join_code);
  const archived = db.prepare("SELECT id FROM archive WHERE kind = 'player'").all().map((x) => x.id);
  r = await admin.post('/api/admin/archive/restore', { ids: archived });
  check('שחזור 20 שחקנים כשנשארו 5 מקומות: כולם חוזרים לאתר, 5 למשחק', archived.length === 20 && r.data.restored?.length === 20 && joined(gy.id) === 100, [archived.length, r.data.restored?.length, joined(gy.id)]);

  // ---------- משחק מורחב: המגבלה שלו, ולא 100 ----------
  const big = await newGame(admin);
  db.prepare("INSERT INTO big_games (game_id, capacity, created_at) VALUES (?, 120, '')").run(big.id);
  await crowd(130, '71', big.code);
  check('משחק מורחב ל-120: נכנסים 120', joined(big.id) === 120, joined(big.id));
}

run().catch((e) => { bad += 1; console.error(e); }).finally(() => {
  child?.kill();
  fs.rmSync(TMP, { recursive: true, force: true });
  console.log(`${total - bad}/${total} עברו`);
  process.exit(bad ? 1 : 0);
});
