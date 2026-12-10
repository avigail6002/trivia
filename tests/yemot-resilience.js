// בדיקת חוסן נוספת לימות המשיח – שהמערכת קשובה וחיה לאורך כל המשחק.
// מסד זמני ופורט 3995 – לא נוגע ב-data/trivia.db.
//   - הקשות שטויות במסך הקוד ובשאלה (ריק, כוכבית, סולמית, אותיות, ארוך מאוד, שבר, שלילי, תווים מוזרים)
//   - ניתוק (hangup=yes) וחיוג חוזר באמצע שאלה → חוזרים לשאלה הפתוחה והתשובה נקלטת
//   - חיוג חוזר עם ApiCallId חדש בלי הודעת ניתוק (שיחה "נעלמה")
//   - בקשות מקבילות מאותה שיחה → תשובה אחת, בלי שגיאות
//   - השהיה וחידוש באמצע שאלה → הטלפון ממשיך לחכות ואחרי החידוש התשובה נקלטת
//   - מעבר שלבים בזמן המתנה → הטלפון עובר לשאלה החדשה
//   - כל בקשה לימות מחזירה 200 ותגובה לא ריקה וללא undefined/NaN
// הפעלה: node tests/yemot-resilience.js
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, execFileSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const PORT = 3995;
const BASE = `http://127.0.0.1:${PORT}`;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'trivia-resil-'));
const ENV = {
  ...process.env, PORT: String(PORT), PASSWORD_POLICY: 'test', QUESTION_FLOW: 'off', DB_FILE: path.join(TMP, 't.db'), ADMIN_PASSWORD: 'pw', SESSION_SECRET: 's',
  YEMOT_TOKEN: 'tok', YEMOT_WAIT_SEC: '4', BOOM_FIRST_LEAD_MS: '2000',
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

// כל תגובה לימות נבדקת: 200, לא ריקה, בלי undefined/NaN
const bad = [];
class Phone {
  constructor(phone, callId) {
    this.phone = phone;
    this.base = [['ApiCallId', callId], ['ApiPhone', phone], ['token', 'tok']];
    this.pairs = [];
    this.lastVar = null;
    this.last = '';
  }
  async send(extra = []) {
    const qs = new URLSearchParams([...this.base, ...this.pairs, ...extra]).toString();
    const res = await fetch(`${BASE}/yemot?${qs}`);
    this.status = res.status;
    this.last = await res.text();
    if (res.status !== 200 || !this.last.trim() || /undefined|NaN|\[object/.test(this.last)) bad.push({ phone: this.phone, status: res.status, body: this.last.slice(0, 200) });
    const m = this.last.match(/read=[^=]*=([^,]+),/);
    this.lastVar = m ? m[1] : null;
    return this.last;
  }
  press(v) { if (this.lastVar) this.pairs.push([this.lastVar, String(v)]); return this.send(); }
  timeout() { return this.press('None'); }
  async hangup() {
    const qs = new URLSearchParams([...this.base, ['hangup', 'yes']]).toString();
    const res = await fetch(`${BASE}/yemot?${qs}`);
    return res.status;
  }
}

const answersOf = (s, pid) => s.responses.filter((r) => r.player_id === pid && (r.kind === 'answer' || r.kind === 'gallery'));
// הקשות שימות באמת יכולה לשלוח ואסור שייקלטו כתשובה: ריק, כוכבית, סולמית, ספרות מחוץ לטווח, None
const JUNK = ['', '*', '#', '**##', '0', '5', '9', '00', 'None', 'None None', 'abc', 'א', '%'];
// ערכים מוזרים שימות לא שולחת – העיקר שלא יפילו את השרת (הם עלולים להתפרש כספרה האחרונה שבהם)
const GARBAGE = ['', '*', '#', '**##', 'abc', 'א', '-1', '1.5', '1*2', '٣', '%', '9'.repeat(60), '1'.repeat(300), ' 1 ', 'None None'];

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
async function stopServer() {
  if (!child) return;
  const c = child;
  child = null;
  await new Promise((r) => { c.once('exit', r); c.kill(); });
}

// מצטרף (מקיש קוד אם נשאל) ומגיע למצב המתנה/שאלה
async function join(ph, code) {
  await ph.send();
  for (let k = 0; k < 6 && ph.lastVar && ph.lastVar.startsWith('code_'); k++) await ph.press(code);
}
// מתקדם בהמתנות עד שנשאל על השאלה (ans_)
async function untilAsked(ph, max = 6) {
  for (let k = 0; k < max && !(ph.lastVar && ph.lastVar.startsWith('ans_')); k++) await ph.timeout();
  return Boolean(ph.lastVar && ph.lastVar.startsWith('ans_'));
}

async function run() {
  await api('POST', '/api/login', { password: 'pw' });
  const bank = (await api('GET', '/api/questions')).data.items;
  const choice = bank.filter((q) => q.type === 'choice');
  const qs = [...choice.slice(0, 2), ...bank.filter((q) => q.type === 'number'), ...choice.slice(2)].slice(0, 7);
  const ansFor = (i) => (qs[i].type === 'number' ? String(qs[i].answer_value) : '1');
  const boom = (await api('POST', '/api/questions', { text: 'בום חוסן', type: 'boom', target: 1234 })).data;
  const G = (await api('POST', '/api/games', {
    name: 'resilience', settings: { eliminated_mode: 'gallery', boom_guess_sec: 3 },
    items: [...qs, boom].map((q) => ({ question_id: q.id })),
  })).data;
  const gid = G.id;
  const code = G.join_code;
  await ctl(gid, 'start');

  // 1. שטויות במסך הקוד – לא מצטרפים, לא נתקעים, ואז קוד נכון מצליח
  const A = new Phone('0531111111', 'r-a1');
  await A.send();
  const askedCode = A.lastVar && A.lastVar.startsWith('code_');
  for (const g of GARBAGE) await A.press(g);
  check('code prompt: garbage never crashes and keeps asking for the code', askedCode && A.status === 200 && A.lastVar && A.lastVar.startsWith('code_'), [A.lastVar, A.last]);
  await A.press(code);
  check('code prompt: correct code after garbage → joined', A.lastVar && A.lastVar.startsWith('wait_'), [A.lastVar, A.last]);

  const B = new Phone('0532222222', 'r-b1');
  const C = new Phone('0533333333', 'r-c1');
  const D = new Phone('0534444444', 'r-d1');
  const E = new Phone('0535555555', 'r-e1');
  const F = new Phone('0536666666', 'r-f1');
  for (const ph of [B, C, D, E, F]) await join(ph, code);
  let s = await host(gid);
  const pid = (ph) => s.players.find((p) => String(p.phone || '').endsWith(ph.phone.slice(-4)) || String(p.name || '').endsWith(ph.phone.slice(-4)))?.id;
  check('six players joined', s.players.length >= 6, s.players.map((p) => [p.name, p.phone]));

  await ctl(gid, 'chapter');

  // 2. מעבר שלבים בזמן המתנה: הטלפונים מחכים, המנחה פותח שאלה → כולם נשאלים
  for (let k = 0; k < 5; k++) for (const ph of [A, B, C, D, E, F]) await ph.timeout();
  await ctl(gid, 'next');
  const asked = [];
  for (const ph of [A, B, C, D, E, F]) asked.push(await untilAsked(ph));
  check('stage change while waiting → every phone is asked the new question', asked.every(Boolean), [A, B, C, D, E, F].map((p) => p.lastVar));

  // 3. הקשות לא חוקיות בשאלה – לא נקלטות, ממשיכים להישאל, ואז תשובה חוקית נקלטת
  for (const g of JUNK) await A.press(g);
  s = await host(gid);
  check('question: garbage presses not recorded and player is asked again', answersOf(s, pid(A)).length === 0 && A.lastVar && A.lastVar.startsWith('ans_'), [A.lastVar, answersOf(s, pid(A))]);
  await A.press('1');
  s = await host(gid);
  check('question: valid answer after garbage is recorded', answersOf(s, pid(A)).length === 1, s.responses);

  // 4. ניתוק וחיוג חוזר באמצע שאלה (עם הודעת ניתוק)
  const hs = await B.hangup();
  const B2 = new Phone(B.phone, 'r-b2');
  await join(B2, code);
  const b2asked = await untilAsked(B2);
  check('hangup=yes answered 200', hs === 200, hs);
  check('redial after hangup mid-question → asked the open question again', b2asked, [B2.lastVar, B2.last]);
  await B2.press('2');
  s = await host(gid);
  check('redial after hangup → answer recorded', answersOf(s, pid(B)).length === 1, s.responses);

  // 5. חיוג חוזר עם ApiCallId חדש בלי הודעת ניתוק (השיחה הקודמת "נעלמה")
  const C2 = new Phone(C.phone, 'r-c2');
  await join(C2, code);
  const c2asked = await untilAsked(C2);
  check('redial without hangup notice → asked the open question', c2asked, [C2.lastVar, C2.last]);
  await C2.press('3');
  s = await host(gid);
  check('redial without hangup → answer recorded once', answersOf(s, pid(C)).length === 1, s.responses);
  // השיחה הישנה ממשיכה לשלוח בקשות – לא מפילה ולא מכפילה
  await C.press('4');
  s = await host(gid);
  check('stale old call sending an answer → no crash, still one answer', C.status === 200 && answersOf(s, pid(C)).length === 1, [C.status, answersOf(s, pid(C))]);

  // 6. בקשות מקבילות מאותה שיחה (ימות שולחת שוב לפני שקיבלה תשובה)
  D.pairs.push([D.lastVar, '1']);
  const par = await Promise.all(Array.from({ length: 6 }, () => fetch(`${BASE}/yemot?${new URLSearchParams([...D.base, ...D.pairs]).toString()}`).then(async (r) => ({ st: r.status, t: await r.text() }))));
  s = await host(gid);
  check('parallel duplicate requests → all 200, non-empty', par.every((r) => r.st === 200 && r.t.trim()), par);
  check('parallel duplicate requests → exactly one answer', answersOf(s, pid(D)).length === 1, s.responses);
  await D.send();
  await E.press(ansFor(0)); await F.press('2');

  await ctl(gid, 'reveal');
  for (let k = 0; k < 3; k++) for (const ph of [A, B2, C2, D, E, F]) await ph.timeout();

  // 7. השהיה וחידוש באמצע שאלה
  await ctl(gid, 'next');
  for (const ph of [A, B2, C2, D, E, F]) await untilAsked(ph);
  await ctl(gid, 'pause');
  for (let k = 0; k < 4; k++) await A.timeout();
  const pausedOk = A.status === 200;
  await ctl(gid, 'resume');
  const aAsked = await untilAsked(A);
  await A.press(ansFor(1));
  s = await host(gid);
  check('pause mid-question: phone keeps getting valid replies', pausedOk, A.last);
  check('after resume: phone is asked and the answer is recorded', aAsked && answersOf(s, pid(A)).length >= 1 && s.responses.some((r) => r.player_id === pid(A) && r.kind === 'answer'), [A.lastVar, s.responses.filter((r) => r.player_id === pid(A))]);

  // 8. בקשות פגומות
  const noCall = await fetch(`${BASE}/yemot?token=tok&ApiPhone=0500000000`);
  check('request without ApiCallId → handled (4xx, no crash)', noCall.status >= 400 && noCall.status < 500, noCall.status);
  const noTok = await fetch(`${BASE}/yemot?ApiCallId=x&ApiPhone=0500000000`);
  check('request without token → hangup reply (403), no crash', noTok.status === 403, noTok.status);
  const weird = await fetch(`${BASE}/yemot?token=tok&ApiCallId=${encodeURIComponent('"><&\'')}&ApiPhone=${encodeURIComponent('abc')}`);
  check('weird call id / phone → 200 and a reply', weird.status === 200 && (await weird.text()).trim().length > 0, weird.status);

  // 9. השרת עדיין חי
  const health = await fetch(BASE + '/api/health');
  check('server still healthy after all of the above', health.ok, health.status);
  check('every reply to Yemot was 200, non-empty, without undefined/NaN', bad.length === 0, bad.slice(0, 5));
  if (/Error|TypeError|ReferenceError/.test(child.log)) check('no server errors in log', false, child.log.slice(-1500));
}

(async () => {
  let failed = false;
  try {
    execFileSync(process.execPath, ['seed.js'], { cwd: ROOT, env: ENV });
    await startServer();
    await run();
  } catch (err) {
    failed = true;
    console.error('ERROR', err);
    if (child) console.error(child.log.slice(-2000));
  } finally {
    await stopServer();
    try { fs.rmSync(TMP, { recursive: true, force: true }); } catch { /* ignore */ }
  }
  const pass = results.filter((r) => r.ok).length;
  console.log(`\n${pass}/${results.length} yemot resilience checks passed`);
  process.exit(failed || pass !== results.length ? 1 : 0);
})();
