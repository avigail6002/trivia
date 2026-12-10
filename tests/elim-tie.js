// בדיקת שובר השוויון בהדחה: מכסה של 1 בשאלה, וכמה שחקנים עם 0 נקודות.
// מסד זמני ופורט 3993 – לא נוגע במסד האמיתי.
//   - 6 שחקנים, 6 שאלות הדחה → מכסה 1 (round(4/6))
//   - שלושה עונים נכון, שלושה עונים רחוק מאוד (0 נקודות) → רק אחד מודח: האיטי מביניהם
//   - שחקן שלא ענה בכלל מודח לפני מי שענה (גם אם טעה)
//   - מוביל הפרק שנכשל בשאלה הנוכחית מודח – הניקוד המצטבר לא מגן עליו
//   - בשוויון מלא (כולם לא ענו) – נשארת ההתנהגות הקודמת (נבדק ב-e2e)
//   - מי שענה נכון לאט נשאר מעל כל מי שדייק פחות וענה מהר, ולא מודח במקומו
//   - פרק בלי בום בסופו → אין הדחות; מספר השחקנים לבום לפי ההגדרה של שאלת הבום
// הפעלה: node tests/elim-tie.js
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const PORT = 3993;
const BASE = `http://127.0.0.1:${PORT}`;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'trivia-tie-'));
const ENV = {
  ...process.env, PORT: String(PORT), PASSWORD_POLICY: 'test', QUESTION_FLOW: 'off', DB_FILE: path.join(TMP, 't.db'), ADMIN_PASSWORD: 'pw', SESSION_SECRET: 's',
  YEMOT_TOKEN: 'tok', YEMOT_WAIT_SEC: '4', YEMOT_QUIET: '1',
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, c, d) => { results.push({ name, ok: Boolean(c) }); console.log(`${c ? 'PASS' : 'FAIL'}  ${name}${c ? '' : '  →  ' + JSON.stringify(d).slice(0, 800)}`); };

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

class Phone {
  constructor(phone, callId) {
    this.phone = phone;
    this.base = [['ApiCallId', callId], ['ApiPhone', phone], ['token', 'tok']];
    this.pairs = [];
    this.lastVar = null;
    this.last = '';
  }
  async send() {
    const qs = new URLSearchParams([...this.base, ...this.pairs]).toString();
    const res = await fetch(`${BASE}/yemot?${qs}`);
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

let phoneSeq = 0;
// משחק עם 6 שחקנים ו-6 שאלות מספר; withBoom – שאלת בום בסוף (סוגרת את הפרק)
async function setup(qs, boom, settings) {
  const items = qs.map((q) => ({ question_id: q.id }));
  if (boom) items.push({ question_id: boom.id });
  const G = (await api('POST', '/api/games', { name: 'tie', items, settings })).data;
  if (!G.id) throw new Error('create game: ' + JSON.stringify(G));
  const gid = G.id;
  await ctl(gid, 'start');
  const P = [];
  for (let i = 0; i < 6; i++) {
    phoneSeq += 1;
    const ph = new Phone('05420' + String(phoneSeq).padStart(5, '0'), 'tie-' + phoneSeq);
    await ph.send();
    await ph.press(G.join_code);
    P.push(ph);
  }
  await ctl(gid, 'chapter');
  for (const ph of P) await ph.press('None');
  await ctl(gid, 'next');
  for (const ph of P) await ph.press('None');   // מההמתנה לשאלה
  return { gid, P };
}

async function run() {
  await api('POST', '/api/login', { password: 'pw' });
  const qs = [];
  for (let i = 0; i < 6; i++) {
    qs.push((await api('POST', '/api/questions', {
      text: `שאלה ${i + 1}`, type: 'number', answer_value: 80, scale: 'linear', tolerance: 10, time_limit_sec: 60,
    })).data);
  }
  const boom = (await api('POST', '/api/questions', { text: 'בום', type: 'boom', target: 1234 })).data;
  const boom2 = (await api('POST', '/api/questions', { text: 'בום 2', type: 'boom', target: 4321 })).data;
  if (!boom.id || !boom2.id) throw new Error('boom question: ' + JSON.stringify([boom, boom2]));

  // ---- משחק 1: בום בסוף, ברירת מחדל 2 לבום ----
  let { gid, P } = await setup(qs, boom);
  // שלושה נכון; שלושה רחוק (0 נקודות): 0 הכי רחוק, אחריו 20, ו-30 הכי קרוב מביניהם
  const vals = [80, 80, 80, 0, 20, 30];
  for (let i = 0; i < 6; i++) await P[i].press(vals[i]);
  let s = await host(gid);
  const pid = (i) => s.players.find((p) => String(p.phone || '').endsWith(P[i].phone.slice(-5)))?.id;
  const pts = (i) => s.responses.find((r) => r.player_id === pid(i) && r.kind === 'answer')?.points;
  check('three far answers all scored 0 points (a tie on the cut line)', [3, 4, 5].every((i) => pts(i) === 0) && [0, 1, 2].every((i) => pts(i) > 0), [0, 1, 2, 3, 4, 5].map(pts));
  check('snapshot: chapter target = 2 finalists (game default)', s.chapter && s.chapter.finalists === 2, s.chapter);

  await ctl(gid, 'reveal');
  s = await host(gid);
  const el = s.elimination;
  check('quota is 1 (6 players, 6 questions)', el && el.quota === 1, el);
  check('exactly one eliminated – not the whole tie', el && el.eliminated.length === 1, el);
  check('the eliminated one is the slowest of the tie', el && el.eliminated[0] === pid(5), [el && el.eliminated, pid(5)]);
  check('ranking puts the eliminated player last among the tie', el && el.ranking[el.ranking.length - 1].player_id === pid(5), el && el.ranking);

  // חזרה אחורה ושוב חשיפה
  await ctl(gid, 'back');
  s = await host(gid);
  check('back restores all six players', s.players.filter((p) => p.status === 'active').length === 6, s.players.map((p) => p.status));
  await ctl(gid, 'next');
  for (const ph of P) await ph.press('None');
  s = await host(gid);
  check('after back + next the question is open again', s.stage === 'open', s.stage);
  // עכשיו: P3 לא עונה, P4 ו-P5 עונים רחוק (P5 הכי איטי) → מי שלא ענה יוצא
  for (const i of [0, 1, 2, 4, 5]) await P[i].press(vals[i]);
  await ctl(gid, 'reveal');
  s = await host(gid);
  check('no answer is eliminated before a slow wrong answer', s.elimination && s.elimination.eliminated.length === 1 && s.elimination.eliminated[0] === pid(3), s.elimination);

  // שאלה 2: P0 (אחד ממובילי הפרק) נכשל, וכל השאר – גם מי שהיו על 0 – עונים נכון
  await ctl(gid, 'next');
  for (const ph of P) await ph.press('None');
  const led = (await host(gid)).players;   // הניקוד לפני התשובות לשאלה הזו
  for (const i of [1, 2, 4, 5]) await P[i].press(80);
  await P[0].press(0);
  const ch = (list, i) => list.find((p) => p.id === pid(i)).chapter_score;
  await ctl(gid, 'reveal');
  s = await host(gid);
  check('a chapter leader who fails the current question is the one eliminated', ch(led, 0) > 0 && ch(led, 4) < ch(led, 0)
    && s.elimination && s.elimination.quota === 1 && s.elimination.eliminated.length === 1 && s.elimination.eliminated[0] === pid(0), [s.elimination, led.map((p) => [p.name, p.chapter_score])]);
  check('ranking is by this question only', s.elimination.ranking.length === 5 && s.elimination.ranking[4].player_id === pid(0) && s.elimination.ranking[4].score === 0
    && s.elimination.ranking.every((r, i, a) => !i || a[i - 1].score >= r.score), s.elimination.ranking);
  await ctl(gid, 'end');

  // ---- משחק 2: בלי בום בסוף הפרק → אין הדחות ----
  ({ gid, P } = await setup(qs, null));
  for (let i = 0; i < 6; i++) await P[i].press(vals[i]);
  await ctl(gid, 'reveal');
  s = await host(gid);
  check('chapter without a closing boom: no target and nobody eliminated', s.chapter && s.chapter.finalists === null
    && s.elimination && s.elimination.quota === 0 && s.elimination.eliminated.length === 0
    && s.players.filter((p) => p.status === 'active').length === 6, [s.chapter, s.elimination]);
  await ctl(gid, 'end');

  // ---- משחק 3: לבום הזה מגיעים 5 (הגדרה לשאלת הבום) → 6 שחקנים, מכסה round(1/6)=0, ובסוף 5 ----
  ({ gid, P } = await setup(qs, boom2, { boom_finalists: { [boom2.id]: 5 } }));
  s = await host(gid);
  check('per-boom setting saved and used as the chapter target', s.game.settings.boom_finalists && s.game.settings.boom_finalists[boom2.id] === 5 && s.chapter.finalists === 5, [s.game.settings, s.chapter]);
  for (let i = 0; i < 6; i++) await P[i].press(vals[i]);
  await ctl(gid, 'reveal');
  s = await host(gid);
  check('target 5: first question eliminates nobody (quota 0)', s.elimination && s.elimination.quota === 0 && s.elimination.eliminated.length === 0, s.elimination);
  await ctl(gid, 'end');

  // ---- משחק 4: הנכונות קודמת למהירות. בלי בונוס פגיעה – המקרה שבו לפי הנוסחה לבדה התשובה הנכונה הייתה אחרונה ומודחת ----
  const race = (await api('POST', '/api/questions', {
    text: 'מרוץ', type: 'number', answer_value: 1000, scale: 'linear', tolerance: 1000, time_limit_sec: 5,
  })).data;
  ({ gid, P } = await setup([race, ...qs.slice(1)], boom, { exact_bonus: 0 }));
  const guess = [1000, 990, 980, 970, 960, 950];   // P0 נכון בדיוק; השאר פחות ופחות
  for (const i of [5, 4, 3, 2, 1]) await P[i].press(guess[i]);
  const openedAt = (await host(gid)).opened_at;
  await sleep(Math.max(0, openedAt + 4200 - Date.now()));
  await P[0].press(guess[0]);
  s = await host(gid);
  check('(before the reveal the slow exact answer has the fewest points)', [1, 2, 3, 4, 5].every((i) => pts(0) < pts(i)), [0, 1, 2, 3, 4, 5].map(pts));
  const before = [0, 1, 2, 3, 4, 5].map(pts);
  await ctl(gid, 'reveal');
  s = await host(gid);
  check('slow exact answer ends above every faster, less accurate one', [1, 2, 3, 4, 5].every((i) => pts(i - 1) > pts(i)) && pts(0) <= 1000, [0, 1, 2, 3, 4, 5].map(pts));
  check('nobody lost points', [0, 1, 2, 3, 4, 5].every((i) => pts(i) >= before[i]), [before, [0, 1, 2, 3, 4, 5].map(pts)]);
  check('the least accurate is eliminated, not the slow exact one', s.elimination && s.elimination.eliminated.join() === String(pid(5)), s.elimination);

  const bad = await api('PUT', `/api/games/${gid}`, { settings: { boom_finalists: { [boom2.id]: 0 } } });
  check('invalid per-boom value is rejected', bad.status === 400, bad);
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
  console.log(`\n${results.length - failed}/${results.length} elimination tie checks passed`);
  process.exit(failed ? 1 : 0);
})();
