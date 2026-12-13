// בדיקת מהלך הצגת השאלה: מסך הסבר (פעם אחת לכל סוג) → השאלה → האפשרויות → קבלת תשובות.
//   - הקשות נקלטות רק מ-ANSWER_LEAD_MS לפני שהמסך מציג "הקישו", והטלפון כבר בשלב ההקשה
//   - זמנים: שאלה → משחק → ברירת מחדל · מה נחשף למסך בכל שלב · דילוג של המנחה · הקפאה · סקר + הערכה · בום
//   - כולם ענו: השאלה נסגרת בלי לחכות לסוף הטיימר (מי שניתק – לא מחכים לו)
// מסד זמני ופורט 3978 – לא נוגע במסד האמיתי. הפעלה: node tests/question-flow.js
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const PORT = 3978;
const BASE = `http://127.0.0.1:${PORT}`;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'trivia-flow-'));
const ENV = {
  ...process.env, PORT: String(PORT), PASSWORD_POLICY: 'test', DB_FILE: path.join(TMP, 't.db'), ADMIN_PASSWORD: 'pw', SESSION_SECRET: 's',
  YEMOT_TOKEN: 'tok', YEMOT_WAIT_SEC: '4', YEMOT_QUIET: '1', QUESTION_FLOW: '', ANSWER_LEAD_MS: '2000', AUTO_SCALE: '0.1', BOOM_DRAW_SHOW_MS: '4000', BOOM_CARD_MS: '1000',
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
const screen = async (G) => (await api('GET', `/api/screen/${G.id}?k=${G.screen_key}`)).data;
async function until(gid, stage, ms = 8000) {
  const end = Date.now() + ms;
  let h = null;
  while (Date.now() < end) { h = await host(gid); if (h.stage === stage) return h; await sleep(60); }
  throw new Error(`stage ${stage} not reached (now ${h && h.stage})`);
}

class Phone {
  constructor(phone, callId) {
    this.base = [['ApiCallId', callId], ['ApiPhone', phone], ['token', 'tok']];
    this.pairs = [];
  }
  async send() {
    const res = await fetch(`${BASE}/yemot?${new URLSearchParams([...this.base, ...this.pairs])}`);
    this.last = await res.text();
    const m = this.last.match(/read=[^=]*=([^,]+),yes,(\d+),(\d+),(\d+),[^,]*,[^,]*,[^,]*,[^,]*,[^,]*,(\d+)/);
    this.lastVar = m ? m[1] : null;
    this.sec = m ? Number(m[4]) : null;
    this.tries = m ? Number(m[5]) : null;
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
async function stopServer() { const c = child; if (!c) return; child = null; c.kill(); await new Promise((r) => { c.once('exit', r); setTimeout(r, 2000); }); }

let seq = 0;
async function setup(items, settings, players = 2) {
  const r = await api('POST', '/api/games', { name: 'flow', items, settings });
  const G = r.data;
  if (!G.id) throw new Error('create game: ' + JSON.stringify(r));
  await ctl(G.id, 'start');
  const P = [];
  for (let i = 0; i < players; i++) {
    seq += 1;
    const ph = new Phone('05431' + String(seq).padStart(5, '0'), 'flow-' + seq);
    await ph.send();
    await ph.press(G.join_code);
    P.push(ph);
  }
  await ctl(G.id, 'chapter');
  for (const ph of P) await ph.press('None');
  return { G, gid: G.id, P };
}
const question = async (q) => { const r = await api('POST', '/api/questions', q); if (!r.data.id) throw new Error(JSON.stringify(r.data)); return r.data; };
const opts = (...a) => a.map(([text, percent]) => ({ text, percent }));

async function run() {
  await api('POST', '/api/login', { password: 'pw' });

  // ---------- הגדרות המנהלת ----------
  const flow0 = (await api('GET', '/api/admin/question-flow')).data;
  check('admin: defaults', flow0.show_sec === 8 && flow0.options_sec === 5 && flow0.boom_show_sec === 5 && flow0.intro.choice.sec === 15 && flow0.intro.number.sec === 15 && flow0.intro.choice.on && flow0.intro.boom.text && flow0.defaults.show_sec === 8, flow0);
  const bad = await api('PUT', '/api/admin/question-flow', { show_sec: 500 });
  check('admin: invalid seconds rejected', bad.status === 400 && bad.data.error, bad);
  const saved = (await api('PUT', '/api/admin/question-flow', {
    show_sec: 3, options_sec: 4, intro: { choice: { sec: 1, title: 'אמריקאית', text: 'יהיו {n} אפשרויות' }, number: { sec: 0 }, poll: { on: false }, boom: { sec: 1, text: '{sec} שניות' } },
  })).data;
  check('admin: partial save keeps the rest', saved.show_sec === 3 && saved.intro.choice.sec === 1 && saved.intro.choice.on && saved.intro.number.title === flow0.intro.number.title && saved.intro.poll.on === false, saved);
  check('timing endpoint', JSON.stringify((await api('GET', '/api/questions/timing')).data) === '{"show_sec":3,"options_sec":4,"boom_show_sec":5}');
  {
    const keep = cookie; cookie = '';
    check('admin: anonymous blocked', [401, 403].includes((await api('GET', '/api/admin/question-flow')).status));
    cookie = keep;
  }

  // ---------- שדות השאלה והמשחק ----------
  const c1 = await question({ text: 'שאלה א', type: 'choice', options: opts(['א', 100], ['ב', 0], ['ג', 50]), time_limit_sec: 30 });
  const c2 = await question({ text: 'שאלה ב', type: 'choice', options: opts(['א', 100], ['ב', 0]), time_limit_sec: 30, show_sec: 0, options_sec: 0 });
  const n1 = await question({ text: 'מספרית', type: 'number', answer_value: 40, time_limit_sec: 30, show_sec: 4, options_sec: 9 });
  const n2 = await question({ text: 'מספרית 2', type: 'number', answer_value: 40, time_limit_sec: 30 });
  const po = await question({ text: 'סקר', type: 'poll', options: opts(['א'], ['ב']), time_limit_sec: 30, show_sec: 2, options_sec: 1 });
  const b1 = await question({ text: 'בום', type: 'boom', target: 1234 });
  check('question: show/options seconds stored', c1.show_sec === null && c2.show_sec === 0 && c2.options_sec === 0 && n1.show_sec === 4 && n1.options_sec === null, [c1, c2, n1]);
  check('question: bad seconds rejected', (await api('POST', '/api/questions', { text: 'x', type: 'choice', options: opts(['א', 100], ['ב', 0]), show_sec: 999 })).status === 400);

  // ---------- משחק 1: אמריקאית – הסבר, שאלה, אפשרויות, מענה ----------
  let { G, gid, P } = await setup([c1, c2, n1].map((q) => ({ question_id: q.id })), {});
  await ctl(gid, 'next');
  let h = await host(gid);
  check('intro: first choice question shows the explanation', h.stage === 'intro' && h.intro.text === 'יהיו 3 אפשרויות' && h.pre.sec === 1 && h.pre.next === 'show' && h.pre.ends_at > h.server_now, h.pre);
  let s = await screen(G);
  check('intro: screen does not get the question', s.stage === 'intro' && s.question.text === '' && s.question.options.length === 0, s.question);
  h = await until(gid, 'show');
  s = await screen(G);
  check('show: screen gets the text only', s.question.text === 'שאלה א' && s.question.options.length === 0 && s.pre.next === 'options' && s.pre.sec === 3 && s.pre.warning.includes('אחרי שהטיימר'), s.pre);
  await P[0].press('1');
  check('show: press is rejected with "try again"', P[0].last.includes('לא נקלט') && (await host(gid)).responses.length === 0, P[0].last);
  check('show: the wait ends when the phones open', P[0].tries === 1 && P[0].sec >= 4 && P[0].sec <= 5, [P[0].sec, P[0].tries]);
  h = await until(gid, 'options');
  s = await screen(G);
  check('options: screen gets the options', s.question.options.length === 3 && s.pre.next === 'open' && s.pre.sec === 4, s.pre);
  const opensAt = h.pre.ends_at;
  await P[1].press('2');
  check('options: press before the lead is rejected', (await host(gid)).responses.length === 0 && P[1].last.includes('לא נקלט'), P[1].last);
  await sleep(Math.max(0, opensAt - 1500 - Date.now()));
  await P[0].press('None');
  h = await host(gid);
  check('lead: phone is already asked for the answer while the screen shows options', h.stage === 'options' && P[0].lastVar.startsWith('ans_'), [h.stage, P[0].last]);
  check('lead: phone stays open until the end of the answer time', P[0].sec >= 30 && P[0].sec <= 32, P[0].sec);
  await P[0].press('1');
  h = await host(gid);
  check('lead: press is accepted', h.stage === 'options' && h.responses.length === 1 && h.responses[0].ms === 0, [h.stage, h.responses]);
  h = await until(gid, 'open');
  check('open: starts exactly when the timer ended', Math.abs(h.opened_at - opensAt) < 60 && h.pre === null, [h.opened_at, opensAt]);
  await P[1].press('3');
  h = await host(gid);
  check('open: press accepted', h.responses.length === 2 && h.responses.some((r) => r.ms > 0 && r.ms < 3000), h.responses);
  await ctl(gid, 'close'); await ctl(gid, 'reveal');

  // ---------- שאלה שנייה מאותו סוג, זמנים 0: בלי הסבר, נפתחת מיד ----------
  h = await ctl(gid, 'next');
  check('second question of the type, zero times: opens at once, no intro', h.stage === 'open' && h.pre === null, h.stage);
  await ctl(gid, 'close'); await ctl(gid, 'reveal');

  // ---------- מספרית: הסבר עד הלחיצה, בלי שלב אפשרויות, דילוג של המנחה, הקפאה ----------
  h = await ctl(gid, 'next');
  check('manual intro (0 sec): waits for the host', h.stage === 'intro' && h.pre.ends_at === null && h.pre.answers_at === null, h.pre);
  await sleep(700);
  check('manual intro: still waiting', (await host(gid)).stage === 'intro');
  h = await ctl(gid, 'next');
  check('show: question override (4 sec), next is the answer', h.stage === 'show' && h.pre.sec === 4 && h.pre.next === 'open', h.pre);
  const before = h.pre.ends_at;
  await ctl(gid, 'pause');
  await sleep(1000);
  h = await ctl(gid, 'resume');
  check('pause: timer shifted', h.pre.ends_at - before >= 900 && h.stage === 'show', h.pre.ends_at - before);
  h = await ctl(gid, 'next');
  let left = h.pre.ends_at - h.server_now;
  check('skip: shortened to the lead, not opened at once', h.stage === 'show' && left > 1500 && left <= 2000, [h.stage, left]);
  h = await ctl(gid, 'next');
  check('skip again: no effect', h.stage === 'show' && Math.abs(h.pre.ends_at - h.server_now - left) < 400, h.pre);
  await P[0].press('None');
  check('skip: phones open immediately', P[0].lastVar.startsWith('num_'), P[0].last);
  check('close while showing: rejected', (await api('POST', `/api/games/${gid}/close`)).status === 400);
  check('reveal while showing: rejected', (await api('POST', `/api/games/${gid}/reveal`)).status === 400);
  await until(gid, 'open', 3500);
  await P[0].press('40');
  h = await host(gid);
  check('number answer accepted', h.responses.length === 1 && h.responses[0].value === 40, h.responses);
  h = await ctl(gid, 'back');
  check('back: question not done', h.stage === 'idle' && h.responses.length === 0, h.stage);
  await ctl(gid, 'end');

  // ---------- משחק 2: סקר + הערכה, זמני משחק, בום ----------
  ({ G, gid, P } = await setup([po, n2, b1].map((q) => ({ question_id: q.id })), { show_sec: 2, finalists: 2, eliminated_mode: 'out' }));
  check('game settings stored', G.settings.show_sec === 2 && G.settings.options_sec === null, G.settings);
  const g2 = (await api('PUT', `/api/games/${gid}`, { name: 'flow', settings: { exact_bonus: 100 } })).data;
  check('game settings: untouched field kept', g2.settings.show_sec === 2 && g2.settings.exact_bonus === 100, g2.settings);
  h = await ctl(gid, 'next');
  check('poll: disabled intro is skipped', h.stage === 'show' && h.pre.sec === 2, [h.stage, h.pre]);
  await until(gid, 'options'); await until(gid, 'open');
  await P[0].press('None'); await P[0].press('1');
  await P[1].press('None'); await P[1].press('1');
  check('poll: votes accepted', (await host(gid)).responses.length === 2);
  await ctl(gid, 'close');
  h = await ctl(gid, 'open_estimate');
  check('estimate: shown before it opens', h.stage === 'est_show' && h.pre.next === 'est_open' && h.pre.sec === 2, h.pre);
  await P[0].press('None');
  check('estimate: phone opens in the lead', P[0].lastVar.startsWith('est_'), P[0].last);
  await P[0].press('100');
  h = await until(gid, 'est_open');
  check('estimate: answer accepted in the lead', h.responses.filter((r) => r.kind === 'estimate').length === 1, h.responses);
  await ctl(gid, 'close'); await ctl(gid, 'reveal'); await ctl(gid, 'reveal');
  h = await ctl(gid, 'next');
  check('number: intro of a new type in the same game', h.stage === 'intro' && h.intro.type === 'number', h.intro);
  h = await ctl(gid, 'next');
  check('number: game-level show time', h.stage === 'show' && h.pre.sec === 2, h.pre);

  // ---------- אתחול שרת באמצע שלב הצגה ----------
  await stopServer();
  await startServer();
  await api('POST', '/api/login', { password: 'pw' });
  h = await until(gid, 'open', 5000);
  check('restart: the show stage continues to the answer', h.stage === 'open');
  await ctl(gid, 'close'); await ctl(gid, 'reveal');
  h = await ctl(gid, 'next');
  check('boom: explanation', h.stage === 'intro' && h.intro.text === '10 שניות', h.intro);
  h = await until(gid, 'show');
  // בבום: כרטיס "בום!" (card_ms) ואחריו השאלה עם טיימר של boom_show_sec – זמן ההצגה של המשחק (2) לא חל על הבום
  check('boom: card, then the question with a timer', h.pre.next === 'boom' && h.pre.sec === 5 && h.pre.card_ms === 1000
    && Math.abs(h.pre.ends_at - h.pre.answers_at) < 5 && h.pre.ends_at - h.server_now > 5000 && h.pre.ends_at - h.server_now <= 6100, h.pre);
  await P[0].press('None');
  h = await until(gid, 'boom', 9000);
  check('boom: opens after the show', Boolean(h.boom), h.stage);
  await P[0].press('None');
  check('boom: phone is asked to guess', P[0].lastVar.startsWith('boom_'), P[0].last);
  await ctl(gid, 'end');

  // ---------- כולם ענו: השאלה נסגרת בלי לחכות לסוף הטיימר ----------
  ({ G, gid, P } = await setup([c2, n2].map((q) => ({ question_id: q.id })), {}, 3));
  await ctl(gid, 'next');
  await until(gid, 'open', 4000);
  for (const ph of P.slice(0, 2)) { await ph.press('None'); await ph.press('1'); }
  await sleep(1500);
  h = await host(gid);
  check('all answered: not everyone yet – still open', h.stage === 'open' && h.responses.length === 2 && !h.all_answered, [h.stage, h.responses.length]);
  await P[2].press('None'); await P[2].press('2');
  h = await until(gid, 'closed', 2500);
  check('all answered: closes before the timer ends', h.all_answered === true && h.server_now - h.opened_at < 10000, [h.all_answered, h.server_now - h.opened_at]);
  check('all answered: the screen is told', (await screen(G)).all_answered === true);
  await ctl(gid, 'reveal');
  check('all answered: flag gone after the reveal', (await host(gid)).all_answered === false);
  await ctl(gid, 'next');                                          // מסך הסבר של מספרית (עד הלחיצה)
  await fetch(`${BASE}/yemot?${new URLSearchParams([...P[2].base, ['hangup', 'yes']])}`);
  await ctl(gid, 'next');
  await until(gid, 'open', 6000);
  for (const ph of P.slice(0, 2)) { await ph.press('None'); await ph.press('40'); }
  h = await until(gid, 'closed', 2500);
  check('all answered: a player who hung up is not waited for', h.all_answered === true && h.responses.length === 2, [h.all_answered, h.responses.length]);
  await ctl(gid, 'end');

  // ---------- ריצה אוטומטית: מסך הסבר ידני לא נתקע ----------
  ({ gid } = await setup([{ question_id: n2.id }], { show_sec: 1, autoplay: true }));
  await until(gid, 'show', 6000);
  await until(gid, 'open', 4000);
  check('autoplay: manual intro advances by itself', true);
  await ctl(gid, 'end');
}

(async () => {
  let code = 0;
  try { await startServer(); await run(); } catch (err) { console.error(err); if (child) console.error(child.log.slice(-1500)); code = 1; }
  await stopServer();
  const fails = results.filter((r) => !r.ok);
  console.log(`\n${results.length - fails.length}/${results.length} עברו`);
  try { fs.rmSync(TMP, { recursive: true, force: true }); } catch { /* הקובץ עוד פתוח */ }
  process.exit(code || (fails.length ? 1 : 0));
})();
