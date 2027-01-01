// דף ההמתנה (POST /api/games/:id/wait { show, page }): לפני ההתחלה לא מקפיא כלום; באמצע שאלה מקפיא וממשיך עם אותו זמן בדיוק;
// משחק שהוקפא קודם נשאר מוקפא; הטקסטים נשמרים עם המשחק, על גבי הנוסח הכללי (/api/admin/wait-page). מסד זמני ופורט 4021. הפעלה: node tests/wait-page.js
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const WAIT = require('../shared/wait-page.json');
const ROOT = path.join(__dirname, '..');
const PORT = 4021;
const BASE = `http://127.0.0.1:${PORT}`;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'trivia-wait-'));
const ENV = {
  ...process.env, PORT: String(PORT), PASSWORD_POLICY: 'test', QUESTION_FLOW: 'off', DB_FILE: path.join(TMP, 't.db'), ADMIN_PASSWORD: 'pw', SESSION_SECRET: 's',
  YEMOT_TOKEN: 'tok', YEMOT_WAIT_SEC: '4', YEMOT_QUIET: '1', BOOM_DRAW_SHOW_MS: '0',
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, c, d) => { results.push({ name, ok: Boolean(c) }); console.log(`${c ? 'PASS' : 'FAIL'}  ${name}${c ? '' : '  →  ' + JSON.stringify(d ?? null).slice(0, 800)}`); };

let cookie = '';
async function api(method, url, body) {
  const opts = { method, headers: { cookie } };
  if (body !== undefined) { opts.body = JSON.stringify(body); opts.headers['content-type'] = 'application/json'; }
  const res = await fetch(BASE + url, opts);
  const set = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
  if (set.length) cookie = set.map((c) => c.split(';')[0]).join('; ');
  const text = await res.text();
  try { return { status: res.status, data: JSON.parse(text) }; } catch { return { status: res.status, data: text }; }
}
const ctl = async (gid, a, b) => { const r = await api('POST', `/api/games/${gid}/${a}`, b); if (r.status !== 200) throw new Error(`${a}: ${JSON.stringify(r.data)}`); return r.data; };
const host = async (gid) => (await api('GET', `/api/games/${gid}/host`)).data;
const report = async (gid) => (await api('GET', `/api/games/${gid}/report`)).data;

class Phone {
  constructor(phone, callId) {
    this.phone = phone;
    this.base = [['ApiCallId', callId], ['ApiPhone', phone], ['token', 'tok']];
    this.pairs = [];
    this.lastVar = null;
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
  await api('POST', '/api/login', { password: 'pw' });
  const num = async (text) => (await api('POST', '/api/questions', { text, type: 'number', answer_value: 80, scale: 'linear', tolerance: 10, time_limit_sec: 5 })).data;
  const qs = [await num('א'), await num('ב')];
  const G = (await api('POST', '/api/games', { name: 'wait', items: qs.map((q) => ({ question_id: q.id })), settings: { finalists: 2 } })).data;
  const gid = G.id;
  const wait = (show, page) => api('POST', `/api/games/${gid}/wait`, { show, page });
  const key = (await host(gid)).screen_key;
  const screen = async () => (await api('GET', `/api/screen/${gid}?k=${key}`)).data;

  // ---------- לפני ההתחלה ----------
  let h = (await wait(true)).data;
  check('draft: shown, nothing is frozen', h.wait?.kind === 'before' && h.wait.froze === false && !h.paused, h.wait);
  await ctl(gid, 'start');
  const P = [];
  for (let i = 0; i < 2; i++) {
    const ph = new Phone('05430' + String(i + 1).padStart(5, '0'), 'wait-' + i);
    await ph.send();
    await ph.press(G.join_code);
    P.push(ph);
  }
  h = await host(gid);
  check('lobby: players join behind the page', h.wait && h.players.length === 2, [h.wait, h.players?.length]);
  check('the screen gets the page', (await screen()).wait?.kind === 'before');
  const blocked = await api('POST', `/api/games/${gid}/chapter`);
  check('a chapter cannot open behind the page', blocked.status === 400 && /דף ההמתנה/.test(blocked.data.error), blocked);
  h = (await wait(false)).data;
  check('hidden: back to the same lobby', !h.wait && !h.paused && h.players.length === 2, h.wait);

  // ---------- טקסטים ----------
  const page = { before: { title: ' ערב טוב ', text: 'מיד' }, break: { title: 'x'.repeat(200), text: '' }, join: false };
  h = (await wait(undefined, page)).data;
  const w = h.game.settings.wait;
  check('texts saved, trimmed and limited, without showing the page', !h.wait && w.before.title === 'ערב טוב' && w.break.title.length === 60 && w.join === false, w);
  const put = await api('PUT', `/api/games/${gid}`, { name: 'wait', settings: { exact_bonus: 100 } });
  check('saving the game settings keeps the texts', put.data.settings?.wait?.before.title === 'ערב טוב', put.data.settings);

  // ---------- באמצע שאלה פתוחה ----------
  await ctl(gid, 'chapter');
  h = await ctl(gid, 'next');
  for (const ph of P) await ph.press('None');
  await P[0].press('80');
  await sleep(900);
  h = (await wait(true)).data;
  const leftAt = h.opened_at + 5000 - h.paused.at;
  check('open question: the page freezes the game', h.stage === 'open' && h.wait?.kind === 'break' && h.wait.froze && h.paused, [h.stage, h.wait]);
  await P[1].press('80');
  check('phones hear a break, and presses are not taken', /הפסקה קצרה/.test(P[1].last) && (await host(gid)).responses.length === 1, P[1].last);
  await sleep(6000);   // יותר מכל זמן השאלה
  h = await host(gid);
  check('still open long after its time', h.stage === 'open' && h.responses.length === 1, [h.stage, h.responses.length]);
  h = (await wait(false)).data;
  const left = h.opened_at + 5000 - h.server_now;
  check('resumed with exactly the time that was left', h.stage === 'open' && !h.paused && !h.wait && Math.abs(left - leftAt) < 60, [left, leftAt]);
  await P[1].press('None');
  await P[1].press('70');
  await sleep(leftAt + 1500);
  h = await host(gid);
  check('answers count again, and the question closes on time', h.stage !== 'open' && h.responses.length === 2, [h.stage, h.responses.length]);

  // ---------- משחק שכבר מוקפא ----------
  await ctl(gid, 'pause');
  h = (await wait(true)).data;
  check('already frozen: the freeze is not the page\'s', h.wait.froze === false && h.paused);
  h = (await wait(false)).data;
  check('hidden: stays frozen as before', !h.wait && h.paused, [h.wait, h.paused]);
  await wait(true);
  h = await ctl(gid, 'resume');
  check('resume also takes the page down', !h.wait && !h.paused, [h.wait, h.paused]);

  // ---------- סיום ----------
  const general = (await api('GET', '/api/admin/wait-page')).data.page;
  await api('PUT', '/api/admin/wait-page', { ...general, end_sec: 5 });
  await wait(true);
  h = await ctl(gid, 'end');
  check('ending takes the page down', !h.wait && h.game.status === 'ended', h.wait);
  const shown = h.server_now;
  check('the winners are shown first', !(await screen()).wait);
  while (!(await host(gid)).wait && Date.now() - shown < 9000) await sleep(200);
  h = await host(gid);
  const took = h.server_now - shown;
  check('then the closing screen comes up by itself, after the time that was set', h.wait?.kind === 'end' && !h.paused && took >= 4800 && took < 6500, [h.wait, took]);
  check('the screen gets it', (await screen()).wait?.kind === 'end' && (await screen()).wait_page?.end.title === WAIT.end.title);
  h = (await wait(false)).data;
  check('back to the winners', !h.wait && h.game.status === 'ended', h.wait);
  await sleep(5500);
  check('and they stay until asked otherwise', !(await host(gid)).wait);
  check('shown again on request', (await wait(true)).data.wait?.kind === 'end');
  await wait(false);
  child.kill();
  await new Promise((ok) => { child.once('exit', ok); });
  await startServer();
  check('an ended game after a server restart: the closing screen', (await screen()).wait?.kind === 'end');
  h = await ctl(gid, 'restart');
  check('restart takes the closing screen down', !h.wait && h.game.status === 'live', h.wait);

  // ---------- מסך הסיום: אף אחד לא משנה אותו במשחק ----------
  const admin = cookie;
  cookie = '';
  const up = await api('POST', '/api/signup', { name: 'לקוח', email: 'c@test.local', password: 'password1', accept: true });
  const mineToo = { before: { title: 'שלנו', text: '' }, end: { title: 'אחר', text: '', backdrop: 'hall' }, site: false, end_sec: 600 };
  const made = await api('POST', '/api/games', { name: 'mine', settings: { wait: mineToo } });
  const mine = made.data.id;
  const pageOf = async (id) => (await host(id)).wait_page;
  const same = (p) => p.before.title === 'שלנו' && p.end.title === WAIT.end.title && p.end.backdrop === '' && p.site === true && p.end_sec === 5;
  let st = await pageOf(mine);
  check('customer: a new game keeps only its waiting pages', same(st), [up.status, st]);
  await api('POST', `/api/games/${mine}/wait`, { page: mineToo });
  st = await pageOf(mine);
  check('customer: not through the page editor', same(st), st);
  await api('PUT', `/api/games/${mine}`, { name: 'mine', settings: { wait: mineToo } });
  st = await pageOf(mine);
  check('customer: not through the game settings', same(st), st);
  const customer = cookie;
  cookie = admin;
  await api('POST', `/api/games/${mine}/wait`, { page: mineToo });
  st = await pageOf(mine);
  check('not even the manager, in a single game', same(st), st);
  cookie = customer;

  // ---------- הנוסח הכללי לכל המשחקים ----------
  check('customer: no access to the general texts', (await api('GET', '/api/admin/wait-page')).status === 403 && (await api('PUT', '/api/admin/wait-page', {})).status === 403);
  cookie = admin;
  const fresh = (await api('POST', '/api/games', { name: 'fresh' })).data.id;
  const def = (await api('GET', '/api/admin/wait-page')).data.page;
  // נוסח שנשמר במשחק בלי שינוי (כמו בגרסה הקודמת, כשנשמר הכול) לא נחשב נוסח משלו
  await api('POST', `/api/games/${fresh}/wait`, { page: { ...def, before: { title: 'רק כאן', text: '' } } });
  const put2 = await api('PUT', '/api/admin/wait-page', { ...def, end: { title: 'תודה לכולם', text: 'שבת שלום', backdrop: 'silk' }, join: false });
  check('general texts saved', put2.status === 200 && put2.data.page.end.title === 'תודה לכולם' && put2.data.page.join === false && put2.data.page.end.backdrop === 'silk', put2);
  st = await pageOf(fresh);
  check('they reach every game that has none of its own', st.end.title === 'תודה לכולם' && st.end.text === 'שבת שלום' && st.join === false && st.end.backdrop === 'silk' && st.before.backdrop === '', st);
  check('what was written for one game stays', st.before.title === 'רק כאן' && (await pageOf(mine)).before.title === 'שלנו' && (await pageOf(mine)).end.title === 'תודה לכולם', st);
  await api('POST', `/api/games/${fresh}/wait`, { page: { ...st, before: def.before } });
  await api('PUT', '/api/admin/wait-page', { ...def, before: { title: 'מיד', text: '', backdrop: 'nope' } });
  st = await pageOf(fresh);
  check('back to the general text: follows it again; an unknown background is ignored', st.before.title === 'מיד' && st.end.title === def.end.title && st.before.backdrop === '', st);
  await api('POST', `/api/games/${fresh}/wait`, { page: { ...st, before: { ...st.before, backdrop: 'hall' }, break: { ...st.break, backdrop: 'backdrop-aa.jpg' } } });
  await api('PUT', '/api/admin/wait-page', { ...def, before: { title: 'ביי', text: '', backdrop: 'dusk' } });
  st = await pageOf(fresh);
  check('a background of one game stays, and its text still follows the general one', st.before.backdrop === 'hall' && st.before.title === 'ביי' && st.break.backdrop === '', st);
  const opt = (await api('GET', `/api/games/${fresh}/wait`)).data;
  check('the editor gets the general page and the uploaded backgrounds', opt.base?.before.title === 'ביי' && Array.isArray(opt.uploads), opt);
  cookie = customer;
  check('customer: not of someone else\'s game', (await api('GET', `/api/games/${fresh}/wait`)).status === 404);
}

(async () => {
  try {
    await startServer();
    await run();
  } catch (err) {
    console.error(err);
    results.push({ name: 'crash', ok: false });
  } finally {
    if (child) child.kill();
  }
  const failed = results.filter((r) => !r.ok).length;
  if (failed && child) console.log(child.log.slice(-3000));
  console.log(`\n${results.length - failed}/${results.length} wait page checks passed`);
  process.exit(failed ? 1 : 0);
})();
