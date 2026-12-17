// בדיקת שאלת מספר / מילה אחת בשלושה אופנים – בום · ניחוש אישי · ניחוש קבוצתי (docs/SPEC-modes.md):
// אותה שאלת מספר ואותה שאלת מילה, כל אחת בשלושה משחקים (boom / individual / team); שמירה וטעינה של האופן; חלוקה לפרקים;
// אופן team רק במשחק עם קבוצות; בום מספר – תשובה שלמה בלבד; ניחוש אחד באישי ובקבוצתי (גם בקשות טלפון במקביל);
// כמה ניחושים בבום; בום מילה – ניצחון והדחה של כולם; פענוח ספרות → מילה והקשות לא תקינות; ממוצע קבוצות בגדלים שונים;
// תג הקבוצה של שחקני הגמר (בום ושדה מוקשים); משחק ישן (team_number שלא הומר, team_state ישן) – עדיין משחק ומוצג.
// השרת רץ בתוך תהליך הבדיקה (מסד זמני, פורט 3983). הפעלה: node tests/modes.js
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const PORT = 3983;
const BASE = `http://127.0.0.1:${PORT}`;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'trivia-modes-'));
Object.assign(process.env, {
  PORT: String(PORT), PASSWORD_POLICY: 'test', QUESTION_FLOW: 'off', DB_FILE: path.join(TMP, 't.db'), ADMIN_PASSWORD: 'pw',
  SESSION_SECRET: 's', YEMOT_TOKEN: 'tok', YEMOT_QUIET: '1', BOOM_CARD_MS: '0', TEAMS_SHOW_SEC: '0', ALL_ANSWERED_MS: '200',
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, c, d) => { results.push({ name, ok: Boolean(c) }); console.log(`${c ? 'PASS' : 'FAIL'}  ${name}${c ? '' : '  →  ' + JSON.stringify(d).slice(0, 900)}`); };
const near = (a, b) => Math.abs(a - b) < 1e-6;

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

let game;
let db;
let scoring;
let teams;
const host = (gid) => game.snapshot(gid, { host: true });
const screen = (gid) => game.snapshot(gid);
async function mkQ(body) {
  const r = await api('POST', '/api/questions', body);
  if (r.status !== 201) throw new Error(JSON.stringify(r.data));
  return r.data;
}
async function newGame(name, items, settings = {}) {
  const r = await api('POST', '/api/games', { name, settings, items });
  if (r.status !== 200) throw new Error(JSON.stringify(r.data));
  return r.data.id;
}
async function control(gid, action, body) {
  const r = await api('POST', `/api/games/${gid}/${action}`, body);
  if (r.status !== 200) throw new Error(`${action} failed: ${JSON.stringify(r.data)}`);
  return r.data;
}
async function until(gid, stage) {
  for (let i = 0; i < 6; i++) {
    const s = await control(gid, 'next');
    if (s.stage === stage) return s;
  }
  throw new Error(`stage ${stage} not reached`);
}
let phoneNo = 1000;
const phoneOf = () => `05300${String(phoneNo++).padStart(5, '0')}`;
function join(gid, n) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const p = game.playerByPhone(phoneOf());
    game.joinGame(gid, p.id);
    out.push(p.id);
  }
  return out;
}
const rows = (gid, kind, pid = null) => db.prepare(`SELECT * FROM answers WHERE game_id = ? AND kind = ? ${pid ? 'AND player_id = ?' : ''} ORDER BY id`)
  .all(gid, kind, ...(pid ? [pid] : []));
async function waitStage(gid, stage, ms = 4000) {
  for (let t = 0; t < ms; t += 50) { if (game.getGame(gid).q_state === stage) return true; await sleep(50); }
  return false;
}
// הספרות של מילה על לוח (אות → המקש שלה)
const keyOf = (board, word) => teams.lettersOf(word).map((l) => board.tiles.indexOf(l) + 1).join('');

// טלפון מדומה (ימות המשיח) – כמו ב-tests/yemot-teams.js
class Phone {
  constructor(phone, callId) {
    this.params = { ApiCallId: callId, ApiPhone: phone, ApiDID: '035550000', token: 'tok' };
    this.lastVar = null;
    this.last = '';
  }
  async send() {
    const res = await fetch(`${BASE}/yemot?${new URLSearchParams(this.params)}`);
    this.last = await res.text();
    const m = this.last.match(/read=[^=]*=([^,]+),/);
    this.lastVar = m ? m[1] : null;
    return this.last;
  }
  press(digits) { if (this.lastVar) this.params[this.lastVar] = String(digits); return this.send(); }
  has(text) { return this.last.includes(text); }
}
async function call(gid, phone, id) {
  const ph = new Phone(phone, id);
  await ph.send();
  await ph.press(game.getGame(gid).join_code);
  return ph;
}

// ---------- 1. שמירה וטעינה, תנאים, חלוקה לפרקים ----------
async function editor(qn, qw) {
  const qc = await mkQ({ text: 'אמריקאית', type: 'choice', options: [{ text: 'א', percent: 100 }, { text: 'ב', percent: 0 }] });
  const qc2 = await mkQ({ text: 'אמריקאית 2', type: 'choice', options: [{ text: 'א', percent: 100 }, { text: 'ב', percent: 0 }] });
  const qf = await mkQ({ text: 'שבר', type: 'number', answer_value: 9.5 });
  let r = await api('POST', '/api/games', { name: 'עורך', settings: { teams: true }, items: [
    { question_id: qc.id, mode: null }, { question_id: qn.id, mode: 'boom' }, { question_id: qw.id }, { question_id: qc2.id }] });
  check('save: modes stored', r.status === 200, r.data);
  const gid = r.data.id;
  let d = (await api('GET', `/api/games/${gid}`)).data;
  check('reload: items[].mode / type (global) / question.type (effective)', d.items.map((i) => i.mode).join() === ',boom,individual,'
    && d.items.map((i) => i.type).join() === 'choice,number,word,choice' && d.items[1].question.type === 'boom' && d.items[1].question.base === 'number'
    && d.items[2].question.type === 'word' && d.settings.teams === true, d.items.map((i) => [i.mode, i.type, i.question.type]));
  check('chapters without numbers: a boom-mode item closes its chapter (like the boom type)', d.items.map((i) => i.chapter).join() === '1,1,2,2'
    && d.chapters[0].has_boom === true && d.chapters[0].booms === 1, d.items.map((i) => i.chapter));
  r = await api('PUT', `/api/games/${gid}`, { name: 'עורך', items: [{ question_id: qn.id, chapter: 1, mode: 'team' }, { question_id: qw.id, chapter: 1, mode: 'boom' }] });
  d = (await api('GET', `/api/games/${gid}`)).data;
  check('edit: modes changed, reload shows them', r.status === 200 && d.items.map((i) => i.mode).join() === 'team,boom'
    && d.items[0].question.type === 'team_number' && d.items[1].question.type === 'boom', d.items.map((i) => i.mode));
  r = await api('POST', '/api/games', { name: 'x', items: [{ question_id: qn.id, mode: 'team' }] });
  check('team mode rejected when teams is off', r.status === 400 && /קבוצות/.test(r.data.error), r.data);
  r = await api('POST', '/api/games', { name: 'x', items: [{ question_id: qf.id, mode: 'boom' }] });
  check('number boom with a non-integer answer rejected', r.status === 400 && /מספר שלם/.test(r.data.error), r.data);
  r = await api('POST', '/api/games', { name: 'x', items: [{ question_id: qf.id, mode: 'individual' }] });
  check('… the same question as individual is fine', r.status === 200, r.data);
  r = await api('POST', '/api/games', { name: 'x', items: [{ question_id: qc.id, mode: 'boom' }] });
  check('mode on a choice question rejected', r.status === 400, r.data);
  r = await api('POST', '/api/games', { name: 'x', items: [{ question_id: qn.id, mode: 'solo' }] });
  check('unknown mode rejected', r.status === 400, r.data);
  // משחק שהתחיל: האופן של פריט ששוחק לא משתנה
  const g2 = await newGame('שוחק', [{ question_id: qn.id, chapter: 1, mode: 'individual' }, { question_id: qc.id, chapter: 1 }]);
  await control(g2, 'start');
  join(g2, 1);
  await control(g2, 'chapter');
  await control(g2, 'next');
  r = await api('PUT', `/api/games/${g2}`, { name: 'שוחק', items: [{ question_id: qn.id, chapter: 1, mode: 'boom' }, { question_id: qc.id, chapter: 1 }] });
  d = (await api('GET', `/api/games/${g2}`)).data;
  check('played item keeps its mode', r.status === 200 && d.items[0].mode === 'individual', d.items[0]);
  await control(g2, 'end');
  const list = (await api('GET', '/api/games')).data;
  check('games list: boom_count / team_count by mode', list.find((x) => x.id === gid).boom_count === 1 && list.find((x) => x.id === gid).team_count === 1,
    list.find((x) => x.id === gid));
}

// ---------- 2. שאלת המספר: בום / אישי / קבוצתי ----------
async function numberModes(qn) {
  // בום: היעד = התשובה, כמה ניחושים לשחקן, פגיעה
  const g1 = await newGame('מספר בום', [{ question_id: qn.id, chapter: 1, mode: 'boom' }]);
  await control(g1, 'start');
  const [a, b] = join(g1, 2);
  await control(g1, 'chapter');
  let s = await until(g1, 'boom');
  check('number boom: effective type boom, base number, target = answer, 4 digits', s.question.type === 'boom' && s.question.base === 'number'
    && s.question.mode === 'boom' && s.boom.kind === 'number' && s.boom.target === 1948 && s.boom_digits === 4 && game.currentChapter(game.getGame(g1)).boom_target === 1948, s.boom);
  check('number boom: target hidden from the screen', screen(g1).boom.target === null && screen(g1).question.target === null);
  let x = game.boomGuess(g1, a, '1000');
  const y = game.boomGuess(g1, a, '1900');
  check('boom: several guesses per player (seq 1, 2), trend vs own previous', x.status === 'ok' && y.status === 'ok' && y.seq === 2 && y.trend === 'warmer', [x, y]);
  x = game.boomGuess(g1, b, '1948');
  check('boom: exact → win, chapter decided', x.status === 'win' && game.getGame(g1).q_state === 'chapter_end' && rows(g1, 'guess').length === 3, x);
  await control(g1, 'end');

  // אישי: כמו היום
  const g2 = await newGame('מספר אישי', [{ question_id: qn.id, chapter: 1, mode: 'individual' }]);
  await control(g2, 'start');
  const [c] = join(g2, 1);
  await control(g2, 'chapter');
  s = await until(g2, 'open');
  check('number individual: type number, mode individual', s.question.type === 'number' && s.question.mode === 'individual');
  x = game.submit(g2, c, qn.id, 'answer', 1900);
  check('individual: one answer, second → duplicate', x.status === 'ok' && near(x.accuracy, 1 - 48 / 1948)
    && game.submit(g2, c, qn.id, 'answer', 1948).status === 'duplicate' && rows(g2, 'answer').length === 1, x);
  await control(g2, 'end');

  // קבוצתי: ניחוש אחד, ממוצע בקבוצות בגדלים שונים (3 מול 1)
  const g3 = await newGame('מספר קבוצתי', [{ question_id: qn.id, chapter: 1, mode: 'team' }], { teams: true });
  await control(g3, 'start');
  const ids = join(g3, 4);
  await api('POST', `/api/games/${g3}/teams/move`, { player_ids: ids.slice(0, 3), team: 'fire' });
  await api('POST', `/api/games/${g3}/teams/move`, { player_ids: [ids[3]], team: 'ice' });
  await control(g3, 'chapter');
  s = await until(g3, 'team');
  check('number team: type team_number, single, sizes 3:1', s.question.type === 'team_number' && s.team.single === true
    && s.team.sizes.fire === 3 && s.team.sizes.ice === 1, s.team);
  game.teamGuess(g3, ids[0], '1948');
  check('team: second guess → duplicate', game.teamGuess(g3, ids[0], '1').status === 'duplicate');
  game.teamGuess(g3, ids[3], '1500');
  s = await control(g3, 'reveal');
  const L = s.team.last;
  const res = s.team.result;
  check('team averages with unequal sizes: fire = 1 guesser ÷ 3, ice = 1 ÷ 1', near(res.teams.fire.avg, L[ids[0]].pts / 3) && near(res.teams.ice.avg, L[ids[3]].pts)
    && res.team === (L[ids[0]].pts / 3 > L[ids[3]].pts ? 'fire' : 'ice') && res.timeout === true, res);
  await control(g3, 'end');
}

// ---------- 3. שאלת המילה: אישי (פענוח, הקשות לא תקינות, תשובה אחת גם במקביל) ----------
async function wordIndividual(qw) {
  const gid = await newGame('מילה אישית', [{ question_id: qw.id, chapter: 1, mode: 'individual' }]);
  await control(gid, 'start');
  const ph = phoneOf();
  const A = await call(gid, ph, 'mA');
  const B = await call(gid, ph, 'mB');           // אותו טלפון בשתי שיחות (התחבר מחדש)
  const [p2, p3] = join(gid, 2);
  const pA = game.playerByPhone(ph).id;
  await control(gid, 'chapter');
  let s = await until(gid, 'open');
  const board = teams.boardFor(qw.word, qw.decoys, qw.code, `${gid}:${qw.id}`);
  check('word individual: type word, board = boardFor(game:question), screen without the word', s.question.type === 'word' && s.question.base === 'word'
    && s.question.board.tiles.join() === board.tiles.join() && s.question.board.length === 4 && screen(gid).question.word === null
    && screen(gid).question.board.tiles.length === 9, s.question);
  const key = keyOf(board, qw.word);
  check('decodeWord: digits → the word (final form), length checked', scoring.decodeWord(board, key)?.text === 'שלום' && scoring.decodeWord(board, '123') === null
    && scoring.decodeWord(board, Number(key))?.text === 'שלום', scoring.decodeWord(board, key));
  for (const bad of ['123', '12345', '1230', 'abcd', '', null]) {
    const r = game.submit(gid, p2, qw.id, 'answer', bad);
    if (r.status !== 'invalid') { check(`invalid word input "${bad}"`, false, r); break; }
  }
  check('invalid inputs are not stored', rows(gid, 'answer', p2).length === 0);
  const half = key.slice(0, 2) + key.slice(3) + key[2];   // שתי אותיות במקום, שתיים לא במקום
  let r = game.submit(gid, p2, qw.id, 'answer', half);
  check('word answer: acc = similarity, stored as digits', r.status === 'ok' && near(r.accuracy, (2 + 0.5 * 2) / 4) && rows(gid, 'answer', p2)[0].value === Number(half), r);
  r = game.submit(gid, p3, qw.id, 'answer', Number(key));
  check('number value accepted too (exact → acc 1 + bonus)', r.status === 'ok' && r.accuracy === 1 && r.points > 1000, r);
  // אותו שחקן משתי שיחות במקביל – נקלטת תשובה אחת בלבד
  await A.send();
  await B.send();
  check('phone: wrd_ read with max 4', A.lastVar?.startsWith('wrd_') && B.lastVar?.startsWith('wrd_') && /,4,1,/.test(A.last), A.last);
  await Promise.all([A.press(key), B.press(half)]);
  const mine = rows(gid, 'answer', pA);
  check('concurrent submits (two calls, same phone) → exactly one answer, the other "כבר ענית"', mine.length === 1
    && [A, B].filter((p) => p.has('כבר ענית')).length === 1 && [A, B].filter((p) => p.has('m-1006') && !p.has('כבר ענית')).length === 1, [A.last, B.last, mine]);
  await api('POST', `/api/games/${gid}/close`);   // ייתכן שכבר נסגרה – כל המחוברים ענו
  s = await control(gid, 'reveal');
  const v = screen(gid).responses.find((x) => x.player_id === p2);
  check('reveal: responses with text / marks / percent; word shown', v && v.text === scoring.decodeWord(board, half).text
    && v.marks.join() === 'hit,hit,near,near' && v.percent === 75 && screen(gid).question.word === 'שלום', v);
  const rep = (await api('GET', `/api/games/${gid}/report`)).data;
  const ra = rep.answers.find((x) => x.player_id === p2 && x.kind === 'answer');
  check('report: item mode + decoded text for word answers', rep.items[0].mode === 'individual' && ra.text === v.text && ra.percent === 75, [rep.items[0].mode, ra]);
  await control(gid, 'end');
}

// ---------- 4. שאלת המילה: בום (ניצחון, הדחה של כולם) ----------
async function wordBoom(qw) {
  const gid = await newGame('בום מילה', [{ question_id: qw.id, chapter: 1, mode: 'boom' }], { teams: true });
  await control(gid, 'start');
  const [a, b] = join(gid, 2);
  await control(gid, 'chapter');
  let s = await until(gid, 'boom');
  const board = teams.boardFor(qw.word, qw.decoys, qw.code, `${gid}:${qw.id}`);
  const key = keyOf(board, qw.word);
  check('word boom: kind word, board, digits 4, no numeric target', s.boom.kind === 'word' && s.boom.board.tiles.join() === board.tiles.join()
    && s.boom_digits === 4 && s.boom.target === null && game.currentChapter(game.getGame(gid)).boom_target === null && game.boomDigits(gid) === 4, s.boom);
  check('screen: no word during the boom; boom.teams tags the finalists', screen(gid).boom.word === null && screen(gid).question.word === null
    && s.boom.teams[a] === game.teamOf(gid, a) && s.boom.teams[b] === game.teamOf(gid, b) && Object.keys(s.boom.teams).length === 2, s.boom.teams);
  check('word boom: invalid inputs', game.boomGuess(gid, a, '12').status === 'invalid' && game.boomGuess(gid, a, '12340').status === 'invalid'
    && game.boomGuess(gid, a, '0000').status === 'invalid');
  const decoy = [1, 2, 3, 4, 5, 6, 7, 8, 9].find((d) => !key.includes(String(d)));
  let g = game.boomGuess(gid, a, `${decoy}${decoy}${decoy}${decoy}`);
  check('first guess: heat 0, no trend, text', g.status === 'ok' && g.heat === 0 && g.trend === null && g.text.length === 4 && g.kind === 'word', g);
  g = game.boomGuess(gid, a, key.slice(0, 2) + decoy + decoy);
  check('second guess: warmer vs own previous, marks', g.status === 'ok' && near(g.heat, 0.5) && g.trend === 'warmer' && g.marks.join() === 'hit,hit,miss,miss', g);
  g = game.boomGuess(gid, b, key);
  check('exact → win', g.status === 'win' && game.getGame(gid).q_state === 'chapter_end', g);
  s = screen(gid);
  check('after: boom.word, guesses with text / marks / trend, winner', s.boom.word === 'שלום' && s.boom.winner_id === b && s.boom.guesses.length === 3
    && s.boom.guesses[2].text === 'שלום' && s.boom.guesses[1].trend === 'warmer' && s.boom.guesses[1].marks.length === 4, s.boom);
  await control(gid, 'end');

  // כולם נפסלו (נגמר הזמן לכולם יחד): המנצח – הדמיון הגבוה ביותר
  const g2 = await newGame('בום מילה – כולם בחוץ', [{ question_id: qw.id, chapter: 1, mode: 'boom' }]);
  await control(g2, 'start');
  const [c, d] = join(g2, 2);
  await control(g2, 'chapter');
  await until(g2, 'boom');
  const b2 = teams.boardFor(qw.word, qw.decoys, qw.code, `${g2}:${qw.id}`);
  const k2 = keyOf(b2, qw.word);
  const dc = [1, 2, 3, 4, 5, 6, 7, 8, 9].find((x) => !k2.includes(String(x)));
  game.boomGuess(g2, c, k2.slice(0, 1) + dc + dc + dc);        // 0.25
  game.boomGuess(g2, d, k2.slice(0, 3) + dc);                 // 0.75
  game.boomGuess(g2, c, `${dc}${dc}${dc}${dc}`);              // 0 (הניחוש האחרון של c – אבל הטוב ביותר נספר)
  const ch = game.currentChapter(game.getGame(g2));
  db.prepare(`UPDATE chapter_players SET boom_deadline = ? WHERE chapter_id = ? AND status = 'active'`).run(Date.now() - 120000, ch.id);
  check('all finalists out at once (server timer) → chapter decided', await waitStage(g2, 'chapter_end'));
  check('all-fail: winner = highest similarity (d)', game.currentChapter(game.getGame(g2)).winner_id === d, game.currentChapter(game.getGame(g2)));
  await control(g2, 'end');

  // המנחה סוגרת: הקרוב ביותר לפי הדמיון
  const g3 = await newGame('בום מילה – המנחה', [{ question_id: qw.id, chapter: 1, mode: 'boom' }]);
  await control(g3, 'start');
  const [e, f] = join(g3, 2);
  await control(g3, 'chapter');
  await until(g3, 'boom');
  const k3 = keyOf(teams.boardFor(qw.word, qw.decoys, qw.code, `${g3}:${qw.id}`), qw.word);
  game.boomGuess(g3, e, k3.split('').reverse().join(''));
  game.boomGuess(g3, f, k3.slice(0, 3) + k3[0]);
  s = await control(g3, 'reveal');
  check('host closes the word boom → highest similarity wins', s.stage === 'chapter_end' && s.chapter.winner_id === f, s.chapter);
  await control(g3, 'end');
}

// ---------- 5. שאלת המילה: קבוצתי (ניחוש אחד גם במקביל), ושדה מוקשים עם קבוצות ----------
async function wordTeam(qw) {
  const S = (text) => ({ text, ok: 1 });
  const M = (text) => ({ text, ok: 0, why: '' });
  const qm = await mkQ({ text: 'מוקשים', type: 'mines', options: [S('א'), M('ב'), S('ג'), S('ד'), M('ה'), S('ו'), M('ז'), S('ח'), S('ט')] });
  const gid = await newGame('מילה קבוצתית', [{ question_id: qw.id, chapter: 1, mode: 'team' }, { question_id: qm.id, chapter: 1 }], { teams: true, finalists: 2 });
  await control(gid, 'start');
  const ph = phoneOf();
  const A = await call(gid, ph, 'tA');
  const B = await call(gid, ph, 'tB');
  const pA = game.playerByPhone(ph).id;
  const [p2, p3] = join(gid, 2);
  await control(gid, 'chapter');
  let s = await until(gid, 'team');
  const board = teams.boardFor(qw.word, qw.decoys, qw.code, `${gid}:${qw.id}`);
  check('word team: type team_word, same board as everywhere', s.question.type === 'team_word' && s.team.tiles.join() === board.tiles.join()
    && s.question.board.tiles.join() === board.tiles.join(), s.team.tiles);
  const key = keyOf(board, qw.word);
  check('team: invalid word inputs', game.teamGuess(gid, p2, '12').status === 'invalid' && game.teamGuess(gid, p2, '1203').status === 'invalid');
  game.teamGuess(gid, p2, key);
  game.teamGuess(gid, p3, key);
  await A.send();
  await B.send();
  await Promise.all([A.press(key), B.press(key.split('').reverse().join(''))]);
  check('concurrent team guesses (two calls, same phone) → exactly one guess', rows(gid, 'tguess', pA).length === 1
    && [A, B].filter((p) => p.has('כבר ענית')).length === 1, [A.last, B.last]);
  check('everyone guessed → team_end', await waitStage(gid, 'team_end'));
  s = screen(gid);
  check('result: texts + marks, word revealed', s.team.word === 'שלום' && s.team.last[p2].text === 'שלום' && s.team.last[pA].marks.length === 4
    && s.team.result.single === true, s.team);
  s = await until(gid, 'boom');
  check('mines in a game with teams: mines.teams = {player: team}', s.mines && s.mines.players.length >= 2

    && s.mines.players.every((pid) => s.mines.teams[pid] === game.teamOf(gid, pid)), s.mines && s.mines.teams);
  await control(gid, 'end');
}

// ---------- 6. משחק ישן: team_number שלא הומר (בלי אופן), ו-team_state בפורמט הישן ----------
async function legacy() {
  const q = await mkQ({ text: 'ישן', type: 'number', answer_value: 969, time_limit_sec: 90 });
  const gid = await newGame('ישן', [{ question_id: q.id, chapter: 1 }]);
  db.prepare(`UPDATE questions SET type = 'team_number', options = ? WHERE id = ?`).run(JSON.stringify([{ team_points: 100, hit_bonus: 50 }]), q.id);
  db.prepare('UPDATE game_questions SET mode = NULL WHERE game_id = ?').run(gid);
  db.prepare(`UPDATE games SET settings = '{}' WHERE id = ?`).run(gid);
  const d = (await api('GET', `/api/games/${gid}`)).data;
  check('legacy row: treated as number in team mode', d.items[0].mode === 'team' && d.items[0].question.type === 'team_number' && game.hasTeamItems(gid), d.items[0]);
  await control(gid, 'start');
  const [p1, p2] = join(gid, 2);
  check('legacy: joiners get teams (game with teams by its items)', game.teamOf(gid, p1) === 'fire' && game.teamOf(gid, p2) === 'ice');
  await control(gid, 'chapter');
  let s = await until(gid, 'team');
  check('legacy game plays: single round', s.team.single === true && game.teamGuess(gid, p1, '969').status === 'ok');
  game.teamGuess(gid, p2, '100');
  check('legacy: round ends when everyone guessed', await waitStage(gid, 'team_end'));
  // סבב בפורמט הישן (ניחושים חוזרים, נקודות קבוצה קבועות) שנשמר ב-team_state – עדיין מוצג
  const now = Date.now();
  let st = teams.open({ kind: 'number', qid: q.id, idx: 0, seed: 5, now: now - 5000, sec: 90, players: [p1, p2], answer: 969, points: 100, bonus: 50 });
  st = teams.guess(st, { pid: p1, team: 'fire', g: 900, now: now - 4000 }).state;
  st = teams.guess(st, { pid: p1, team: 'fire', g: 950, now: now - 3000 }).state;
  st = teams.finish(st, now);
  const ts = JSON.parse(game.getGame(gid).team_state);
  ts.cur = st;
  ts.rounds = { 0: { qid: q.id, kind: 'number', team: 'fire', pid: p1, timeout: true, heat: st.result.heat, value: '950', at: now,
    guesses: { fire: 2, ice: 0 }, players: { fire: 1, ice: 1 }, winners: 1 } };
  db.prepare('UPDATE games SET team_state = ? WHERE id = ?').run(JSON.stringify(ts), gid);
  s = screen(gid);
  check('legacy team_state renders: not single, values + result', s.team.single === false && s.team.result.team === 'fire' && s.team.last[p1].value === '950'
    && s.team.last[p1].n === 2 && s.team.points === 100 && s.teams.rounds[0].single === false && s.teams.score.fire === 1, s.team);
  const rep = (await api('GET', `/api/games/${gid}/report`)).data;
  check('legacy round in the report', rep.team_rounds[0].team === 'fire' && rep.team_rounds[0].single === false && rep.team_rounds[0].value === '950', rep.team_rounds);
  await control(gid, 'end');
}

async function run() {
  require('../server.js');
  for (let i = 0; i < 50; i++) {
    try { if ((await fetch(BASE + '/api/health')).ok) break; } catch { /* עוד לא עלה */ }
    await sleep(100);
  }
  game = require('../services/game');
  scoring = require('../services/scoring');
  teams = require('../services/teams');
  db = require('../db').db;
  await api('POST', '/api/login', { password: 'pw' });
  const qn = await mkQ({ text: 'באיזו שנה קמה המדינה?', type: 'number', answer_value: 1948, time_limit_sec: 60 });
  const qw = await mkQ({ text: 'ברכה בפגישה', type: 'word', word: 'שלום', decoys: 'אבג', time_limit_sec: 60 });
  await editor(qn, qw);
  await numberModes(qn);
  await wordIndividual(qw);
  await wordBoom(qw);
  await wordTeam(qw);
  await legacy();
}

(async () => {
  try {
    await run();
  } catch (err) {
    console.error(err);
    results.push({ name: 'crash', ok: false });
  }
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed}/${results.length} modes checks passed`);
  process.exit(failed ? 1 : 0);
})();
