// ריצות קודמות: "איפוס" ו"התחלה מחדש" שומרים את התוצאות של הריצה אצל בעל המשחק במקום למחוק (services/gameRuns.js).
// וגם יומן ההקשות של ימות: "ניקוי" רק מסתיר מהלקוח, והקבצים נמחקים אוטומטית אחרי 90 יום.
// מסד זמני ופורט 3972 – לא נוגע במסד האמיתי. הפעלה: node tests/game-runs.js
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const PORT = 3972;
const BASE = `http://127.0.0.1:${PORT}`;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'trivia-runs-'));
const ENV = {
  ...process.env, PORT: String(PORT), PASSWORD_POLICY: 'test', QUESTION_FLOW: 'off', DB_FILE: path.join(TMP, 't.db'), ADMIN_PASSWORD: 'pw', ADMIN_EMAIL: 'boss@test.local',
  SESSION_SECRET: 's', YEMOT_TOKEN: 'tok', YEMOT_WAIT_SEC: '4', YEMOT_QUIET: '1', PUBLIC_URL: 'http://app.test',
  BREVO_API_KEY: '', NODE_ENV: 'test', PAYMENT_PROVIDER: 'mock',
};
const { localDate } = require('../tz');
const LOG_DIR = path.join(TMP, 'yemot-log');
const dayAgo = (n) => localDate(new Date(Date.now() - n * 86400000));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, c, d) => { results.push(Boolean(c)); console.log(`${c ? 'PASS' : 'FAIL'}  ${name}${c ? '' : '  →  ' + JSON.stringify(d).slice(0, 600)}`); };

class Client {
  constructor() { this.cookie = ''; }
  async api(method, url, body) {
    const opts = { method, headers: { cookie: this.cookie } };
    if (body !== undefined) { opts.body = JSON.stringify(body); opts.headers['content-type'] = 'application/json'; }
    const res = await fetch(BASE + url, opts);
    const set = res.headers.getSetCookie();
    if (set.length) this.cookie = set.map((c) => c.split(';')[0]).join('; ');
    const text = await res.text();
    try { return { status: res.status, data: JSON.parse(text) }; } catch { return { status: res.status, data: text }; }
  }
  get(u) { return this.api('GET', u); }
  post(u, b = {}) { return this.api('POST', u, b); }
}

// שיחה מימות: מחייג, מקיש את הקוד, ואפשר להמשיך ללחוץ
class Phone {
  constructor(phone, callId) { this.base = [['ApiCallId', callId], ['ApiPhone', phone], ['token', 'tok']]; this.pairs = []; }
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
  const admin = new Client(); const A = new Client(); const B = new Client();
  await admin.post('/api/login', { password: 'pw' });
  await A.post('/api/signup', { name: 'א', email: 'a@test.local', password: 'password1', accept: true });
  await B.post('/api/signup', { name: 'ב', email: 'b@test.local', password: 'password2', accept: true });
  const host = async (gid) => (await admin.get(`/api/games/${gid}/host`)).data;
  const untilStage = async (gid, stage) => {
    for (let i = 0; i < 60; i++) { if ((await host(gid)).stage === stage) return true; await sleep(250); }
    return false;
  };

  // משחק של הלקוח א (המנהלת מפעילה – בלי תשלום)
  const choice = (await A.post('/api/questions', { text: 'שאלה', type: 'choice', options: [{ text: 'א', percent: 100 }, { text: 'ב', percent: 0 }] })).data;
  const g = (await A.post('/api/games', { name: 'ערב בדיקה', question_ids: [choice.id] })).data;
  await A.post(`/api/games/${g.id}/players`, { players: [{ name: 'ראובן', phone: '0521111111' }, { name: 'שמעון', phone: '0522222222' }] });

  // ריצה: שני שחקנים עונים על שאלה
  const play = async (tag, digits) => {
    const code = (await admin.get(`/api/games/${g.id}`)).data.join_code;
    const p1 = new Phone('0521111111', `${tag}1`);
    const p2 = new Phone('0522222222', `${tag}2`);
    await p1.join(code); await p2.join(code);
    await admin.post(`/api/games/${g.id}/chapter`);
    await admin.post(`/api/games/${g.id}/next`);
    const open = await untilStage(g.id, 'open');
    await p1.send(); await p1.press(digits[0]);
    await p2.send(); await p2.press(digits[1]);
    await admin.post(`/api/games/${g.id}/reveal`);
    await p1.hangup(); await p2.hangup();
    return open;
  };

  // ---------- טיוטה בלי תוצאות: איפוס לא שומר ריצה ריקה ----------
  await A.post(`/api/games/${g.id}/reset`);
  let r = await A.get(`/api/games/${g.id}/runs`);
  check('reset of an empty draft saves no run', r.status === 200 && Array.isArray(r.data) && r.data.length === 0, r);

  // ---------- ריצה 1, ואז "התחלה מחדש" ----------
  await admin.post(`/api/games/${g.id}/start`);
  check('run 1: question opens', await play('a', ['1', '2']));
  const rep1 = (await A.get(`/api/games/${g.id}/report`)).data;
  check('run 1: answers in the current report', rep1.answers.length === 2 && rep1.players.length === 2, rep1.answers);
  const presses1 = (await A.get(`/api/games/${g.id}/presses`)).data;
  check('run 1: presses of the current run', Array.isArray(presses1) && presses1.length > 0, presses1.length);
  // התחלה מחדש של משחק פעיל דורשת זכאות (כרטיס) – כאן המנהלת מפעילה
  r = await admin.post(`/api/games/${g.id}/restart`);
  check('restart works', r.status === 200, r);
  r = await A.get(`/api/games/${g.id}/runs`);
  const run1 = r.data[0];
  check('restart saved run 1 (how=restart, counts, top)', r.data.length === 1 && run1.run_no === 1 && run1.how === 'restart'
    && run1.players === 2 && run1.answers === 2 && run1.chapters === 1 && run1.top.length === 2 && run1.top[0].name === 'ראובן', r.data);
  check('run list has no heavy report', run1.report === undefined, Object.keys(run1));
  const IL = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/;
  check('run times in Israel time text (chapter ms converted)', IL.test(run1.started_at) && IL.test(run1.ended_at) && run1.started_at <= run1.ended_at, run1);
  const cur = (await A.get(`/api/games/${g.id}/report`)).data;
  check('after restart: the current report is clean, players kept', cur.answers.length === 0 && cur.chapters.length === 0 && cur.players.length === 2, cur);
  r = await A.get(`/api/games/${g.id}/runs/${run1.id}`);
  check('run 1 report: same as before the restart', r.status === 200 && r.data.answers.length === 2 && r.data.players.length === 2
    && r.data.players[0].evening_score === rep1.players[0].evening_score && r.data.run.id === run1.id && r.data.items.length === 1, r.data.run);
  r = await A.get(`/api/games/${g.id}/presses?run=${run1.id}`);
  check('run 1 presses: only from run 1', r.data.length === presses1.length, { run: r.data.length, before: presses1.length });
  check('current presses: empty after restart', (await A.get(`/api/games/${g.id}/presses`)).data.length === 0);

  // ---------- ריצה 2, ואז "איפוס" ----------
  check('run 2: question opens', await play('b', ['2', '1']));
  r = await A.post(`/api/games/${g.id}/reset`);
  check('reset works', r.status === 200 && r.data.game?.status === 'draft', r.data.game);
  r = await A.get(`/api/games/${g.id}/runs`);
  const run2 = r.data[0];
  check('reset saved run 2 (newest first, how=reset)', r.data.length === 2 && run2.run_no === 2 && run2.how === 'reset' && run2.answers === 2
    && run2.top[0].name === 'שמעון', r.data);
  r = await A.get(`/api/games/${g.id}/runs/${run2.id}`);
  check('run 2 report kept the players (removed from the game by the reset)', r.data.players.length === 2 && r.data.answers.length === 2, r.data.players);
  check('current presses after reset: only the new run', (await A.get(`/api/games/${g.id}/presses?run=${run2.id}`)).data.length > 0
    && (await A.get(`/api/games/${g.id}/presses`)).data.length === 0);

  // ---------- יומן ההקשות: מחיקה אוטומטית אחרי 90 יום, וניקוי = הסתרה מהלקוח ----------
  check('log file older than 90 days deleted on startup', !fs.existsSync(path.join(LOG_DIR, `${dayAgo(200)}.jsonl`)));
  check('log file from 10 days ago kept', fs.existsSync(path.join(LOG_DIR, `${dayAgo(10)}.jsonl`)));
  check('report tells how long the log is kept', (await A.get(`/api/games/${g.id}/report`)).data.press_log_days === 90);
  const linesOf = () => fs.readdirSync(LOG_DIR).reduce((n, f) => n + fs.readFileSync(path.join(LOG_DIR, f), 'utf8').split('\n')
    .filter((l) => l && JSON.parse(l).game === g.id).length, 0);
  const onDisk = linesOf();
  const seen2 = (await A.get(`/api/games/${g.id}/presses?run=${run2.id}`)).data.length;
  r = await A.api('DELETE', `/api/games/${g.id}/presses`);
  check('customer clears the press log → hidden count', r.status === 200 && r.data.hidden > 0 && r.data.keep_days === 90, r.data);
  check('nothing deleted from the log files', linesOf() === onDisk, { before: onDisk, after: linesOf() });
  check('customer no longer sees the cleared presses', (await A.get(`/api/games/${g.id}/presses?run=${run2.id}`)).data.length === 0);
  check('customer live yemot log is cleared too', (await A.get(`/api/games/${g.id}/yemot-log`)).data.length === 0);
  r = await admin.get(`/api/games/${g.id}/presses?run=${run2.id}`);
  check('admin still sees them, marked hidden', r.data.length === seen2 && r.data.every((e) => e.hidden === true), r.data.length);
  check('admin live yemot log still has them', (await admin.get(`/api/games/${g.id}/yemot-log`)).data.length > 0);
  check('other customer cannot clear → 404', (await B.api('DELETE', `/api/games/${g.id}/presses`)).status === 404);
  // הקשות חדשות אחרי הניקוי – מוצגות ללקוח
  await admin.post(`/api/games/${g.id}/start`);
  const ph = new Phone('0521111111', 'c1');
  await ph.join((await admin.get(`/api/games/${g.id}`)).data.join_code);
  await ph.hangup();
  r = await A.get(`/api/games/${g.id}/presses`);
  check('new presses after the clear are visible to the customer', r.data.length > 0 && r.data.every((e) => !e.hidden), r.data.length);
  await admin.post(`/api/games/${g.id}/end`);

  // ---------- הרשאות ----------
  check('other customer cannot list runs → 404', (await B.get(`/api/games/${g.id}/runs`)).status === 404);
  check('other customer cannot read a run → 404', (await B.get(`/api/games/${g.id}/runs/${run1.id}`)).status === 404);
  check('other customer cannot delete a run → 404', (await B.api('DELETE', `/api/games/${g.id}/runs/${run1.id}`)).status === 404);
  const g2 = (await A.post('/api/games', { name: 'משחק אחר', question_ids: [choice.id] })).data;
  check('run of another game → 404', (await A.get(`/api/games/${g2.id}/runs/${run1.id}`)).status === 404);
  check('admin sees the runs', (await admin.get(`/api/games/${g.id}/runs`)).data.length === 2);

  // ---------- מחיקת ריצה → ארכיון → שחזור ----------
  r = await A.api('DELETE', `/api/games/${g.id}/runs/${run1.id}`);
  check('customer deletes run 1 → archived', r.status === 200 && r.data.archived === true && r.data.archive_id > 0, r);
  check('run 1 gone from the game', (await A.get(`/api/games/${g.id}/runs`)).data.map((x) => x.id).join() === String(run2.id));
  r = await admin.get('/api/admin/archive?tab=game_run');
  const entry = r.data.items?.[0];
  check('archive tab game_run lists it (customer, owner A)', r.status === 200 && r.data.items.length === 1 && entry.ref_id === run1.id
    && entry.reason === 'customer' && entry.owner_email === 'a@test.local' && /ריצה 1/.test(entry.title), r.data);
  check('archive summary counts runs', r.data.summary?.game_run === 1, r.data.summary);
  r = await admin.get(`/api/admin/archive/${entry.id}`);
  check('archive entry holds the full run report', r.status === 200 && JSON.parse(r.data.data.rows.game_runs[0].report).answers.length === 2, Object.keys(r.data));
  r = await admin.post('/api/admin/archive/restore', { ids: [entry.id] });
  check('restore run 1', r.status === 200 && r.data.restored.length === 1, r.data);
  r = await A.get(`/api/games/${g.id}/runs/${run1.id}`);
  check('run 1 is back, same id and report', r.status === 200 && r.data.answers.length === 2 && r.data.run.run_no === 1, r.data.run);

  // ---------- מחיקת המשחק: הריצות עוברות איתו לארכיון וחוזרות איתו ----------
  r = await A.api('DELETE', `/api/games/${g.id}`);
  check('delete the game', r.status === 200, r);
  r = await admin.get('/api/admin/archive?tab=game');
  const gEntry = r.data.items.find((x) => x.ref_id === g.id);
  check('game archive entry counts its runs', gEntry && gEntry.counts?.runs === 2, gEntry);
  r = await admin.post('/api/admin/archive/restore', { ids: [gEntry.id] });
  check('restore the game', r.data.restored.length === 1, r.data);
  r = await A.get(`/api/games/${g.id}/runs`);
  check('the game came back with both runs', r.status === 200 && r.data.length === 2, r.data);

  // שחזור ריצה כשהמשחק שלה נמחק – נחסם עם הסבר
  await A.api('DELETE', `/api/games/${g.id}/runs/${run2.id}`);
  await A.api('DELETE', `/api/games/${g.id}`);
  const runEntry = (await admin.get('/api/admin/archive?tab=game_run')).data.items.find((x) => x.ref_id === run2.id);
  r = await admin.post('/api/admin/archive/restore', { ids: [runEntry.id] });
  check('restoring a run of a deleted game is blocked', r.data.failed?.length === 1 && /המשחק של הריצה/.test(r.data.failed[0].error), r.data);
}

(async () => {
  try {
    // קבצי יומן ישנים: אחד מלפני 200 יום (יימחק בהפעלה) ואחד מלפני 10 ימים (נשאר)
    fs.mkdirSync(LOG_DIR, { recursive: true });
    for (const d of [200, 10]) fs.writeFileSync(path.join(LOG_DIR, `${dayAgo(d)}.jsonl`), JSON.stringify({ t: Date.now() - d * 86400000, game: 999, ev: 'hangup' }) + '\n');
    await startServer();
    await run();
  } catch (err) {
    check('no exception', false, err.stack);
  } finally {
    if (child) child.kill();
    const failed = results.filter((ok) => !ok).length;
    if (failed && child) console.log('---- server log ----\n' + child.log.slice(-3000));
    console.log(`\n${results.length - failed}/${results.length} game-runs checks passed`);
    await sleep(300);
    try { fs.rmSync(TMP, { recursive: true, force: true }); } catch { /* קובץ נעול */ }
    process.exit(failed ? 1 : 0);
  }
})();
