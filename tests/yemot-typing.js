// בדיקת "הקשה שעובדת רק בפעם השנייה" – מקרים אמיתיים מהיומן של ימות המשיח.
// מסד זמני ופורט 4019 – לא נוגע במסד האמיתי.
//   - קוד שנקלט חלקית (הספרות הראשונות נבלעו בזמן הודעת הפתיחה) → מצטרפים כשיש משחק אחד מתאים
//   - ספרה אחת בלבד בקוד → לא מנחשים
//   - שאלה מספרית: ספרה ראשונה "נתפסה" בהמתנה והמשך המספר הגיע מיד → המספר המלא נקלט (12 ולא 2)
//   - ספרה בהמתנה ואחרי הפסקה הקלדה מחדש של כל המספר → המספר שהוקלד מחדש (12 ולא 112)
//   - ספרה בהמתנה ואז רק סולמית → הספרה עצמה נקלטת
//   - לפני שאלה מספרית ההמתנה אוספת מספר שלם → המספר נקלט בהקשה אחת; לפני שאלת בחירה – ספרה אחת שנשלחת מיד
//   - מספר בלי סולמית → נשלח אחרי חלון הקשה קצר (ולא בסוף השאלה), מחכים רגע לספרות נוספות, ונקלט
//   - מי שלא ענה ונשאר בשאלה הקודמת כשהבאה נפתחה → ההקשה נקלטת לשאלה שעל המסך
//   - אייקון: הספרה הראשונה הגיעה בהמתנה → מצטרפת להמשך (45 ולא 5)
//   - בום: ספרה ראשונה שהוקשה לפני שהטלפון עבר לניחוש → מצטרפת, והניחושים הבאים לא זזים
//   - הקשה מוקדמת מדי (לפני שהשאלה נפתחה) → "לא נקלט נסה שוב", פעם אחת; מי שהודח → "הודחת"; הזמן נגמר → צפצוף כפול
// הפעלה: node tests/yemot-typing.js
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const PORT = 4019;
const BASE = `http://127.0.0.1:${PORT}`;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'trivia-typing-'));
const ENV = {
  ...process.env, PORT: String(PORT), PASSWORD_POLICY: 'test', QUESTION_FLOW: 'off', DB_FILE: path.join(TMP, 't.db'), ADMIN_PASSWORD: 'pw', SESSION_SECRET: 's',
  YEMOT_TOKEN: 'tok', YEMOT_WAIT_SEC: '2', YEMOT_NUM_SEC: '2', YEMOT_NUM_WIN_SEC: '2', YEMOT_QUIET: '1',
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
    const o = this.last.match(/read=[^=]*=(.*)$/);
    const ops = o ? o[1].split(',') : [];
    this.wait = { max: ops[2], sec: ops[4], tries: ops[10] };   // כמה ספרות ימות תאסוף, כמה זמן וכמה פעמים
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
  // ---- מסך האייקונים נפתח כשהטלפון עוד בהמתנה (שקולטת ספרה אחת) ----
  const pickQ = (await api('POST', '/api/questions', { text: 'כמה זה 1 ועוד 1?', type: 'choice', options: [{ text: '1', percent: 0 }, { text: '2', percent: 100 }], time_limit_sec: 30 })).data;
  const IG = (await api('POST', '/api/games', { name: 'icons', items: [{ question_id: pickQ.id }] })).data;
  const ig = IG.id;
  await ctl(ig, 'start');
  const iconOf = async (n) => require('../shared/icons.json').find((i) => i.n === n).e;
  const avatar = async (name) => (await host(ig)).players.find((p) => String(p.phone || p.name || '').includes(name))?.avatar_text;
  const pickOn = (show) => ctl(ig, 'avatars', { show });
  const I = {};
  for (const [k, n] of [['a', 11], ['b', 12], ['c', 13], ['d', 14], ['e', 15]]) { I[k] = new Phone(`05410000${n}`, `t-i${k}`); await I[k].send(); await I[k].press(String(IG.join_code)); }
  check('icon: the wait takes one digit', I.a.wait.max === '1' && I.a.lastVar.startsWith('wait_'), I.a.wait);
  await pickOn(true);
  await I.a.press('4');
  check('icon: first digit during the wait → kept in silence, no "try again"', I.a.lastVar.startsWith('icon_') && !I.a.last.includes('לא נקלט') && !I.a.last.includes('הקישו'), I.a.last);
  await I.a.press('5');
  check('icon: 4 and then 5 → icon 45, not 5', I.a.last.includes('נבחר בהצלחה') && await avatar('0541000011') === await iconOf(45), [I.a.last, await avatar('0541000011')]);
  await I.b.press('7');
  await I.b.press('None');
  check('icon: 7 and # → icon 7', I.b.last.includes('נבחר בהצלחה') && await avatar('0541000012') === await iconOf(7), [I.b.last, await avatar('0541000012')]);
  await I.c.press('4');
  await I.c.press('46');
  check('icon: 4 and then the whole number again (446 does not exist) → icon 46', await avatar('0541000013') === await iconOf(46), [I.c.last, await avatar('0541000013')]);
  await I.d.press('1');
  await I.d.press('04');
  check('icon: three digits, 1 and then 04 → icon 104', await avatar('0541000014') === await iconOf(104), [I.d.last, await avatar('0541000014')]);
  await I.d.press('3');
  await I.d.press('1');
  check('icon: already chosen, pressing again before the game → changed to 31', await avatar('0541000014') === await iconOf(31), [I.d.last, await avatar('0541000014')]);
  await I.e.press('None');
  check('icon: nobody pressed → the instructions', I.e.lastVar.startsWith('icon_') && I.e.last.includes('הקישו את מספר האייקון'), I.e.last);
  await sleep(2100);   // ספרה שנשלחה כי החלון נגמר (בלי סולמית)
  await I.e.press('2');
  check('icon: a digit at the end of the window → waits for more digits', I.e.lastVar.startsWith('icon_') && !I.e.last.includes('נבחר'), I.e.last);
  await I.e.press('9');
  check('icon: …and joins them → icon 29', await avatar('0541000015') === await iconOf(29), [I.e.last, await avatar('0541000015')]);
  await pickOn(false);
  await ctl(ig, 'end');
  for (const k of Object.keys(I)) { const r = await fetch(`${BASE}/yemot?ApiCallId=t-i${k}&token=tok&hangup=yes`); await r.text(); }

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
  check('partial code from an unknown caller → not joined, asked again', A.lastVar && A.lastVar.startsWith('code_'), [A.lastVar, A.last]);
  await A.press(code);
  check('…and the full code then joins', A.lastVar && A.lastVar.startsWith('wait_'), [A.lastVar, A.last]);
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

  // המתנה קצרה (ספרה אחת) בזמן ששאלה מספרית פתוחה: קורה כשהטלפון עבר להמתנה בזמן הקפאה
  await ctl(gid, 'pause');
  for (const ph of [A, B, C]) await ph.press('None');
  await ctl(gid, 'resume');
  // A: "1" נתפס בהמתנה, ו-"2#" מגיע מיד → 12
  await A.press('1');
  const aAsked = A.lastVar && A.lastVar.startsWith('num_');
  await A.press('2');
  // B: "1" בהמתנה, הפסקה, ואז הקלדה מחדש של "12" → 12 (לא 112)
  await B.press('1');
  await sleep(3500);                                     // לא סמוך לסוף של חלון הקשה (2 שניות) – כלומר הסתיים בסולמית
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
  await ctl(gid, 'end');
  await typingAndSounds();
}

// ---------- מספר שלם בזמן ההמתנה, ותגובה לכל הקשה שלא נקלטה ----------
async function typingAndSounds() {
  const DOUBLE = 'm-1006.m-1006';                       // "לא נקלט"
  const again = (r) => /^id_list_message=t-לא נקלט נסה שוב&read=/.test(r) && r.split('לא נקלט').length === 2;   // פעם אחת, מחוץ ל-read
  const one = (r) => r.includes('m-1006') && !r.includes(DOUBLE);   // "נקלט"
  const q = async (body) => (await api('POST', '/api/questions', { time_limit_sec: 60, ...body })).data.id;
  const choice = (text) => q({ text, type: 'choice', options: [{ text: 'א', percent: 100 }, { text: 'ב', percent: 40 }, { text: 'ג', percent: 0 }] });
  const number = (text, v) => q({ text, type: 'number', answer_value: v });
  const c1 = await choice('בחירה ראשונה');
  const n1 = await number('מספר ראשון', 137);
  const poll = await q({ text: 'סקר', type: 'poll', options: [{ text: 'א' }, { text: 'ב' }], ask_option: 1 });
  const c4 = await choice('בחירה בלי תשובה');
  const c5 = await choice('הבאה אחריה');
  const n3 = await number('מספר אחרי בחירה', 88);
  const c2 = await choice('בחירה שנייה');
  const c3 = await choice('בחירה שלישית');
  const n2 = await number('מספר שני', 50);
  const boom = await q({ text: 'בום', type: 'boom', target: 4321 });
  // פרק 1 בלי הדחות, פרק 2 עם הדחות עד הבום
  const g = (await api('POST', '/api/games', {
    name: 'typing 2', settings: { finalists: 1, eliminated_mode: 'out', no_elim: [1] },
    items: [[c1, 1], [n1, 1], [poll, 1], [c4, 1], [c5, 1], [n3, 1], [c2, 2], [c3, 2], [n2, 2], [boom, 2]].map(([question_id, chapter]) => ({ question_id, chapter })),
  })).data;
  const gid = g.id;
  await ctl(gid, 'start');
  const [D, E, F, H, J] = ['1', '2', '3', '4', '5'].map((n) => new Phone(`054200000${n}`, `t2-${n}`));
  for (const ph of [D, E, F, H, J]) { await ph.send(); await ph.press(String(g.join_code)); }
  let s;
  const pid = (ph) => s.players.find((p) => String(p.phone || '').endsWith(ph.phone.slice(-4)))?.id;
  const got = async (ph, kind) => { s = await host(gid); return s.responses.find((r) => r.player_id === pid(ph) && r.kind === kind); };
  const all = async (...phones) => { for (const ph of phones) await ph.press('None'); };
  const isNumWait = (ph) => ph.lastVar?.startsWith('wait_') && ph.wait.max === '9' && ph.wait.tries === '3' && ph.wait.sec === '2';
  const isOneDigitWait = (ph) => ph.lastVar?.startsWith('wait_') && ph.wait.max === '1';

  let r = await D.press('3');
  check('lobby: pressing too early → "לא נקלט נסה שוב", once', again(r), r);

  // פרק 1, שאלת בחירה
  await ctl(gid, 'chapter');
  await all(D, E, F, H);
  check('before a choice question the wait takes one digit (sent at once)', isOneDigitWait(D), [D.lastVar, D.wait]);
  r = await D.press('2');
  check('just before the question opens → "לא נקלט נסה שוב", once', again(r), r);
  await ctl(gid, 'next');
  r = await D.press('2');
  check('choice: digit pressed while waiting is recorded', one(r) && (await got(D, 'answer'))?.digit === 2, r);
  check('after answering, with a number question next, the wait takes a whole number', isNumWait(D), [D.lastVar, D.wait]);
  await all(E, H);                                      // E ו-H בשאלה עצמה, בלי לענות
  check('question prompt is asked once, until the end of the question (not 3 times)', E.lastVar.startsWith('ans_') && E.wait.tries === '1' && Number(E.wait.sec) > 50, [E.lastVar, E.wait]);
  await ctl(gid, 'close');
  r = await D.press('3');
  check('pressing after the time is over → double beep, not "try again"', r.includes(DOUBLE) && !r.includes('נסה שוב'), r);
  await ctl(gid, 'reveal');
  await all(E, H);
  r = await H.press('137');
  check('number typed before the question opens → "לא נקלט נסה שוב", once', again(r), r);

  // שאלה מספרית
  await ctl(gid, 'next');
  await D.press('None');                                // D עבר לשאלה ולא ענה
  check('phone that polls during the question gets the number prompt, one window at a time', D.lastVar.startsWith('num_') && D.wait.max === '9' && D.wait.sec === '2' && D.wait.tries === '1', [D.lastVar, D.wait]);
  r = await H.press('137');
  const h0 = { at: Date.now(), ms: (await got(H, 'answer'))?.ms };
  check('number typed while waiting is recorded whole, at once', one(r) && Number((await got(H, 'answer'))?.value) === 137, [r, s.responses]);
  r = await H.press('5');
  check('answering again → "כבר ענית"', r.includes('כבר ענית'), r);
  // E: חלון ההקשה נגמר באמצע (בלי סולמית) – הספרה הראשונה לבד לא נקלטת, וההמשך משלים אותה
  await sleep(2200);
  await E.press('1');
  const isMore = (ph) => /^(num|est)_/.test(ph.lastVar || '') && ph.wait.tries === '1' && ph.wait.sec === '2' && Number(ph.wait.max) < 9;
  check('number cut by the end of the window is not recorded yet, the phone waits for more digits', isMore(E) && !(await got(E, 'answer')), [E.lastVar, E.wait, s.responses]);
  await E.press('37');
  check('…and the rest of the number completes it (137)', Number((await got(E, 'answer'))?.value) === 137, s.responses);
  // D: מספר שלם בלי סולמית, בשאלה עצמה – נקלט כשלא הגיעו ספרות נוספות
  await D.press('None');
  await sleep(2200);
  await D.press('150');
  const waits = isMore(D) && !(await got(D, 'answer'));
  const arrived = Date.now();
  await sleep(900);
  r = await D.press('None');
  check('number without # (no more digits) is recorded, with the "received" beep', waits && one(r) && Number((await got(D, 'answer'))?.value) === 150, [r, s.responses]);
  check('…and our own wait does not count as the player\'s time', Math.abs((await got(D, 'answer')).ms - (arrived - h0.at) - h0.ms) < 400, [(await got(D, 'answer')).ms, arrived - h0.at, h0.ms]);
  // J: החלון הקודם נגמר 500 מ"ש אחרי הזמן שלו – אז מה שמגיע 100 מ"ש אחרי סוף חלון הוא עוד סולמית, ולא מספר שנקטע
  await J.press('None');
  await sleep(2500);
  await J.press('None');
  await sleep(2100);
  await J.press('95');
  check('# at the very end of a window → recorded at once', one(J.last) && Number((await got(J, 'answer'))?.value) === 95, [J.last, J.lastVar]);
  // F: בלי סולמית, ואז מקיש הכול מחדש – לא 1515 ולא 15150
  await F.press('None');
  await F.press('None');
  await sleep(2200);
  await F.press('15');
  await F.press('150');
  check('number retyped in full while waiting for more digits → 150 (not 15150)', Number((await got(F, 'answer'))?.value) === 150, [F.last, s.responses]);
  await ctl(gid, 'reveal');
  await D.press('None');

  // סקר: הצבעה בספרה אחת, ואז הערכה כמספר שלם
  await ctl(gid, 'next');
  r = await D.press('1');
  check('poll: vote pressed while waiting is recorded', one(r) && (await got(D, 'vote'))?.digit === 1, r);
  check('after voting the wait takes a whole number (the estimate)', isNumWait(D), [D.lastVar, D.wait]);
  await ctl(gid, 'close');
  r = await D.press('55');
  check('press between the vote and the estimate → "לא נקלט נסה שוב"', again(r), r);
  await ctl(gid, 'open_estimate');
  r = await D.press('40');
  check('estimate typed while waiting is recorded whole', one(r) && Number((await got(D, 'estimate'))?.value) === 40, [r, s.responses]);
  await ctl(gid, 'close');
  await ctl(gid, 'reveal');
  await ctl(gid, 'reveal');

  // F לא עונה על שאלה ונשאר "תקוע" בה; השאלה הבאה נפתחת – ההקשה שלו נקלטת לשאלה שעל המסך
  await ctl(gid, 'next');
  await all(F, E);
  const stuck = F.lastVar;
  await ctl(gid, 'reveal');
  await ctl(gid, 'next');
  r = await F.press('2');
  check('phone stuck on an unanswered question: the press counts for the question on the screen', stuck.startsWith(`ans_${c4}_`) && one(r) && (await got(F, 'answer'))?.digit === 2 && s.question.id === c5, [stuck, r, s.responses]);
  // E עדיין תקוע בשאלה c4, ועכשיו נפתחת שאלה מספרית: הספרה היא תחילת המספר, והטלפון עובר לשאלה
  await ctl(gid, 'reveal');
  r = await E.press('3');
  check('stuck phone, nothing open on the screen → an answer, never silence', r.includes(DOUBLE) || again(r), r);
  await all(E);
  await ctl(gid, 'next');
  await E.press('88');
  check('…and afterwards it answers the next question normally', Number((await got(E, 'answer'))?.value) === 88, [E.last, s.responses]);
  await ctl(gid, 'reveal');
  await ctl(gid, 'next');                               // סוף פרק 1
  await all(D, E, F, H);

  // פרק 2, עם הדחות: H לא עונה ומודח
  await ctl(gid, 'chapter');
  await all(D, E, F, H);
  await ctl(gid, 'next');
  for (const ph of [D, E, F]) await ph.press('1');
  await ctl(gid, 'reveal');
  await all(D, E, F, H);
  s = await host(gid);
  check('the player who did not answer is eliminated', s.players.find((p) => p.id === pid(H))?.status === 'eliminated', s.players.map((p) => [p.name, p.status]));
  await all(H);
  r = await H.press('1');
  check('eliminated player pressing between questions hears "הודחת", not "try again"', r.includes('הודחת') && !r.includes('נסה שוב'), r);
  await ctl(gid, 'next');
  r = await H.press('1');
  check('eliminated player pressing on a choice question hears "הודחת"', r.includes('הודחת') && !(await got(H, 'answer')), r);
  for (const ph of [D, E, F]) await ph.press('1');
  await ctl(gid, 'reveal');
  await all(D, E, F, H);
  await ctl(gid, 'next');
  r = await H.press('12');
  check('eliminated player pressing on a number question hears "הודחת"', r.includes('הודחת') && !(await got(H, 'answer')), r);
  await ctl(gid, 'reveal');
  await all(D, E, F, H);
  await ctl(gid, 'next');
  s = await host(gid);
  r = await H.press('5');
  check('spectator pressing during the boom → double beep', s.stage === 'boom' && r.includes(DOUBLE), [s.stage, r]);
  // שחקן גמר שהקיש לפני שהטלפון עבר לבום: ההודעה פעם אחת, מחוץ להקשה עצמה (ימות חוזרת 3 פעמים על מה שבתוך read)
  const fin = [D, E, F].find((ph) => s.boom.finalists.includes(pid(ph)));
  const guesses = async () => (await host(gid)).boom.guesses.filter((x) => x.player_id === pid(fin)).map((x) => Number(x.value));
  check('before a boom the wait takes a whole guess', fin.wait.max === '4' && fin.lastVar.startsWith('wait_'), [fin.lastVar, fin.wait]);
  await sleep(2100);                                     // הספרה נשלחה כי חלון ההמתנה נגמר באמצע ההקשה
  r = await fin.press('4');
  check('boom: the first digit pressed too early → kept in silence', !again(r) && fin.lastVar.startsWith('boom_') && fin.wait.max === '3' && !(await guesses()).length, [r, fin.wait]);
  r = await fin.press('000');
  check('…and joins the rest: 4 and then 000 → 4000', one(r) && (await guesses()).join() === '4000', [r, await guesses()]);
  r = await fin.press('4100');
  check('…and the next guess is not shifted', one(r) && fin.wait.max === '4' && (await guesses()).sort().join() === '4000,4100', [r, await guesses()]);
  // בחירת אייקון: הקשה לפני שהטלפון עבר לבחירה
  await ctl(gid, 'reveal');
  await all(D);
  await ctl(gid, 'avatars', { show: true });
  r = await D.press('7');
  check('pressing before the icon prompt → kept, waiting in silence for the rest of the number', !again(r) && D.lastVar.startsWith('icon_'), r);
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
