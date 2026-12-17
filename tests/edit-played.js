// המאגר כללי: אפשר לשנות כל שאלה בכל זמן – גם את הסוג של שאלה ששוחקה.
// משחק ששיחק את השאלה נשאר עם הגרסה ששוחקה (העתק שמור, לא מוצג במאגר), טיוטה מקבלת את הגרסה החדשה,
// ובאיפוס לטיוטה המשחק חוזר לגרסה שבמאגר. רק שאלה שמוצגת ברגע זה במשחק פעיל – אי אפשר לשנות לה סוג.
// מסד זמני ופורט 3961 – לא נוגע במסד האמיתי. הפעלה: node tests/edit-played.js
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const PORT = 3961;
const BASE = `http://127.0.0.1:${PORT}`;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'trivia-edit-played-'));
const ENV = {
  ...process.env, PORT: String(PORT), PASSWORD_POLICY: 'test', QUESTION_FLOW: 'off', DB_FILE: path.join(TMP, 't.db'), ADMIN_PASSWORD: 'pw', ADMIN_EMAIL: 'boss@test.local',
  SESSION_SECRET: 's', YEMOT_TOKEN: 'tok', PUBLIC_URL: 'http://app.test', NODE_ENV: 'test', PAYMENT_PROVIDER: 'mock', BREVO_API_KEY: '',
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, c, d) => { results.push({ name, ok: Boolean(c) }); console.log(`${c ? 'PASS' : 'FAIL'}  ${name}${c ? '' : '  →  ' + String(JSON.stringify(d)).slice(0, 700)}`); };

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

const choice = (text) => ({ text, type: 'choice', options: [{ text: 'ירושלים', percent: 100 }, { text: 'חיפה', percent: 0 }] });
// סוג קבוצתי ישן – נשמר כשאלת מספר (docs/SPEC-modes.md). בלי זמן: אורך הסבב שהיה ברירת המחדל (90)
const teamNumber = (text) => ({ text, type: 'team_number', answer_value: 969, unit: 'שנים' });

async function run() {
  const admin = new Client(); const A = new Client();
  await admin.post('/api/login', { password: 'pw' });
  await A.post('/api/signup', { name: 'משפחת א', email: 'a@test.local', password: 'password1', accept: true });
  await admin.put('/api/admin/settings', { trial_enabled: true, trial_players: 5 });

  const q1 = (await A.post('/api/questions', choice('מה הבירה?'))).data;
  const q2 = (await A.post('/api/questions', choice('שאלה שנייה'))).data;
  const g1 = (await A.post('/api/games', { name: 'ערב שוחק', question_ids: [q1.id, q2.id] })).data;
  const draft = (await A.post('/api/games', { name: 'טיוטה', question_ids: [q1.id] })).data;
  await A.post(`/api/games/${g1.id}/players`, { players: [{ name: 'דני', phone: '0521111111' }] });
  await A.post(`/api/games/${g1.id}/start`);
  const code = (await A.get(`/api/games/${g1.id}`)).data.join_code;
  const ph = new Phone('0521111111', 'c1');
  await ph.join(code);
  await A.post(`/api/games/${g1.id}/chapter`);
  await A.post(`/api/games/${g1.id}/next`);
  await ph.send();
  await ph.press('1');
  await ph.hangup();
  let rep = (await A.get(`/api/games/${g1.id}/report`)).data;
  check('setup: q1 answered in a live game', rep.answers.length === 1 && rep.answers[0].question_id === q1.id, rep.answers);

  // ---------- השאלה מוצגת עכשיו במשחק פעיל: שינוי סוג – לא; שינוי נוסח – כן ----------
  let r = await A.put(`/api/questions/${q1.id}`, teamNumber('כמה שנים חי מתושלח?'));
  check('type change of the question on screen now → 409 with the game name', r.status === 409 && /ערב שוחק/.test(r.data.error), r);
  r = await A.put(`/api/questions/${q1.id}`, choice('מהי הבירה?'));
  check('text change of an answered question is fine', r.status === 200 && r.data.text === 'מהי הבירה?', r);

  // ---------- המשחק הסתיים: שינוי סוג מותר ----------
  await A.post(`/api/games/${g1.id}/end`);
  r = await A.put(`/api/questions/${q1.id}`, teamNumber('כמה שנים חי מתושלח?'));
  check('answered question → number (legacy team_number input): allowed', r.status === 200 && r.data.id === q1.id && r.data.type === 'number' && r.data.time_limit_sec === 90, r);

  const bank = (await A.get('/api/questions')).data;
  check('the bank: same id, new type, no hidden copy', bank.total === 2 && bank.items.length === 2
    && bank.items.find((q) => q.id === q1.id)?.type === 'number' && bank.items.every((q) => [q1.id, q2.id].includes(q.id)), bank);
  check('the admin "all banks" view hides the copy too', (await admin.get('/api/questions?owner=all')).data.items.every((q) => q.text !== 'מהי הבירה?'));

  rep = (await A.get(`/api/games/${g1.id}/report`)).data;
  const kept = rep.items[0];
  check('the played game keeps the version it played', kept.question.type === 'choice' && kept.question.text === 'מהי הבירה?' && kept.question_id !== q1.id, kept);
  check('…with its answers', rep.answers.length === 1 && rep.answers[0].question_id === kept.question_id, rep.answers);
  check('the other question of that game is untouched', rep.items[1].question_id === q2.id, rep.items);

  let d = (await A.get(`/api/games/${draft.id}`)).data;
  check('a draft gets the new version', d.items[0].question_id === q1.id && d.items[0].question.type === 'number', d.items);

  r = await A.put(`/api/questions/${q1.id}`, teamNumber('כמה שנים חי מתושלח? (ערוך)'));
  check('editing again works (nothing played the new version)', r.status === 200, r);
  check('still two questions in the bank', (await A.get('/api/questions')).data.total === 2);

  // ---------- איפוס המשחק ששוחק: התוצאות נשמרות כריצה, והמשחק חוזר לגרסה שבמאגר ----------
  r = await A.post(`/api/games/${g1.id}/reset`);
  check('reset', r.status === 200, r);
  d = (await A.get(`/api/games/${g1.id}`)).data;
  check('after reset the game uses the bank version', d.status === 'draft' && d.items[0].question_id === q1.id && d.items[0].question.type === 'number', d.items);
  const runs = (await A.get(`/api/games/${g1.id}/runs`)).data;
  const saved = (await A.get(`/api/games/${g1.id}/runs/${runs[0]?.id}`)).data;
  check('the saved run still shows the played version', runs.length === 1 && saved.items[0].question.type === 'choice' && saved.answers.length === 1, saved.items);
}

(async () => {
  try {
    await startServer();
    await run();
  } catch (err) {
    check('no exception', false, err.stack);
  } finally {
    if (child) child.kill();
    const failed = results.filter((x) => !x.ok);
    if (failed.length && child) console.log('---- server log ----\n' + child.log.slice(-3000));
    console.log(`\n${results.length - failed.length}/${results.length} edit-played checks passed`);
    await sleep(300);
    try { fs.rmSync(TMP, { recursive: true, force: true }); } catch { /* קובץ נעול */ }
    process.exit(failed.length ? 1 : 0);
  }
})();
