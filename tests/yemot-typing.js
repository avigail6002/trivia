// בדיקת "הקשה שעובדת רק בפעם השנייה" – מקרים אמיתיים מהיומן של ימות המשיח.
// מסד זמני ופורט 3994 – לא נוגע במסד האמיתי.
//   - קוד שנקלט חלקית (הספרות הראשונות נבלעו בזמן הודעת הפתיחה) → מצטרפים כשיש משחק אחד מתאים
//   - ספרה אחת בלבד בקוד → לא מנחשים
//   - שאלה מספרית: ספרה ראשונה "נתפסה" בהמתנה והמשך המספר הגיע מיד → המספר המלא נקלט (12 ולא 2)
//   - ספרה בהמתנה ואחרי הפסקה הקלדה מחדש של כל המספר → המספר שהוקלד מחדש (12 ולא 112)
//   - ספרה בהמתנה ואז רק סולמית → הספרה עצמה נקלטת
// הפעלה: node tests/yemot-typing.js
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const PORT = 3994;
const BASE = `http://127.0.0.1:${PORT}`;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'trivia-typing-'));
const ENV = {
  ...process.env, PORT: String(PORT), PASSWORD_POLICY: 'test', DB_FILE: path.join(TMP, 't.db'), ADMIN_PASSWORD: 'pw', SESSION_SECRET: 's',
  YEMOT_TOKEN: 'tok', YEMOT_WAIT_SEC: '4', YEMOT_QUIET: '1',
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, c, d) => { results.push({ name, ok: Boolean(c) }); console.log(`${c ? 'PASS' : 'FAIL'}  ${name}${c ? '' : '  →  ' + JSON.stringify(d).slice(0, 600)}`); };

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

async function run() {
  await api('POST', '/api/login', { password: 'pw' });
  const num = (await api('POST', '/api/questions', {
    text: 'כמה שבטים?', type: 'number', answer_value: 12, scale: 'linear', tolerance: 20, time_limit_sec: 60,
  })).data;
  const G = (await api('POST', '/api/games', { name: 'typing', items: [{ question_id: num.id }] })).data;
  const gid = G.id;
  const code = String(G.join_code);
  await ctl(gid, 'start');

  // קוד חלקי
  const A = new Phone('0541000001', 't-a');
  await A.send();
  await A.press(code.slice(-2));
  check('partial code (last 2 digits of the only live game) → joined', A.lastVar && A.lastVar.startsWith('wait_'), [A.lastVar, A.last]);
  const X = new Phone('0541000009', 't-x');
  await X.send();
  await X.press(code.slice(-1));
  check('single digit code → not joined, asked again', X.lastVar && X.lastVar.startsWith('code_'), [X.lastVar, X.last]);

  const B = new Phone('0541000002', 't-b');
  const C = new Phone('0541000003', 't-c');
  for (const ph of [B, C]) { await ph.send(); await ph.press(code); }
  await ctl(gid, 'chapter');
  for (const ph of [A, B, C]) await ph.press('None');
  await ctl(gid, 'next');
  let s = await host(gid);
  check('number question is open', s.stage === 'open', s.stage);

  // A: "1" נתפס בהמתנה, ו-"2#" מגיע מיד → 12
  await A.press('1');
  const aAsked = A.lastVar && A.lastVar.startsWith('num_');
  await A.press('2');
  // B: "1" בהמתנה, הפסקה, ואז הקלדה מחדש של "12" → 12 (לא 112)
  await B.press('1');
  await sleep(2600);
  await B.press('12');
  // C: "5" בהמתנה ואז רק סולמית → 5
  await C.press('5');
  await C.press('None');

  s = await host(gid);
  const pidOf = (ph) => s.players.find((p) => String(p.phone || '').endsWith(ph.phone.slice(-4)))?.id;
  const val = (ph) => s.responses.find((r) => r.player_id === pidOf(ph) && r.kind === 'answer')?.value;
  check('early press asks the number question', aAsked, [A.lastVar]);
  check('early "1" + immediate "2" → 12 recorded', Number(val(A)) === 12, [val(A), s.responses]);
  check('early "1" + full retype "12" after a pause → 12 recorded (not 112)', Number(val(B)) === 12, [val(B)]);
  check('early "5" + only # → 5 recorded', Number(val(C)) === 5, [val(C)]);

  // הקשה נוספת אחרי שהתשובה כבר נקלטה → "כבר ענית" (לא צליל שגיאה), והתשובה הראשונה נשארת
  const dup = await A.press('7');
  s = await host(gid);
  check('second answer after one was recorded → "כבר ענית", first answer kept', dup.includes('כבר ענית') && !dup.includes('m-1006.m-1006') && Number(val(A)) === 12, [dup, val(A)]);

  // מחוברים עכשיו: מי שבשיחה מסומן online, וניתוק מוריד אותו
  const onl = (ph) => s.players.find((p) => p.id === pidOf(ph))?.online;
  check('players in a call are marked online', onl(A) === true && onl(B) === true, s.players.map((p) => [p.id, p.online]));
  await fetch(`${BASE}/yemot?${new URLSearchParams([...C.base, ['hangup', 'yes']]).toString()}`);
  s = await host(gid);
  check('hangup → player marked offline', onl(C) === false, s.players.map((p) => [p.id, p.online]));

  // הקפאה: ההודעה מושמעת פעם אחת (id_list_message) ולא בתוך ה-read, שם ימות הייתה חוזרת עליה
  await ctl(gid, 'pause');
  const r1 = await A.press('None');
  const r2 = await A.press('None');
  check('pause message is said once, outside the read prompt', /^id_list_message=t-המשחק מוקפא/.test(r1) && /read=m-1292=/.test(r1) && !r2.includes('מוקפא'), [r1, r2]);
  await ctl(gid, 'resume');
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
  console.log(`\n${results.length - failed}/${results.length} yemot typing checks passed`);
  process.exit(failed ? 1 : 0);
})();
