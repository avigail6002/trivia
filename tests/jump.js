// בדיקת "מעבר לשאלה" מלוח המנחה (POST /api/games/:id/jump { index }).
// מסד זמני ופורט 3987 – לא נוגע במסד האמיתי.
//   - קדימה באמצע שאלה פתוחה: התשובות שלה נמחקות, היעד מוכן לפתיחה (idle)
//   - אחורה אחרי חשיפה: התשובות נמחקות ומי שהודח חוזר
//   - קדימה לפרק אחר: הפרק הנוכחי נסגר בלי מנצח, פרק היעד נפתח עם כל השחקנים
//   - אחורה לפרק קודם: הפרקים שאחריו נמחקים והוא נפתח שוב
//   - באמצע בום: הבום נעצר ומי שלא עלה אליו חוזר
//   - שגיאות: פריט שלא קיים, משחק מוקפא, טיוטה
//   - רשימת הפריטים (outline) ללוח המנחה בלבד
// הפעלה: node tests/jump.js
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const PORT = 3987;
const BASE = `http://127.0.0.1:${PORT}`;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'trivia-jump-'));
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
  const num = async (text) => (await api('POST', '/api/questions', { text, type: 'number', answer_value: 80, scale: 'linear', tolerance: 10, time_limit_sec: 60 })).data;
  const n1 = await num('מספרית 1');
  const n2 = await num('מספרית 2');
  const n3 = await num('מספרית 3');
  const b1 = (await api('POST', '/api/questions', { text: 'בום', type: 'boom', target: 1234 })).data;
  const n4 = await num('מספרית 4');
  const n5 = await num('מספרית 5');
  // פרק 1: שלוש מספריות ובום (הבום סוגר את הפרק) · פרק 2: שתי מספריות
  const G = (await api('POST', '/api/games', {
    name: 'jump', items: [n1, n2, n3, b1, n4, n5].map((q) => ({ question_id: q.id })), settings: { finalists: 2, eliminated_mode: 'out' },
  })).data;
  if (!G.id) throw new Error('create game: ' + JSON.stringify(G));
  const gid = G.id;

  const draft = await api('POST', `/api/games/${gid}/jump`, { index: 1 });
  check('draft: jump rejected', draft.status === 400, draft);

  await ctl(gid, 'start');
  const P = [];
  for (let i = 0; i < 4; i++) {
    const ph = new Phone('05430' + String(i + 1).padStart(5, '0'), 'jump-' + i);
    await ph.send();
    await ph.press(G.join_code);
    P.push(ph);
  }
  let h = await host(gid);
  check('outline: every item, with chapter and number', h.outline && h.outline.items.length === 6
    && h.outline.items[3].type === 'boom' && h.outline.items[3].no === 4 && h.outline.items[4].chapter === 2 && h.outline.items[4].no === 1, h.outline);
  const scr = (await api('GET', `/api/screen/${gid}?k=${h.screen_key}`)).data;
  check('outline: not sent to the screen', scr && scr.outline === undefined, scr && Object.keys(scr));

  // מהלובי ישר לשאלה 2 בפרק 1
  h = await ctl(gid, 'jump', { index: 1 });
  check('lobby → item 2: chapter 1 opened at the item, ready to open', h.stage === 'idle' && h.index === 1 && h.chapter?.number === 1 && h.chapter.item_no === 2 && h.counts.active === 4, [h.stage, h.index, h.chapter]);
  for (const ph of P) await ph.press('None');

  // קדימה באמצע שאלה פתוחה
  h = await ctl(gid, 'next');
  for (const ph of P) await ph.press('None');
  for (const ph of P) await ph.press('80');
  h = await host(gid);
  check('question open with answers', h.stage === 'open' && h.responses.length === 4, [h.stage, h.responses.length]);
  h = await ctl(gid, 'jump', { index: 2 });
  let rep = await report(gid);
  check('forward mid-question: target ready, skipped answers deleted', h.stage === 'idle' && h.index === 2
    && !rep.answers.some((a) => a.question_id === n2.id), [h.stage, h.index, rep.answers.length]);

  // אחורה אחרי חשיפה עם הדחה
  h = await ctl(gid, 'next');
  for (const ph of P) await ph.press('None');
  for (const [i, v] of ['80', '80', '0', '10'].entries()) await P[i].press(v);
  await ctl(gid, 'reveal');
  h = await host(gid);
  const out = h.elimination?.eliminated || [];
  check('reveal eliminated someone', out.length > 0 && h.counts.active < 4, h.elimination);
  h = await ctl(gid, 'jump', { index: 0 });
  rep = await report(gid);
  check('backward: eliminated players are back, answers deleted', h.stage === 'idle' && h.index === 0 && h.counts.active === 4
    && !rep.answers.some((a) => a.question_id === n3.id), [h.index, h.counts, rep.answers.length]);

  // קדימה לפרק אחר
  h = await ctl(gid, 'jump', { index: 4 });
  rep = await report(gid);
  const ch1 = rep.chapters.find((c) => c.number === 1);
  check('forward to chapter 2: chapter 1 closed without a winner, chapter 2 open with everyone', h.chapter?.number === 2 && h.chapter.item_no === 1
    && h.stage === 'idle' && h.counts.active === 4 && ch1?.status === 'ended' && ch1.winner_id == null, [h.chapter, rep.chapters]);

  // אחורה לפרק קודם
  h = await ctl(gid, 'jump', { index: 3 });
  rep = await report(gid);
  check('backward to chapter 1: later chapters removed, chapter 1 live again', h.chapter?.number === 1 && h.chapter.status === 'live'
    && rep.chapters.length === 1 && rep.chapters[0].status === 'live', [h.chapter, rep.chapters]);

  // באמצע בום
  h = await ctl(gid, 'next');
  check('boom is running', h.stage === 'boom', h.stage);
  h = await ctl(gid, 'jump', { index: 5 });
  await sleep(300);
  h = await host(gid);
  rep = await report(gid);
  check('jump out of a running boom: boom stopped, chapter 2 item 2 ready', h.stage === 'idle' && h.index === 5 && h.chapter?.number === 2
    && h.counts.active === 4 && rep.chapters.find((c) => c.number === 1)?.boom_target == null, [h.stage, h.index, h.chapter, rep.chapters]);

  // שגיאות
  const missing = await api('POST', `/api/games/${gid}/jump`, { index: 99 });
  check('missing item rejected', missing.status === 400 && /לא נמצאה/.test(missing.data.error || ''), missing);
  const junk = await api('POST', `/api/games/${gid}/jump`, { index: 'x' });
  check('bad index rejected', junk.status === 400, junk);
  await ctl(gid, 'pause');
  const paused = await api('POST', `/api/games/${gid}/jump`, { index: 0 });
  check('paused: jump rejected', paused.status === 400, paused);
  await ctl(gid, 'resume');
  h = await ctl(gid, 'jump', { index: 5 });
  check('same item while idle: no change', h.stage === 'idle' && h.index === 5, [h.stage, h.index]);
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
  console.log(`\n${results.length - failed}/${results.length} jump checks passed`);
  process.exit(failed ? 1 : 0);
})();
