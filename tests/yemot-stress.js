// בדיקת עמידות של ימות המשיח (מצב שקט, כמו בערב אמיתי). מסד זמני, פורט 3996.
// מדמה את המקרה הקשה: ימות שולחת בכל בקשה את *כל* הערכים שנאספו בשיחה, כולל מפתחות שחוזרים, ב-GET וב-POST.
//   - ערב ארוך: כל הקשה של כל שחקן נקלטת, גם אחרי מאות בקשות המתנה
//   - מפתח שחוזר 30 פעמים בבקשה → נלקח הערך האחרון
//   - הקשות שגויות (5 / 0 / # בלבד) לא נקלטות ולא "תוקעות" את השחקן
//   - בקשה כפולה (ימות שולחת שוב) → תשובה אחת
//   - אתחול שרת באמצע שיחה → ממשיכים בלי קוד, והתשובה הבאה נקלטת
//   - יומן ימות נכתב ומוחזר למנחה
// הפעלה: node tests/yemot-stress.js
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, execFileSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const PORT = 3996;
const BASE = `http://127.0.0.1:${PORT}`;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'trivia-yemot-'));
const ENV = {
  ...process.env, PORT: String(PORT), PASSWORD_POLICY: 'test', QUESTION_FLOW: 'off', DB_FILE: path.join(TMP, 't.db'), ADMIN_PASSWORD: 'pw', SESSION_SECRET: 's',
  YEMOT_TOKEN: 'tok', YEMOT_WAIT_SEC: '4', BOOM_FIRST_LEAD_MS: '2000',
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, c, d) => { results.push({ name, ok: Boolean(c) }); console.log(`${c ? 'PASS' : 'FAIL'}  ${name}${c ? '' : '  →  ' + JSON.stringify(d)}`); };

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

// טלפון "גרוע": כל ערך נוסף לסוף (בלי לדרוס), והבקשה כוללת את כל הערכים שנאספו
class Phone {
  constructor(phone, callId, method) {
    this.base = [['ApiCallId', callId], ['ApiPhone', phone], ['token', 'tok']];
    this.pairs = [];
    this.method = method;
    this.lastVar = null;
    this.last = '';
  }
  async send(extra = []) {
    const qs = new URLSearchParams([...this.base, ...this.pairs, ...extra]).toString();
    const res = this.method === 'POST'
      ? await fetch(`${BASE}/yemot`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: qs })
      : await fetch(`${BASE}/yemot?${qs}`);
    this.status = res.status;
    this.last = await res.text();
    const m = this.last.match(/read=[^=]*=([^,]+),/);
    this.lastVar = m ? m[1] : null;
    return this.last;
  }
  press(v) { if (this.lastVar) this.pairs.push([this.lastVar, String(v)]); return this.send(); }
  timeout() { return this.press('None'); }
}

const answered = (s, pid) => s.responses.some((r) => r.player_id === pid && (r.kind === 'answer' || r.kind === 'gallery'));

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

async function run() {
  await api('POST', '/api/login', { password: 'pw' });
  const bank = (await api('GET', '/api/questions')).data.items;
  const qs = bank.filter((q) => q.type === 'choice' || q.type === 'number').slice(0, 7);
  const boom = (await api('POST', '/api/questions', { text: 'בום בדיקה', type: 'boom', target: 4321 })).data;
  const G = (await api('POST', '/api/games', {
    name: 'stress', settings: { eliminated_mode: 'gallery', boom_guess_sec: 3 },
    items: [...qs, boom].map((q) => ({ question_id: q.id })),
  })).data;
  const gid = G.id;
  await ctl(gid, 'start');

  // 6 שחקנים: חצי GET וחצי POST
  const P = Array.from({ length: 6 }, (_, i) => new Phone(`05300000${i}0`, `call-${i}`, i % 2 ? 'POST' : 'GET'));
  for (const ph of P) { await ph.send(); await ph.press(G.join_code); }
  check('all joined (code read: min 1 digit)', P.every((ph) => ph.lastVar && ph.lastVar.startsWith('wait_')), P.map((p) => p.last));
  let s = await host(gid);
  const pid = new Map(P.map((ph, i) => [ph, s.players.find((p) => p.name.endsWith(`${i}0`.padStart(4, '0').slice(-4)))?.id]));

  // מסך אייקונים + הרבה המתנות לפני הפרק (מצטבר: עשרות משתני wait בכל בקשה)
  await ctl(gid, 'avatars', { show: true });
  for (const [i, ph] of P.entries()) { await ph.timeout(); await ph.press(String(i + 1)); }
  await ctl(gid, 'avatars', { show: false });
  for (let k = 0; k < 30; k++) for (const ph of P) await ph.timeout();
  await ctl(gid, 'chapter');

  let lost = [];
  for (let qi = 0; qi < qs.length; qi++) {
    const q = qs[qi];
    await ctl(gid, 'next');
    for (const ph of P) await ph.timeout();               // הטלפון עובר לשאלה
    for (const [i, ph] of P.entries()) {
      if (qi === 0 && i === 0) {
        // הקשות שגויות קודם: 5, 0, # בלבד (ריק) – לא נקלטות, והשאלה נשאלת שוב
        await ph.press('5'); await ph.press('0'); await ph.press('');
        const mid = await host(gid);
        check('invalid presses not counted, player asked again', !answered(mid, pid.get(ph)) && ph.lastVar.startsWith('ans_'), [ph.lastVar, ph.last]);
      }
      if (qi === 1 && i === 1) {
        // מפתח שחוזר 30 פעמים בבקשה (29 ריקים ואז התשובה)
        const name = ph.lastVar;
        for (let k = 0; k < 29; k++) ph.pairs.push([name, 'None']);
      }
      const v = q.type === 'number' ? String(q.answer_value) : '1';
      await ph.press(v);
      if (qi === 2 && i === 2) {
        // ימות שולחת שוב בדיוק את אותה בקשה (retry)
        await ph.send();
        check('duplicate request: no error, still waiting normally', ph.status === 200 && ph.lastVar.startsWith('wait_'), ph.last);
      }
    }
    s = await host(gid);
    const miss = P.filter((ph) => !answered(s, pid.get(ph)));
    if (miss.length) lost.push({ q: qi + 1, missing: miss.map((ph) => ph.base[1][1]), last: miss.map((ph) => ph.last) });
    if (qi === 1) check('key repeated 30 times in one request → last value counted', answered(s, pid.get(P[1])), s.responses);
    if (qi === 2) check('duplicate request → one answer only', s.responses.filter((r) => r.player_id === pid.get(P[2])).length === 1, s.responses);
    await ctl(gid, 'reveal');
    for (let k = 0; k < 8; k++) for (const ph of P) await ph.timeout();   // עוד המתנות בין שאלות

    if (qi === 3) {
      // אתחול שרת באמצע שיחה (כמו node --watch) – השחקנים ממשיכים בלי להקיש קוד
      await stopServer();
      await startServer();
      await api('POST', '/api/login', { password: 'pw' });
      for (const ph of P) await ph.timeout();
      check('after server restart: phones continue without code', P.every((ph) => ph.lastVar && !ph.lastVar.startsWith('code_') && !/קוד/.test(ph.last)), P.map((p) => p.last));
    }
  }
  check('long evening: every answer of every player received', lost.length === 0, lost);
  const longest = Math.max(...P.map((ph) => new URLSearchParams([...ph.base, ...ph.pairs]).toString().length));
  check(`accumulated request size handled (${longest} bytes, ${Math.max(...P.map((ph) => ph.pairs.length))} values)`, P.every((ph) => ph.status === 200), P.map((p) => p.status));

  // הבום: שחקני הגמר מנחשים
  await ctl(gid, 'next');
  for (const ph of P) await ph.timeout();
  s = await host(gid);
  const fin = P.filter((ph) => ph.lastVar && ph.lastVar.startsWith('boom_'));
  check('boom: finalists prompted', fin.length >= 2, P.map((p) => p.lastVar));
  // הרבה ניחושים למעלה ולמטה, קרובים מאוד – אף אחד לא "פוגע" בלי המספר המדויק
  for (const v of ['300', '9999', '4000', '4500', '4320', '4322', '4300', '4330', '4320', '4322']) {
    await fin[0].press(v);
    if (fin[1]) await fin[1].press(String(10000 - Number(v)));
  }
  s = await host(gid);
  check('boom: many up/down near-misses → no winner yet', s.stage === 'boom' && !s.chapter.winner_id, [s.stage, s.chapter]);
  // שחקן שמקיש לאט (כמו במקרה האמיתי: 14 שניות בין ניחושים) – לא מודח לפני שימות שולחת "אין הקשה"
  await sleep(9000);
  s = await host(gid);
  check('boom: slow typist (past the shown clock) is not knocked out by the server', s.stage === 'boom' && !s.boom.out.includes(pid.get(fin[1])), s.boom);
  const late = await fin[1].press('1111');
  check('boom: slow typist guess is received', /m-1006/.test(late) && fin[1].lastVar.startsWith('boom_'), late);
  await fin[0].press('4321');
  s = await host(gid);
  check('boom: exact hit wins', s.stage === 'chapter_end' && s.chapter.winner_id === pid.get(fin[0]), [s.stage, s.chapter]);
  check('boom: target unchanged after many guesses', s.chapter.boom_target === 4321 || s.boom.target === 4321, [s.chapter, s.boom && s.boom.target]);
  const names = fin[0].pairs.map(([k]) => k).filter((k) => k.startsWith('boom_'));
  check('boom: every guess has its own variable name', new Set(names).size === names.length && names.length === 11, names);

  const log = (await api('GET', `/api/games/${gid}/yemot-log`)).data;
  check('yemot log available to host, with decisions', Array.isArray(log) && log.some((r) => /: (ok|win)$/.test(r.note || '')), log.slice(0, 3));
  // היומן נשמר לפי התאריך בשעון ישראל (כמו בשרת) – לא לפי UTC, שבין חצות ל-2 בלילה הוא עוד אתמול
  const day = require('../tz').localDate();
  const file = path.join(TMP, 'yemot-log', `${day}.jsonl`);
  const text = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  check('yemot log file: invalid press recorded with reason, survives restart', /invalid digit/.test(text) && /"recovered":true/.test(text));
}

(async () => {
  execFileSync(process.execPath, ['seed.js'], { cwd: ROOT, env: ENV });
  try {
    await startServer();
    await run();
  } catch (err) {
    console.error(err);
    results.push({ name: 'exception: ' + err.message, ok: false });
  } finally {
    const log = child ? child.log : '';
    await stopServer();
    const failed = results.filter((r) => !r.ok);
    if (failed.length) console.log('---- server log ----\n' + log.slice(-2000));
    try { fs.rmSync(TMP, { recursive: true, force: true }); } catch { /* קבצים נעולים */ }
    console.log(`\n${results.length - failed.length}/${results.length} yemot stress checks passed${failed.length ? '; FAILED: ' + failed.map((f) => f.name).join(' | ') : ''}`);
    process.exit(failed.length ? 1 : 0);
  }
})();
