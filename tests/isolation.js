// הפרדה מלאה בין לקוחות: אף פרט של לקוח אחד לא מגיע ללקוח אחר – בדפים, בלוח המנחה, במסך ההקרנה, בדוחות, בריצות שמורות ובטלפון.
// לכל דבר שלקוח א יוצר יש סימן ייחודי (SOD-A), ובודקים שהוא לא מופיע באף תשובה שלקוח ב מקבל. מסד זמני. הפעלה: node tests/isolation.js
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { DatabaseSync } = require('node:sqlite');

const ROOT = path.join(__dirname, '..');
const PORT = 3991;
const BASE = `http://127.0.0.1:${PORT}`;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'trivia-isolation-'));
const DB = path.join(TMP, 't.db');
const ENV = { ...process.env, PORT: String(PORT), PASSWORD_POLICY: 'test', QUESTION_FLOW: 'off', DB_FILE: DB, ADMIN_PASSWORD: 'pw', ADMIN_EMAIL: 'boss@test.local',
  SESSION_SECRET: 's', YEMOT_TOKEN: 'tok', YEMOT_WAIT_SEC: '4', YEMOT_QUIET: '1', PUBLIC_URL: 'http://app.test', BREVO_API_KEY: '', NODE_ENV: 'test', PAYMENT_PROVIDER: 'mock' };
const SOD = 'SOD-A';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, c, d) => { results.push(Boolean(c)); console.log(`${c ? 'PASS' : 'FAIL'}  ${name}${c ? '' : '  →  ' + String(JSON.stringify(d)).slice(0, 600)}`); };

class Client {
  constructor() { this.cookie = ''; }
  async api(method, url, body) {
    const form = body instanceof FormData;
    const res = await fetch(BASE + url, { method, redirect: 'manual',
      headers: { ...(body !== undefined && !form ? { 'Content-Type': 'application/json' } : {}), ...(this.cookie ? { Cookie: this.cookie } : {}) },
      body: body === undefined ? undefined : form ? body : JSON.stringify(body) });
    const set = res.headers.getSetCookie();
    if (set.length) this.cookie = set.map((c) => c.split(';')[0]).join('; ');
    const text = await res.text();
    let data = text; try { data = JSON.parse(text); } catch { /* טקסט */ }
    return { status: res.status, data, text };
  }
  get(u) { return this.api('GET', u); }
  post(u, b = {}) { return this.api('POST', u, b); }
  put(u, b = {}) { return this.api('PUT', u, b); }
  del(u) { return this.api('DELETE', u); }
}
let calls = 0;
class Phone {
  constructor(phone) { this.base = [['ApiCallId', `c${++calls}`], ['ApiPhone', phone], ['token', 'tok']]; this.pairs = []; }
  async send() {
    this.last = await (await fetch(`${BASE}/yemot?${new URLSearchParams([...this.base, ...this.pairs])}`)).text();
    this.lastVar = (this.last.match(/read=[^=]*=([^,]+),/) || [])[1];
    return this.last;
  }
  press(v) { if (this.lastVar) this.pairs.push([this.lastVar, String(v)]); return this.send(); }
  async join(code) { await this.send(); return this.press(code); }
  hangup() { return fetch(`${BASE}/yemot?${new URLSearchParams([...this.base, ...this.pairs, ['hangup', 'yes']])}`).then((r) => r.text()); }
}
let child = null;
async function start() {
  child = spawn(process.execPath, ['server.js'], { cwd: ROOT, env: ENV, stdio: ['ignore', 'pipe', 'pipe'] });
  child.log = '';
  child.stdout.on('data', (d) => { child.log += d; });
  child.stderr.on('data', (d) => { child.log += d; });
  for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/api/health')).ok) return; } catch { /* עולה */ } await sleep(150); }
  throw new Error('server did not start');
}
const stop = () => new Promise((r) => { child.once('exit', r); child.kill(); });

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const phone = '0531111111';

async function run() {
  const admin = new Client(); const A = new Client(); const B = new Client(); const anon = new Client();
  await admin.post('/api/login', { password: 'pw' });
  await A.post('/api/signup', { name: `${SOD} חשבון`, email: 'sod-a@test.local', password: 'password1', accept: true });
  await B.post('/api/signup', { name: 'ב', email: 'b@test.local', password: 'password2', accept: true });
  const accounts = (await admin.get('/api/admin/accounts')).data;
  const idOf = (mail) => (accounts.accounts || accounts.items || accounts).find((a) => a.email === mail).id;
  const [aid, bid] = [idOf('sod-a@test.local'), idOf('b@test.local')];
  await admin.put('/api/admin/settings', { trial_enabled: true, trial_players: 20 });
  const mk = async (c, mark) => {
    const q = (await c.post('/api/questions', { text: `${mark} שאלה`, category: `${mark} קטגוריה`, type: 'choice', options: [{ text: `${mark} כן`, percent: 100 }, { text: 'לא', percent: 0 }] })).data;
    const g = (await c.post('/api/games', { name: `${mark} משחק`, question_ids: [q.id] })).data;
    return { q, g: (await admin.get(`/api/games/${g.id}`)).data };
  };
  const a = await mk(A, SOD); const b = await mk(B, 'BBB');
  const clean = (r) => !r.text.includes(SOD) && !/חשבון אחר|חשבונות אחרים|לקוח אחר/.test(r.text);

  // לקוח א: שחקן עם שם, תמונה, ומשחק ששוחק ואופס (ריצה שמורה)
  await A.post(`/api/games/${a.g.id}/players`, { players: [{ name: `${SOD} כינוי פרטי`, phone }] });
  const pa = (await A.get('/api/players')).data[0];
  const fd = new FormData(); fd.append('file', new Blob([PNG], { type: 'image/png' }), 'a.png');
  const pic = (await A.api('POST', `/api/players/${pa.id}/avatar`, fd)).data.avatar?.url;
  check('A has a named player with a photo', pa.name.includes(SOD) && Boolean(pic), pa);
  await A.post('/api/tickets', { topic: 'general', subject: `${SOD} פנייה`, body: `${SOD} תוכן` });

  // ---------- אותו אדם מתקשר למשחק של ב ----------
  const call = new Phone(phone);
  const heard = await call.join(b.g.join_code);
  let h = await B.get(`/api/games/${b.g.id}/host`);
  check('caller known to A joins B game under an automatic name', h.data.players.length === 1 && h.data.players[0].name === 'שחקן 1111' && clean(h), h.data.players);
  check('…without the photo or icon of A', !h.text.includes(pic) && !h.data.players[0].avatar.url, h.data.players);
  check('…and nothing of A is said on the phone', !heard.includes(SOD));
  check('A still sees the private name and photo', (await A.get('/api/players')).data[0].name.includes(SOD) && (await A.get('/api/players')).data[0].avatar.url === pic);
  const screen = await anon.get(`/api/screen/${b.g.id}?k=${h.data.screen_key}`);
  check('projector screen of B: nothing of A', screen.status === 200 && clean(screen), screen.status);

  // ---------- עריכה, תמונה, אייקון, ייבוא – אצל ב בלבד ----------
  const pb = (await B.get('/api/players')).data[0];
  let r = await B.put(`/api/players/${pb.id}`, { name: 'אצל ב', phone, avatar_text: '🔥', avatar_color: '#D35400' });
  check('B names the player for B, no hint about A', r.status === 200 && r.data.name === 'אצל ב' && clean(r), r);
  const fb = new FormData(); fb.append('file', new Blob([PNG], { type: 'image/png' }), 'b.png');
  r = await B.api('POST', `/api/players/${pb.id}/avatar`, fb);
  check('B uploads a photo for B', r.status === 200 && r.data.avatar.url && r.data.avatar.url !== pic && clean(r), r);
  const seenA = (await A.get('/api/players')).data[0];
  check('A sees no change', seenA.name.includes(SOD) && seenA.avatar.url === pic && seenA.avatar_text === '', seenA);
  await B.del(`/api/players/${pb.id}/avatar`);
  check('removing the photo at B leaves the photo of A', (await A.get('/api/players')).data[0].avatar.url === pic && (await anon.get(pic)).status === 200);
  r = await B.put(`/api/players/${pb.id}`, { name: 'אצל ב', phone: '0537777777' });
  check('phone of someone who called: refused without mentioning others', r.status === 400 && clean(r), r);
  r = await B.post('/api/players/auto-icons', { ids: [pb.id], replace: true });
  check('auto icons at B do not reach A', r.data.assigned === 1 && clean(r) && (await A.get('/api/players')).data[0].avatar_text === '', r);
  r = await B.post('/api/players/reset-points', { ids: [pb.id] });
  check('reset points answer: nothing of A', clean(r), r);

  // ---------- לקוח ב מנסה להגיע ישירות לדברים של א ----------
  const tid = (await A.get('/api/tickets')).data;
  const t = (tid.tickets || tid.items || tid)[0];
  const denied = [
    ['GET', `/api/games/${a.g.id}`], ['GET', `/api/games/${a.g.id}/host`], ['GET', `/api/games/${a.g.id}/report`], ['GET', `/api/games/${a.g.id}/runs`],
    ['GET', `/api/games/${a.g.id}/presses`], ['GET', `/api/games/${a.g.id}/yemot-log`], ['PUT', `/api/games/${a.g.id}`, { name: 'x' }], ['DELETE', `/api/games/${a.g.id}`],
    ['POST', `/api/games/${a.g.id}/start`], ['POST', `/api/games/${a.g.id}/players`, { players: [{ name: 'x', phone: '0530000000' }] }],
    ['GET', `/api/players?game=${a.g.id}`], ['GET', `/api/players/${pa.id}/icons?game=${a.g.id}`],
    ['PUT', `/api/questions/${a.q.id}`, { text: 'x', type: 'choice', options: [{ text: 'א', percent: 100 }, { text: 'ב', percent: 0 }] }], ['DELETE', `/api/questions/${a.q.id}`],
    ['POST', `/api/questions/${a.q.id}/keep`, { ids: [b.q.id] }], ['GET', `/api/tickets/${t?.id}`], ['POST', `/api/tickets/${t?.id}/messages`, { body: 'x' }],
    ['GET', `/api/screen/${a.g.id}`], ['GET', '/api/admin/accounts'], ['GET', '/api/admin/games'], ['GET', '/api/admin/mails'], ['GET', '/api/admin/tickets'], ['GET', '/api/admin/purchases'],
    ['GET', '/api/admin/archive'], ['GET', '/api/admin/coupons'], ['GET', '/api/admin/audit'], ['GET', '/api/admin/library'],
  ];
  for (const [m, u, body] of denied) {
    r = await B.api(m, u, body);
    check(`B is refused: ${m} ${u.replace(/\d+/g, 'N')}`, [400, 403, 404].includes(r.status) && !r.text.includes(SOD), { s: r.status, t: r.text.slice(0, 200) });
  }
  r = await B.put(`/api/games/${b.g.id}`, { name: 'BBB', question_ids: [b.q.id, a.q.id] });
  check('B cannot put a question of A in a game', r.status === 400 && !r.text.includes(SOD), r);
  r = await B.post(`/api/questions/${b.q.id}/keep`, { ids: [a.q.id] });
  check('merging does not touch a question of A', !r.text.includes(SOD) && (await A.get('/api/questions')).data.total === 1, r);
  r = await admin.put(`/api/games/${b.g.id}`, { name: 'BBB', question_ids: [b.q.id, a.q.id] });
  check('even the admin cannot put a question of A in a game of B', r.status === 400, r);

  // ---------- כל רשימה שלקוח ב יכול לפתוח ----------
  for (const u of ['/api/me', '/api/boot', '/api/games', '/api/games?owner=all', `/api/games?owner=${aid}`, '/api/players', '/api/players?owner=all', '/api/players?owner=none', `/api/players?owner=${aid}`,
    `/api/players?games=${a.g.id}`, `/api/players?games=!${a.g.id}`, '/api/questions', '/api/questions?owner=all', `/api/questions?owner=${aid}`, `/api/questions?q=${SOD}`, '/api/questions/categories',
    '/api/questions/categories?owner=all', '/api/questions/export.xlsx?owner=all', '/api/tickets', '/api/tickets/badge', '/api/billing', '/api/ideas', '/api/ideas/games', '/api/public/promos',
    `/api/games/${b.g.id}`, `/api/games/${b.g.id}/host`, `/api/games/${b.g.id}/report`, `/api/games/${b.g.id}/runs`, `/api/games/${b.g.id}/presses`, `/api/games/${b.g.id}/yemot-log`]) {
    r = await B.get(u);
    check(`nothing of A in ${u.replace(/\d+/g, 'N')}`, !r.text.includes(SOD) && !r.text.includes(pic), r.text.slice(Math.max(0, r.text.indexOf(SOD) - 200), r.text.indexOf(SOD) + 100));
  }

  // ---------- קוד חלקי: זר לא נופל למשחק של משפחה אחרת ----------
  await call.hangup();
  const stranger = new Phone('0538888888');
  const code = String(b.g.join_code);
  const part = code.slice(0, code.length - 1);
  await stranger.join(part);
  check('stranger with a partial code does not enter', (await B.get(`/api/games/${b.g.id}/host`)).data.players.length === 1);
  await stranger.hangup();
  const known = new Phone(phone);
  check('a registered player with a partial code still enters', (await known.join(part)).includes('חזרתם'), known.last);
  await known.hangup();

  // ---------- מחיקה אצל ב לא נוגעת בא ----------
  await sleep(200);
  r = await B.post('/api/players/bulk-delete', { ids: [pb.id], with_results: true });
  check('B deletes a player that A also has', r.data.deleted === 1 && clean(r) && (await B.get('/api/players')).data.length === 0, r);
  check('A keeps the player, the name and the photo', (await A.get('/api/players')).data[0]?.name.includes(SOD) && (await anon.get(pic)).status === 200);
  const arch = (await admin.get('/api/admin/archive?tab=player')).data;
  const back = await admin.post('/api/admin/archive/restore', { ids: [(arch.items || arch.entries || arch)[0].id] });
  check('restoring it returns it to B only', back.status === 200 && (await B.get('/api/players')).data.map((p) => p.name).join() === 'אצל ב' && (await A.get('/api/players')).data.length === 1, back);

  // ---------- נתונים מלפני ההפרדה: שורה אחת לכולם, וריצה שמורה עם השם של א ----------
  await stop();
  const db = new DatabaseSync(DB);
  db.exec("DROP TABLE player_names; DELETE FROM app_settings WHERE key = 'player_names_runs'; DELETE FROM players WHERE phone LIKE '%#%'");
  db.prepare('INSERT OR IGNORE INTO game_players (game_id, player_id, joined_at) VALUES (?, ?, ?)').run(b.g.id, pa.id, '2099-01-01 00:00:00');
  const rep = { game: {}, settings: {}, items: [], chapters: [], standings: [], answers: [], players: [{ id: pa.id, name: `${SOD} כינוי פרטי`, avatar: { url: pic } }], team_rounds: [{ top: [`${SOD} כינוי פרטי`] }] };
  const runRow = (gid, owner) => db.prepare(`INSERT INTO game_runs (game_id, account_id, run_no, how, started_at, players, answers, chapters, top, report, saved_at)
    VALUES (?, ?, 1, 'reset', '2099-01-01 00:00:00', 1, 0, 0, ?, ?, '2099-01-01 00:00:00')`).run(gid, owner, JSON.stringify([{ name: `${SOD} כינוי פרטי` }]), JSON.stringify(rep));
  runRow(b.g.id, bid); runRow(a.g.id, aid);
  db.close();
  await start();
  r = await B.get('/api/players');
  check('old data: B stops seeing the name and photo of A', r.data.length === 1 && r.data[0].name === 'שחקן 1111' && !r.text.includes(pic), r.data);
  check('old data: the database is backed up first', fs.readdirSync(TMP).some((f) => /^backup-.*\.db$/.test(f)) || /backup-.*\.db/.test(child.log), child.log.slice(-400));
  check('old data: A keeps them', (await A.get('/api/players')).data[0].name.includes(SOD) && (await A.get('/api/players')).data[0].avatar.url === pic);
  const runs = await B.get(`/api/games/${b.g.id}/runs`);
  const saved = await B.get(`/api/games/${b.g.id}/runs/${runs.data[0]?.id}`);
  check('old data: saved runs of B too', runs.data.length === 1 && clean(runs) && saved.status === 200 && !saved.text.includes(SOD) && !saved.text.includes(pic), saved.data);
  const ra = await A.get(`/api/games/${a.g.id}/runs`);
  check('old data: saved runs of A are untouched', ra.text.includes(SOD), ra.data);
}

(async () => {
  await start();
  try { await run(); } catch (err) { check('no exception', false, err.stack); }
  if (results.includes(false)) console.log('---- server log ----\n' + child.log.slice(-3000));
  child.kill();
  await sleep(200);
  fs.rmSync(TMP, { recursive: true, force: true });
  console.log(`\n${results.filter(Boolean).length}/${results.length} isolation checks passed`);
  process.exit(results.includes(false) ? 1 : 0);
})();
