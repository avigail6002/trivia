// בדיקת הטלפון (ימות המשיח) בשאלות הקבוצתיות "אש נגד קרח" – שאלת מספר / מילה באופן team (docs/SPEC-modes.md סעיפים 6–7,
// docs/SPEC-teams.md סעיף 8): "אתם בקבוצת…", חלון ניחוש (מספר: עד מספר הספרות של התשובה / סולמית; מילה: בדיוק אורך המילה),
// ניחוש אחד לשחקן (אישור, ואז המתנה; ניחוש נוסף – "כבר ניחשת"), ניחוש שנקטע בסוף החלון (מחכים לשאר הספרות), הקשה לא תקינה,
// הקשה בהמתנה, סיום כשכולם ניחשו / הכרעה של המנחה, הודעת סוף הסבב והנקודות (ממוצע הקבוצה), שחזור שיחה אחרי אתחול,
// מצב שקט ומצב "גורל". וגם שאלת מילה בטלפון: ניחוש אישי (N ספרות, לא תקין → שוב) ובום מילה.
// שני שרתים (רגיל ושקט), כל אחד עם מסד זמני משלו. הפעלה: node tests/yemot-teams.js
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, c, d) => { results.push({ name, ok: Boolean(c) }); console.log(`${c ? 'PASS' : 'FAIL'}  ${name}${c ? '' : '  →  ' + JSON.stringify(d).slice(0, 900)}`); };
const TEAM_SEC = 3;   // חלון ניחוש קצר – כדי לבדוק ניחוש שנקטע בלי לחכות הרבה

function server(port, quiet) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'trivia-yteams-'));
  const env = {
    ...process.env, PORT: String(port), PASSWORD_POLICY: 'test', QUESTION_FLOW: 'off', DB_FILE: path.join(tmp, 't.db'), ADMIN_PASSWORD: 'pw',
    SESSION_SECRET: 's', YEMOT_TOKEN: 'tok', YEMOT_QUIET: quiet ? '1' : '0', BOOM_CARD_MS: '0', TEAMS_SHOW_SEC: '0', YEMOT_TEAM_SEC: String(TEAM_SEC), ALL_ANSWERED_MS: '200',
  };
  const base = `http://127.0.0.1:${port}`;
  let cookie = '';
  const S = {
    base,
    async start() {
      S.child = spawn(process.execPath, ['server.js'], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
      S.child.log = '';
      S.child.stdout.on('data', (d) => { S.child.log += d; });
      S.child.stderr.on('data', (d) => { S.child.log += d; });
      for (let i = 0; i < 50; i++) {
        try { if ((await fetch(base + '/api/health')).ok) break; } catch { /* עוד לא עלה */ }
        await sleep(200);
      }
      await S.api('POST', '/api/login', { password: 'pw' });
    },
    async api(method, url, body) {
      const opts = { method, headers: { cookie } };
      if (body !== undefined) { opts.body = JSON.stringify(body); opts.headers['content-type'] = 'application/json'; }
      const res = await fetch(base + url, opts);
      const set = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
      if (set.length) cookie = set.map((c) => c.split(';')[0]).join('; ');
      const text = await res.text();
      try { return { status: res.status, data: JSON.parse(text) }; } catch { return { status: res.status, data: text }; }
    },
    async control(gid, action, body) {
      const r = await S.api('POST', `/api/games/${gid}/${action}`, body);
      if (r.status !== 200) throw new Error(`${action} failed: ${JSON.stringify(r.data)}`);
      return r.data;
    },
    host: async (gid) => (await S.api('GET', `/api/games/${gid}/host`)).data,
    async q(body) { const r = await S.api('POST', '/api/questions', body); if (r.status !== 201) throw new Error(JSON.stringify(r.data)); return r.data; },
    async game(name, items, settings = {}) {
      const r = await S.api('POST', '/api/games', { name, settings, items });
      if (r.status !== 200) throw new Error(JSON.stringify(r.data));
      return r.data.id;
    },
    // מתקדמים (next) עד שלב מסוים
    async until(gid, stage) {
      for (let i = 0; i < 6; i++) {
        const s = await S.control(gid, 'next');
        if (s.stage === stage) return s;
      }
      throw new Error(`stage ${stage} not reached`);
    },
    stop() { if (S.child) S.child.kill(); },
  };
  return S;
}

// טלפון מדומה – כמו ב-tests/mines.js
class Phone {
  constructor(S, phone, callId) {
    this.S = S;
    this.phone = phone;
    this.params = { ApiCallId: callId, ApiPhone: phone, ApiDID: '035550000', token: 'tok' };
    this.lastVar = null;
    this.last = '';
  }
  async send() {
    const res = await fetch(`${this.S.base}/yemot?${new URLSearchParams(this.params)}`);
    this.last = await res.text();
    const m = this.last.match(/read=[^=]*=([^,]+),/);
    this.lastVar = m ? m[1] : null;
    return this.last;
  }
  press(digits) { if (this.lastVar) this.params[this.lastVar] = String(digits); return this.send(); }
  timeout() { return this.press('None'); }
  get ops() { const m = this.last.match(/read=[^=]*=(.*)$/); return m ? m[1].split(',') : []; }
  get max() { return Number(this.ops[2]); }
  get sec() { return Number(this.ops[4]); }
  get prompt() { const m = this.last.match(/read=([^=]*)=/); return m ? m[1] : ''; }
  get said() { const m = this.last.match(/id_list_message=([^&]*)&/); return m ? m[1] : ''; }
  get team() { return Boolean(this.lastVar && this.lastVar.startsWith('team_')); }
  has(text) { return this.last.includes(text); }
}
async function joinAll(S, gid, n, tag) {
  const code = (await S.host(gid)).game.join_code;
  const P = Array.from({ length: n }, (_, i) => new Phone(S, `05${tag}00000${i + 1}`, `${tag}-call-${i + 1}`));
  for (const ph of P) { await ph.send(); await ph.press(code); }
  const s = await S.host(gid);
  for (const ph of P) ph.id = s.players.find((p) => p.phone === ph.phone).id;
  return P;
}

const NACK = 'm-1006.m-1006';
const ACK = 'm-1006';
const NUM = (extra = {}) => ({ text: 'כמה שנים חי מתושלח?', type: 'number', answer_value: 969, unit: 'שנים', time_limit_sec: 90, ...extra });
const WORD = (extra = {}) => ({ text: 'נשארת לוחשת אחרי שהאש כבתה', type: 'word', word: 'גחלת', decoys: 'שרמ', time_limit_sec: 90, ...extra });
const T = (question_id, chapter = 1) => ({ question_id, chapter, mode: 'team' });
const waiting = (ph) => Boolean(ph.lastVar && ph.lastVar.startsWith('wait_'));
async function waitStage(S, gid, stage, ms = 4000) {
  for (let t = 0; t < ms; t += 100) { if ((await S.host(gid)).stage === stage) return true; await sleep(100); }
  return false;
}

// ---------- מצב רגיל (עם הקראות) ----------
async function loud() {
  const S = server(3973, false);
  await S.start();
  try {
    const qn = await S.q(NUM());
    const qw = await S.q(WORD());
    const qt = await S.q(NUM({ text: 'המנחה מכריעה', answer_value: 500 }));
    const gid = await S.game('טלפון קבוצות', [T(qn.id), T(qw.id), T(qt.id)], { teams: true });
    await S.control(gid, 'start');
    const [p1, p2, p3, p4, p5] = await joinAll(S, gid, 5, '71');   // אש: 1, 3, 5 · קרח: 2, 4 (לסירוגין)
    const s0 = await S.host(gid);
    check('joined: teams alternate fire/ice', [p1, p2, p3, p4, p5].map((p) => s0.players.find((x) => x.id === p.id).team).join() === 'fire,ice,fire,ice,fire',
      s0.players.map((x) => x.team));
    await S.control(gid, 'chapter');

    // --- סבב 1: מספר ---
    let s = await S.control(gid, 'next');
    check('first team item: teams stage', s.stage === 'teams', s.stage);
    await p1.send();
    check('teams stage: waiting, no team announcement yet', waiting(p1) && !p1.has('אתם בקבוצת'), p1.last);
    await p1.press('5');
    check('press during the teams stage → "לא נקלט נסה שוב"', p1.has('לא נקלט נסה שוב') && waiting(p1), p1.last);
    s = await S.control(gid, 'next');
    check('round live (single)', s.stage === 'team' && s.team.kind === 'number' && s.team.single === true, s.stage);
    await p1.send();
    check('round start: team + "סבב קבוצתי" + "ניחוש אחד" + how to press', p1.team && p1.has('אתם בקבוצת האש') && p1.has('סבב קבוצתי!')
      && p1.has('ניחוש אחד לכל שחקן') && p1.has('הקישו מספר וסולמית'), p1.last);
    check('number read: max = answer digits (3), window ≤ YEMOT_TEAM_SEC, one try', p1.max === 3 && p1.sec === TEAM_SEC && p1.ops[10] === '1', p1.ops);
    await p2.send();
    check('ice player: "אתם בקבוצת הקרח"', p2.team && p2.has('אתם בקבוצת הקרח'), p2.last);
    await p1.press('900');
    check('guess taken: "הניחוש נקלט" (no heat word), then waiting', p1.has('הניחוש נקלט') && !p1.has('רותח') && waiting(p1), p1.last);
    await p1.press('969');
    check('second press while waiting → "כבר ניחשת", not counted', p1.has('כבר ניחשת בסבב הזה') && waiting(p1), p1.last);
    await p1.send();
    check('after the guess: no new guess window', waiting(p1), p1.last);
    await p2.press('100');
    check('ice guess taken', p2.has('הניחוש נקלט') && waiting(p2), p2.last);
    let h = await S.host(gid);
    check('host: one guess each (2 guesses, 2 players)', h.team.guesses === 2 && h.team.guessed === 2 && h.team.last[p1.id].text === '900', h.team);

    // ניחוש שנקטע: "96" הגיע בסוף החלון (בלי סולמית) → מחכים לספרה נוספת → "9" → 969
    await p3.send();
    await p3.timeout();
    check('p3: silent guess window', p3.team && p3.prompt === 'm-1292', p3.last);
    await sleep(TEAM_SEC * 1000 + 100);
    await p3.press('96');
    check('cut guess at the end of the window → held, short read for the rest (max 1, 2s)', p3.team && p3.max === 1 && p3.sec === 2, p3.last);
    h = await S.host(gid);
    check('held guess not submitted yet', !h.team.last[p3.id], h.team.last[p3.id]);
    await p3.press('9');
    check('joined "96"+"9" = 969 → taken, no early win', p3.has('הניחוש נקלט') && !p3.has('פגעת'), p3.last);
    h = await S.host(gid);
    check('exact hit does not end the round', h.stage === 'team' && h.team.last[p3.id].text === '969', h.stage);
    await p4.send();
    await p4.press('200');
    await p5.send();
    await p5.press('950');
    check('everyone guessed → team_end', await waitStage(S, gid, 'team_end'));
    h = await S.host(gid);
    check('round decided for fire by averages', h.team.result.team === 'fire' && h.team.result.single === true && h.team.result.timeout === false, h.team.result);
    await p2.send();
    const iceAvg = Math.round(h.team.result.teams.ice.avg);
    check('ice guesser: "קבוצת האש ניצחה בסבב" + team avg points', p2.has('קבוצת האש ניצחה בסבב') && p2.has(`קיבלת ${iceAvg} נקודות`), [p2.last, iceAvg]);
    await p3.send();
    check('fire guesser: fire avg points', p3.has('קבוצת האש ניצחה בסבב') && p3.has(`קיבלת ${Math.round(h.team.result.teams.fire.avg)} נקודות`), p3.last);
    await p3.send();
    check('end news only once', !p3.has('ניצחה בסבב'), p3.last);

    // --- סבב 2: מילה ---
    s = await S.until(gid, 'team');
    h = await S.host(gid);
    check('word round live', h.team.kind === 'word' && h.team.length === 4 && h.team.ans.length === 4, h.team);
    const right = h.team.ans.map((i) => i + 1).join('');
    await p1.send();
    check('word: max = word length (4), "הקישו 4 ספרות לפי סדר האותיות", no new team announcement', p1.team && p1.max === 4
      && p1.has('הקישו 4 ספרות לפי סדר האותיות') && !p1.has('אתם בקבוצת'), p1.last);
    await p1.press('12');
    check('word: 2 digits → invalid, told how many, asked again', p1.has('הקישו 4 ספרות 1 עד 9') && p1.team, p1.last);
    const wrong = right.split('').reverse().join('') === right ? '9999' : right.split('').reverse().join('');
    await p1.press(wrong);
    check('word: a guess → taken, waiting', p1.has('הניחוש נקלט') && waiting(p1), p1.last);
    // שחזור שיחה (השרת "שכח" אותה): שיחה חדשה של אותו טלפון עם ניחוש ממתין – נקלט כניחוש בסבב
    const rec = new Phone(S, p4.phone, 'L-recovered');
    rec.params[`team_${qw.id}_90`] = right;
    await rec.send();
    check('recovered call: pending team_ value counts as a guess', rec.has('הניחוש נקלט'), rec.last);
    h = await S.host(gid);
    check('word: p4 guessed the word', h.team.last[p4.id]?.text === 'גחלת' && h.team.last[p4.id].exact === true, h.team.last);
    await S.control(gid, 'reveal');

    // --- סבב 3: המנחה מכריעה (לפי הממוצעים) ---
    s = await S.until(gid, 'team');
    await p1.send();
    await p1.press('400');
    await p2.send();
    await p2.press('480');
    s = await S.control(gid, 'reveal');
    check('host decides → team_end, ice (higher average)', s.stage === 'team_end' && s.team.result.team === 'ice' && s.team.result.timeout === true, s.team.result);
    await p2.send();
    check('decided by the host: "קבוצת הקרח ניצחה בסבב" + points', p2.has('קבוצת הקרח ניצחה בסבב') && p2.has('קיבלת'), p2.last);
    await p5.send();
    check('player who did not guess: no points, told why', p5.has('קבוצת הקרח ניצחה בסבב') && p5.has('נקודות מקבל רק מי שניחש'), p5.last);
    s = await S.control(gid, 'next');
    await p1.send();
    check('chapter end right after the last team item: team news once, then the chapter', s.stage === 'chapter_end' && p1.has('קבוצת הקרח ניצחה בסבב')
      && p1.has('בטבלת הערב'), [s.stage, p1.last]);
    const logs = S.child.log;
    check('server: no yemot errors', !logs.includes('yemot error'), logs.slice(-600));
  } finally {
    S.stop();
  }
}

// ---------- שאלת מילה בטלפון: ניחוש אישי ובום מילה (מצב רגיל) ----------
async function words() {
  const S = server(3975, false);
  await S.start();
  try {
    const qa = await S.q(WORD({ text: 'מילה אישית', time_limit_sec: 60 }));
    const qb = await S.q(WORD({ text: 'בום מילה', word: 'מים', decoys: '', code: '121' }));
    const gid = await S.game('מילים', [{ question_id: qa.id, chapter: 1, mode: 'individual' }, { question_id: qb.id, chapter: 1, mode: 'boom' }],
      { finalists: 2 });
    await S.control(gid, 'start');
    const [a, b, c] = await joinAll(S, gid, 3, '75');
    await S.control(gid, 'chapter');
    let s = await S.until(gid, 'open');
    check('word individual: open stage, question.board on the host', s.question.type === 'word' && s.question.board.length === 4, s.question);
    await a.send();
    check('word individual: wrd_ read, max 4, "הקישו 4 ספרות לפי סדר האותיות"', a.lastVar?.startsWith('wrd_') && a.max === 4
      && a.has('הקישו 4 ספרות לפי סדר האותיות'), a.last);
    await a.press('12');
    check('word individual: 2 digits → invalid, asked again', a.has('הקישו 4 ספרות 1 עד 9') && a.lastVar?.startsWith('wrd_'), a.last);
    await a.press('1230');
    check('word individual: digit 0 → invalid, asked again', a.has('הקישו 4 ספרות 1 עד 9') && a.lastVar?.startsWith('wrd_'), a.last);
    const h = await S.host(gid);
    const board = h.question.board;
    const key = [...'גחלת'].map((l) => board.tiles.indexOf(l) + 1).join('');
    await a.press(key);
    check('word individual: right digits → "קלטנו את התשובה", waiting', a.has('קלטנו את התשובה') && waiting(a), a.last);
    await a.press(key);
    check('word individual: again while waiting → "כבר ענית"', a.has('כבר ענית'), a.last);
    await b.send();
    await b.press(key.split('').reverse().join(''));
    await c.send();
    await S.control(gid, 'close');
    s = await S.control(gid, 'reveal');
    const ra = s.responses.find((r) => r.player_id === a.id);
    check('reveal: responses carry text / marks / percent', ra && ra.text === 'גחלת' && ra.percent === 100 && ra.marks.every((m) => m === 'hit'), s.responses);
    // בום מילה
    s = await S.until(gid, 'boom');
    check('word boom: boom.kind word, board, digits 3', s.boom.kind === 'word' && s.boom.board.length === 3 && s.boom_digits === 3 && s.boom.word === 'מים', s.boom);
    const fin = s.boom.finalists;
    const P = [a, b, c].filter((p) => fin.includes(p.id));
    await P[0].send();
    check('word boom: "שאלת בום!" + "הקישו 3 ספרות", max 3', P[0].has('שאלת בום!') && P[0].has('הקישו 3 ספרות לפי סדר האותיות') && P[0].max === 3, P[0].last);
    await P[0].press('12');
    check('word boom: wrong length → invalid', P[0].has('הקישו 3 ספרות 1 עד 9'), P[0].last);
    await P[0].press('212');
    check('word boom: a guess → heat word', ['רותח', 'חם', 'פושר', 'קר', 'קפוא'].some((w) => P[0].has(w)), P[0].last);
    await P[0].press('121');
    check('word boom: exact → "פגעת!"', P[0].has('פגעת!'), P[0].last);
    const end = await S.host(gid);
    check('word boom decided: winner, word shown', end.boom.winner_id === P[0].id && end.boom.word === 'מים' && end.boom.guesses.length === 2
      && end.boom.guesses[1].text === 'מים' && end.boom.guesses[0].trend === null && end.boom.guesses[1].trend === 'warmer', end.boom);
    const logs = S.child.log;
    check('server: no yemot errors', !logs.includes('yemot error'), logs.slice(-600));
  } finally {
    S.stop();
  }
}

// ---------- מצב שקט + "גורל" ----------
async function quiet() {
  const S = server(3974, true);
  await S.start();
  try {
    const qn = await S.q(NUM());
    const qn2 = await S.q(NUM({ text: 'שני', answer_value: 300 }));
    const gid = await S.game('שקט', [T(qn.id), T(qn2.id)], { teams: true, team_mode: 'draw' });
    await S.control(gid, 'start');
    const P = await joinAll(S, gid, 4, '72');
    await S.control(gid, 'chapter');
    let s = await S.until(gid, 'team');
    const teamOf = (st, ph) => st.players.find((x) => x.id === ph.id).team;
    const fire = P.find((ph) => teamOf(s, ph) === 'fire');
    const ice = P.find((ph) => teamOf(s, ph) === 'ice');
    await fire.send();
    check('quiet: team announcement only (no instructions)', fire.team && fire.has('אתם בקבוצת האש') && !fire.has('סבב קבוצתי') && !fire.has('הקישו'), fire.last);
    await fire.press('100');
    check('quiet: guess → ACK only, then waiting', fire.has(ACK) && !fire.has(NACK) && !fire.has('קפוא') && waiting(fire), fire.last);
    await fire.press('900');
    check('quiet: second press → "כבר ענית"', fire.has('כבר ענית') && waiting(fire), fire.last);
    await ice.send();
    await ice.press('abc');
    check('quiet: invalid press (no digits) → silent new window', ice.team && ice.prompt === 'm-1292', ice.last);
    await ice.press('969');
    check('quiet: guess → ACK', ice.has(ACK) && waiting(ice), ice.last);
    s = await S.control(gid, 'reveal');
    await fire.press('968');
    check('quiet: press after the end → NACK, no end news', fire.has(NACK) && !fire.has('ניצחה'), fire.last);
    s = await S.control(gid, 'next');
    check('draw mode: teams stage before every team item', s.stage === 'teams', s.stage);
    s = await S.until(gid, 'team');
    for (const ph of P) await ph.send();
    check('draw mode: everyone hears the team again after the new draw', P.every((ph) => ph.team && ph.has(`אתם בקבוצת ${teamOf(s, ph) === 'fire' ? 'האש' : 'הקרח'}`)),
      P.map((ph) => ph.last));
    await S.control(gid, 'pause');
    await P[0].press('300');
    check('paused: guess not taken ("המשחק מוקפא"), waiting', P[0].has('המשחק מוקפא') && waiting(P[0]), P[0].last);
    await P[0].press('300');
    check('paused: a second press → NACK', P[0].has(NACK) && waiting(P[0]), P[0].last);
    const h = await S.host(gid);
    check('paused: nothing recorded', !h.team.last[P[0].id], h.team.last);
    await S.control(gid, 'resume');
    await P[0].send();
    check('resumed: back to a guess window', P[0].team, P[0].last);
    const logs = S.child.log;
    check('server: no yemot errors', !logs.includes('yemot error'), logs.slice(-600));
  } finally {
    S.stop();
  }
}

(async () => {
  try {
    await loud();
    await words();
    await quiet();
  } catch (err) {
    console.error(err);
    results.push({ name: 'crash', ok: false });
  }
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed}/${results.length} yemot team checks passed`);
  process.exit(failed ? 1 : 0);
})();
