// בדיקת הניקוד של שאלת מילה ושל שאלת מספר (shared/wordScore.mjs, services/scoring.js) ושל הסבב הקבוצתי "ניחוש אחד"
// (services/teams.js, single) – docs/SPEC-modes.md סעיפים 4–6. בדיקות טהורות, בלי שרת ובלי מסד.
// הפעלה: node tests/word-score.js
const { normalizeLetters, withFinal, wordSimilarity, wordTrend } = require('../shared/wordScore.mjs');
const scoring = require('../services/scoring');
const teams = require('../services/teams');

const results = [];
const check = (name, c, d) => { results.push({ name, ok: Boolean(c) }); console.log(`${c ? 'PASS' : 'FAIL'}  ${name}${c ? '' : '  →  ' + JSON.stringify(d).slice(0, 900)}`); };
const near = (a, b) => Math.abs(a - b) < 1e-9;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ---------- 1. נרמול ----------
function normalize() {
  check('normalize: niqqud + final → base', same(normalizeLetters('שָׁלוֹם'), ['ש', 'ל', 'ו', 'מ']), normalizeLetters('שָׁלוֹם'));
  check('normalize: all finals', normalizeLetters('םןץףך').join('') === 'מנצפכ');
  check('normalize: latin upper, non-letters dropped', normalizeLetters('Hello, W0rld!').join('') === 'HELLOWRLD');
  check('normalize: cantillation/maqaf dropped', normalizeLetters('בְּרֵאשִׁ֖ית־א').join('') === 'בראשיתא', normalizeLetters('בְּרֵאשִׁ֖ית־א'));
  check('normalize: null/number', same(normalizeLetters(null), []) && same(normalizeLetters(123), []));
  check('withFinal: last letter final', withFinal(['ש', 'ל', 'ו', 'מ']) === 'שלום' && withFinal('מימ') === 'מים' && withFinal(['כ', 'ב']) === 'כב');
  check('withFinal: latin unchanged', withFinal(['C', 'A', 'T']) === 'CAT');
}

// ---------- 2. דמיון ----------
function similarity() {
  const ex = wordSimilarity('שלום', 'שָׁלוֹם');
  check('exact (niqqud in answer): 100, score 1', ex.exact && ex.percent === 100 && ex.score === 1 && ex.hits === 4 && same(ex.marks, ['hit', 'hit', 'hit', 'hit']), ex);
  const fin = wordSimilarity(['מ', 'י', 'מ'], 'מים');
  check('final letter vs base letter = exact', fin.exact && fin.percent === 100, fin);

  const part = wordSimilarity('שלוש', 'שלום');
  check('partial: שלוש vs שלום = 3/4 → 75', near(part.score, 0.75) && part.percent === 75 && !part.exact && same(part.marks, ['hit', 'hit', 'hit', 'miss']), part);

  const rev = wordSimilarity('מולש', 'שלום');
  check('reordered: מולש vs שלום = 4 near → 50', near(rev.score, 0.5) && rev.percent === 50 && rev.hits === 0 && rev.nears === 4 && same(rev.marks, ['near', 'near', 'near', 'near']), rev);

  const r1 = wordSimilarity('BBBB', 'ABBA');
  check('repeated: BBBB vs ABBA = 2 hits, no near (no double count)', r1.hits === 2 && r1.nears === 0 && near(r1.score, 0.5) && same(r1.marks, ['miss', 'hit', 'hit', 'miss']), r1);
  const r2 = wordSimilarity('AAAB', 'ABCA');
  check('repeated: AAAB vs ABCA = hit,near,miss,near (reading order)', r2.hits === 1 && r2.nears === 2 && near(r2.score, 0.5) && same(r2.marks, ['hit', 'near', 'miss', 'near']), r2);
  const r3 = wordSimilarity('AAAA', 'ABCD');
  check('repeated: AAAA vs ABCD = 1/4', r3.hits === 1 && r3.nears === 0 && near(r3.score, 0.25) && r3.percent === 25, r3);
  const r4 = wordSimilarity('BAAB', 'ABBA');
  check('repeated: BAAB vs ABBA = 4 near → 0.5', r4.hits === 0 && r4.nears === 4 && near(r4.score, 0.5), r4);
  const r5 = wordSimilarity('אבא', 'אאב');
  check('repeated hebrew: אבא vs אאב = hit + 2 near → 2/3', r5.hits === 1 && r5.nears === 2 && near(r5.score, 2 / 3) && r5.percent === 67, r5);

  const miss = wordSimilarity('שלו', 'שלום');
  check('shorter guess: שלו vs שלום = 3/4', near(miss.score, 0.75) && miss.n === 4 && miss.m === 3 && !miss.exact && miss.marks.length === 3, miss);
  const extra = wordSimilarity('שלומי', 'שלום');
  check('longer guess: שלומי vs שלום = 4/5 → 80, not exact', near(extra.score, 0.8) && extra.percent === 80 && !extra.exact && same(extra.marks, ['hit', 'hit', 'hit', 'hit', 'miss']), extra);
  const shift = wordSimilarity('אשלום', 'שלום');
  check('shifted: אשלום vs שלום = 4 near / 5 = 0.4', near(shift.score, 0.4) && shift.hits === 0 && shift.nears === 4, shift);
  const none = wordSimilarity('אבג', 'דהו');
  check('no common letters = 0', none.score === 0 && none.percent === 0, none);

  const long = wordSimilarity('A'.repeat(201), 'A'.repeat(200));
  check('only exact = 100 (200/201 → 99)', long.percent === 99 && !long.exact, long.percent);
  check('empty answer → 0', wordSimilarity('אב', '').score === 0 && wordSimilarity('אב', '').percent === 0);
  check('empty guess → 0', wordSimilarity('', 'אב').score === 0 && wordSimilarity('', 'אב').m === 0);

  check('trend', wordTrend(null, 0.5) === null && wordTrend(0.25, 0.5) === 'warmer' && wordTrend(0.5, 0.25) === 'colder'
    && wordTrend(0.5, 0.5 + 1e-12) === 'same');

  // אותו חום כמו teams.wordHeat (אינדקסי אריחים) לכל ניחוש באותו אורך
  let bad = null;
  let seed = 7;
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  for (let k = 0; k < 2000 && !bad; k++) {
    const len = 2 + Math.floor(rnd() * 5);
    const ans = Array.from({ length: len }, () => Math.floor(rnd() * 4));
    const g = Array.from({ length: len }, () => Math.floor(rnd() * 4));
    const L = 'אבגד';
    const s = wordSimilarity(g.map((i) => L[i]), ans.map((i) => L[i])).score;
    if (!near(s, teams.wordHeat(g, ans))) bad = { g, ans, s, h: teams.wordHeat(g, ans) };
  }
  check('wordSimilarity = teams.wordHeat (2000 random same-length)', !bad, bad);
}

// ---------- 3. לוח האותיות והקשה ----------
function board() {
  const a = teams.boardFor('שלום', 'גדה', '', '12:34');
  const b = teams.boardFor('שלום', 'גדה', '', '12:34');
  check('boardFor: same seedKey → same board', same(a, b), [a, b]);
  const differs = ['1:1', '1:2', '2:1', '9:99', 'x'].some((k) => !same(teams.boardFor('שלום', 'גדה', '', k).tiles, a.tiles));
  check('boardFor: other seedKeys → other boards', differs);
  check('boardFor: fields', a.word === 'שלום' && same(a.letters, ['ש', 'ל', 'ו', 'מ']) && a.latin === false && a.tiles.length === 9 && a.ans.length === 4, a);
  check('boardFor: decoys from list first', ['ג', 'ד', 'ה'].every((l) => a.tiles.includes(l)), a.tiles);

  let bad = null;
  const words = ['שלום', 'מים', 'אבא', 'קקק', 'ירושלים', 'CAT', 'hello', 'ארץ', 'סוכן', 'כף'];
  for (const w of words) for (let k = 0; k < 40 && !bad; k++) {
    const B = teams.boardFor(w, '', '', `g${k}:${w}`);
    const ok = B.tiles.length === 9 && new Set(B.tiles).size === 9 && B.tiles.every(Boolean)
      && B.letters.every((l, i) => B.tiles[B.ans[i]] === l);
    if (!ok) bad = { w, B };
  }
  check('boardFor: answer always constructible, 9 distinct tiles', !bad, bad);
  check('boardFor: latin word', teams.boardFor('Cat', '', '', 'k').latin === true && teams.boardFor('Cat', '', '', 'k').word === 'CAT');

  const c = teams.boardFor('שלום', '', '2581', 'k1');
  check('boardFor: code respected', c.tiles[1] === 'ש' && c.tiles[4] === 'ל' && c.tiles[7] === 'ו' && c.tiles[0] === 'מ' && same(c.ans, [1, 4, 7, 0]), c);
  const c2 = teams.boardFor('אבא', '', '1 2 1', 'k2');
  check('boardFor: code with repeated letter', c2.tiles[0] === 'א' && c2.tiles[1] === 'ב' && same(c2.ans, [0, 1, 0]), c2);
  check('boardFor: same code, other seed → same answer keys', same(teams.boardFor('שלום', '', '2581', 'zz').ans, [1, 4, 7, 0]));

  // decodeWord / wordScore
  const bd = { tiles: c.tiles, letters: c.letters };
  const d = scoring.decodeWord(bd, '2581');
  check('decodeWord: valid string', d && d.digits === '2581' && same(d.letters, ['ש', 'ל', 'ו', 'מ']) && d.text === 'שלום', d);
  check('decodeWord: number input', scoring.decodeWord(bd, 2581)?.text === 'שלום');
  const invalid = ['0581', '258', '25811', '25a1', '', ' ', '2 81', '-581', null, undefined, 2581.5, -2581, NaN, {}];
  const accepted = invalid.filter((x) => scoring.decodeWord(bd, x) !== null);
  check('decodeWord: invalid inputs → null', !accepted.length, accepted);
  const holes = { tiles: ['א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ז', 'ח', ''], letters: ['א', 'ב'] };
  check('decodeWord: empty tile → null', scoring.decodeWord(holes, '19') === null && scoring.decodeWord(holes, '12') !== null);
  check('decodeWord: bad board → null', scoring.decodeWord(null, '12') === null && scoring.decodeWord({ tiles: [], letters: [] }, '') === null);

  const ws = scoring.wordScore(bd, '2581');
  check('wordScore: exact → 100', ws && ws.exact && ws.percent === 100 && ws.score === 1 && ws.text === 'שלום', ws);
  const wr = scoring.wordScore(bd, '2185');   // ש מ ו ל
  check('wordScore: שמול → 2 hit (ש,ו) + 2 near = 0.75', wr && near(wr.score, 0.75) && same(wr.marks, ['hit', 'near', 'hit', 'near']) && wr.text === 'שמול', wr);
  check('wordScore: invalid → null', scoring.wordScore(bd, '0000') === null);
  check('accuracy word: exact 1, reversed 0.5, invalid 0, no board 0',
    scoring.accuracy({ type: 'word', board: bd }, 2581) === 1
    && near(scoring.accuracy({ type: 'word', board: bd }, '1852'), 0.5)
    && scoring.accuracy({ type: 'word', board: bd }, 99) === 0
    && scoring.accuracy({ type: 'word' }, 2581) === 0);
}

// ---------- 4. מספר – מקרי קצה ----------
function numbers() {
  const acc = (q, v) => scoring.accuracy({ type: 'number', ...q }, v);
  check('number: target 0 (percent) → linear T=100', acc({ answer_value: 0 }, 0) === 1 && near(acc({ answer_value: 0 }, 50), 0.5) && near(acc({ answer_value: 0 }, -50), 0.5) && acc({ answer_value: 0 }, 200) === 0);
  check('number: negative target (percent)', acc({ answer_value: -100 }, -100) === 1 && near(acc({ answer_value: -100 }, -50), 0.5) && acc({ answer_value: -100 }, 100) === 0);
  check('number: positive unchanged (percent)', near(acc({ answer_value: 200 }, 150), 0.75) && near(acc({ answer_value: 200, tolerance: 50 }, 150), 0.5));
  check('number: log both negative = |g|/|t|', near(acc({ answer_value: -100, scale: 'log' }, -50), 1 - Math.log(2) / Math.log(10))
    && near(acc({ answer_value: -100, scale: 'log' }, -200), 1 - Math.log(2) / Math.log(10)) && acc({ answer_value: -100, scale: 'log' }, -100) === 1);
  check('number: log mixed signs / zero → 0', acc({ answer_value: -100, scale: 'log' }, 50) === 0 && acc({ answer_value: 100, scale: 'log' }, 0) === 0
    && acc({ answer_value: 0, scale: 'log' }, 5) === 0 && acc({ answer_value: 0, scale: 'log' }, 0) === 1);
  check('number: log positive unchanged', near(acc({ answer_value: 100, scale: 'log' }, 1000), 0) && near(acc({ answer_value: 100, scale: 'log', tolerance: 100 }, 1000), 0.5));
  check('number: linear', near(acc({ answer_value: -10, scale: 'linear', tolerance: 20 }, 0), 0.5));
  check('boomHeat: positive unchanged', near(scoring.boomHeat(400, 2700), 400 / 2700) && scoring.boomHeat(2700, 2700) === 1 && scoring.boomHeat(6000, 2700) === 0);
  check('boomHeat: target 0 → span 9', scoring.boomHeat(0, 0) === 1 && near(scoring.boomHeat(3, 0), 2 / 3) && scoring.boomHeat(9, 0) === 0);
  check('boomHeat: negative target', scoring.boomHeat(-100, -100) === 1 && near(scoring.boomHeat(-90, -100), 0.9) && scoring.boomHeat(100, -100) === 0, scoring.boomHeat(100, -100));
  check('boomHeat: non-numbers → 0', scoring.boomHeat('x', 5) === 0 && scoring.boomHeat(5, null) === 1 - 5 / 9);
}

// ---------- 5. קבוצתי – ניחוש אחד ----------
function single() {
  const T0 = 1000;
  let st = teams.open({ kind: 'number', qid: 1, idx: 0, seed: 5, now: T0, sec: 30, answer: 100, single: true,
    roster: { 1: 'fire', 2: 'fire', 3: 'fire', 4: 'ice', 9: 'bogus' }, exact_bonus: 200 });
  check('single open: players = roster keys, bad team dropped', st.single && same(st.players, [1, 2, 3, 4]) && !st.roster[9], st);
  const g1 = teams.guess(st, { pid: 1, team: 'fire', g: 100, now: T0 + 1000 });
  check('single: exact = 1200 pts, no early end', g1.exact && g1.acc === 1 && near(g1.pts, 1200) && !g1.state.result && g1.state.last[1].n === 1, g1);
  st = g1.state;
  const dup = teams.guess(st, { pid: 1, team: 'fire', g: 50, now: T0 + 2000 });
  check('single: second guess → dup, state unchanged', dup.dup === true && dup.state === st && st.last[1].v === 100, dup);
  st = teams.guess(st, { pid: 4, team: 'ice', g: 50, now: T0 + 1000 }).state;   // acc 0.5 → 425 + 150 = 575
  check('single: ice acc 0.5 → 575', near(st.last[4].pts, 575) && near(st.last[4].heat, 0.5), st.last[4]);
  check('single: allIn false (2, 3 missing)', !teams.allIn(st));
  const early = teams.finish(st, T0 + 5000);
  const r = early.result;
  // אש: 1200 / 3 = 400 (שניים לא ניחשו), קרח: 575 / 1 → הקרח מנצחת למרות שהאש צברה יותר
  check('single finish: averages over roster size (unequal teams)', r.single && near(r.teams.fire.avg, 400) && r.teams.fire.size === 3 && r.teams.fire.guessed === 1
    && near(r.teams.ice.avg, 575) && r.teams.ice.size === 1 && r.team === 'ice' && r.timeout === true && r.pid === null && r.heat === 1 && r.value === '', r);
  st = teams.guess(st, { pid: 2, team: 'fire', g: 100, now: T0 + 1000 }).state;
  st = teams.guess(st, { pid: 3, team: 'fire', g: 0, now: T0 + 1000 }).state;   // acc 0 → 0
  check('single: allIn true', teams.allIn(st) && st.last[3].pts === 0);
  const full = teams.finish(st, T0 + 6000).result;
  check('single finish: fire 2400/3 = 800 > ice 575, timeout false', near(full.teams.fire.avg, 800) && full.teams.fire.guessed === 3 && full.team === 'fire' && full.timeout === false, full);

  // תיקו
  let tie = teams.open({ kind: 'number', qid: 2, idx: 1, seed: 1, now: 0, sec: 20, answer: 40, single: true, roster: { 5: 'fire', 6: 'ice' } });
  tie = teams.guess(tie, { pid: 5, team: 'fire', g: 30, now: 3000 }).state;
  tie = teams.guess(tie, { pid: 6, team: 'ice', g: 50, now: 3000 }).state;
  const tr = teams.finish(tie, 4000).result;
  check('single finish: tie → no winner', tr.team === null && near(tr.teams.fire.avg, tr.teams.ice.avg) && tr.teams.fire.avg > 0, tr);
  const empty = teams.finish(teams.open({ kind: 'number', qid: 3, idx: 1, seed: 1, now: 0, sec: 20, answer: 4, single: true, roster: {} }), 100).result;
  check('single finish: nobody → tie, avg 0', empty.team === null && empty.teams.fire.avg === 0 && empty.teams.ice.size === 0, empty);

  // מצטרף באמצע: נוסף לקבוצה שלו
  const late = teams.guess(tie, { pid: 7, team: 'ice', g: 40, now: 5000 }).state;
  check('single: late joiner added to roster', late.roster[7] === 'ice' && late.players.includes(7) && late.last[7].team === 'ice');

  // מילה: לוח דטרמיניסטי, בלי העלמת אותיות, דמיון
  let w = teams.open({ kind: 'word', qid: 9, idx: 2, seed: 3, now: 0, sec: 30, word: 'שלום', decoys: '', code: '1234', burn_sec: 5,
    single: true, seedKey: '77:9', roster: { 1: 'fire', 2: 'ice' } });
  check('single word: board = boardFor(seedKey), burns off', same(w.tiles, teams.boardFor('שלום', '', '1234', '77:9').tiles) && w.burn_sec === 0 && w.next_burn_at === null, w);
  const pw = teams.parseGuess(w, '4321');
  const gw = teams.guess(w, { pid: 1, team: 'fire', g: pw.g, now: 2000 });
  check('single word: מולש → 0.5, marks near×4', near(gw.acc, 0.5) && gw.text === 'מולש' && same(gw.marks, ['near', 'near', 'near', 'near'])
    && same(gw.state.last[1].marks, gw.marks) && gw.state.last[1].v === 4321, gw);
  w = gw.state;
  const gx = teams.guess(w, { pid: 2, team: 'ice', g: teams.parseGuess(w, '1234').g, now: 2000 });
  check('single word: exact → 100%, no early end', gx.exact && gx.acc === 1 && !gx.state.result && near(gx.pts, 1200), gx);
  w = gx.state;
  const tk = teams.tick(w, 15000, 0);
  check('single word: tick → no burns', !tk.burned.length && !tk.ended && same(tk.state.removed, {}));
  const sh = teams.shift(w, 1000);
  check('single: shift moves times', sh.end_at === w.end_at + 1000 && sh.last[1].at === 3000 && sh.best.fire.at === 3000);
  const te = teams.tick(w, 31000, 0);
  check('single word: tick at end → result, ice wins', te.ended && te.state.result.single && te.state.result.team === 'ice', te.state.result);

  // legacy (בלי single) – בלי שדות חדשים
  const leg = teams.open({ kind: 'word', qid: 1, idx: 0, seed: 11, now: 0, sec: 30, players: [1, 2], word: 'שלום', burn_sec: 5 });
  check('legacy open: no single fields, burns on', !('single' in leg) && !('roster' in leg) && leg.next_burn_at === 5000);
  const lg = teams.guess(leg, { pid: 1, team: 'fire', g: leg.ans, now: 1000 });
  check('legacy: exact ends round', lg.state.result && lg.state.result.team === 'fire' && !lg.state.result.single);
}

normalize();
similarity();
board();
numbers();
single();
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} word-score checks passed`);
process.exit(failed ? 1 : 0);
