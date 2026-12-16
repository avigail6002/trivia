// בדיקת השאלות הקבוצתיות "אש נגד קרח" (team_number / team_word): החוקים (services/teams.js), המאגר (יצירה, בדיקות תקינות,
// עריכה מרוכזת, ייבוא), החלוקה לקבוצות (אוטומטית / המנחה / גורל, מצטרפים באמצע, רשומים מראש), סבב מספר וסבב מילה
// (חום, המילים ההפוכות של הקרח, פגיעה, נגמר הזמן, העלמת אותיות, הקפאה), הניקוד (ערב ולא פרק), חזרה אחורה / מעבר,
// הדחות בפרק עם שאלה קבוצתית, פרק של שאלות קבוצתיות בלבד, פעולות המנחה, הדוח, והסתרת התשובות ממסך ההקרנה.
// השרת רץ בתוך תהליך הבדיקה (מסד זמני, פורט 3968), כדי שאפשר יהיה "לנחש" ישירות דרך services/game.js – כמו הטלפון.
// הפעלה: node tests/teams.js
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const PORT = 3968;
const BASE = `http://127.0.0.1:${PORT}`;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'trivia-teams-'));
Object.assign(process.env, {
  PORT: String(PORT), PASSWORD_POLICY: 'test', QUESTION_FLOW: 'off', DB_FILE: path.join(TMP, 't.db'), ADMIN_PASSWORD: 'pw',
  SESSION_SECRET: 's', YEMOT_TOKEN: 'tok', YEMOT_QUIET: '1', BOOM_CARD_MS: '0', TEAMS_SHOW_SEC: '0',
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, c, d) => { results.push({ name, ok: Boolean(c) }); console.log(`${c ? 'PASS' : 'FAIL'}  ${name}${c ? '' : '  →  ' + JSON.stringify(d).slice(0, 900)}`); };

const teams = require('../services/teams');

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

// ---------- 1. החוקים (services/teams.js) ----------
function pure() {
  check('band: fire 0.95 רותח / ice 0.95 קפוא', teams.bandWord('fire', 0.95) === 'רותח' && teams.bandWord('ice', 0.95) === 'קפוא');
  check('band: fire 0.05 קפוא / ice 0.05 רותח', teams.bandWord('fire', 0.05) === 'קפוא' && teams.bandWord('ice', 0.05) === 'רותח');
  check('band: steps 0.7 חם/קר · 0.4 פושר/פושר · 0.15 קר/חם', teams.bandWord('fire', 0.7) === 'חם' && teams.bandWord('ice', 0.7) === 'קר'
    && teams.bandWord('fire', 0.4) === 'פושר' && teams.bandWord('ice', 0.4) === 'פושר'
    && teams.bandWord('fire', 0.15) === 'קר' && teams.bandWord('ice', 0.15) === 'חם');
  check('trend words: closer = התחממת (fire) / התקררת (ice)', teams.trendWord('fire', 'warmer') === 'התחממת' && teams.trendWord('ice', 'warmer') === 'התקררת'
    && teams.trendWord('fire', 'colder') === 'התקררת' && teams.trendWord('ice', 'colder') === 'התחממת' && teams.trendWord('ice', 'same') === 'אותו דבר'
    && teams.trendWord('fire', null) === '');
  check('wordHeat: exact 1, half for misplaced, 0 for none', teams.wordHeat([0, 1, 2, 3], [0, 1, 2, 3]) === 1
    && teams.wordHeat([1, 0, 2, 3], [0, 1, 2, 3]) === 0.75 && teams.wordHeat([5, 6, 7, 8], [0, 1, 2, 3]) === 0
    && teams.wordHeat([0, 0, 0, 0], [0, 1, 0, 3]) === 0.5);
  let seed = 7;
  const rng = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const b = teams.buildTiles('מדחום', 'שלת', rng);
  const text = b.ans.map((i) => b.tiles[i]).join('');
  check('buildTiles: 9 unique tiles, final ם on tile as מ, ans spells the word', b.tiles.length === 9 && new Set(b.tiles).size === 9
    && text === 'מדחומ' && !b.tiles.includes('ם') && b.ans[0] === b.ans[4], b);
  check('buildTiles: decoys kept + auto-filled, none from the word', ['ש', 'ל', 'ת'].every((l) => b.tiles.includes(l))
    && b.decoyIdx.length === 5 && b.decoyIdx.every((i) => !'מדחו'.includes(b.tiles[i])), b);
  // קוד התשובה: אותיות המילה על המקשים שלו (אות שחוזרת – אותו מקש), ורק השאר מעורבב
  for (let k = 0; k < 20; k++) {
    const c = teams.buildTiles('מדחום', 'שלת', Math.random, '5 2 8 1 5');
    if (c.ans.join() !== '4,1,7,0,4' || c.tiles[4] !== 'מ' || c.tiles[1] !== 'ד' || c.tiles[7] !== 'ח' || c.tiles[0] !== 'ו' || new Set(c.tiles).size !== 9) {
      check('buildTiles with code: word letters on the code keys', false, c);
      break;
    }
    if (k === 19) check('buildTiles with code: word letters on the code keys (20 times), other tiles still 9 unique', true);
  }
  check('buildTiles: invalid code is ignored (random board)', teams.buildTiles('גחלת', '', Math.random, '1111').tiles.length === 9);
  check('codeProblem: length, digits, repeated letter, digit reuse', teams.codeProblem('גחלת', '3175') === ''
    && /4 ספרות/.test(teams.codeProblem('גחלת', '317')) && /1 עד 9/.test(teams.codeProblem('גחלת', '3170'))
    && /חוזרת/.test(teams.codeProblem('מים', '123')) && teams.codeProblem('מים', '121') === '' && /כבר של האות/.test(teams.codeProblem('גחלת', '3135')));
  // אנגלית: אותיות גדולות, השלמה באותיות אנגליות
  const e = teams.buildTiles('Fire', 'xq', rng);
  check('buildTiles: English word – upper case, decoys kept, filled with English letters', e.tiles.length === 9 && new Set(e.tiles).size === 9
    && e.ans.map((i) => e.tiles[i]).join('') === 'FIRE' && e.tiles.includes('X') && e.tiles.includes('Q') && e.tiles.every((l) => /^[A-Z]$/.test(l)), e);
  // הפתיחה של סבב: עם קוד – הלוח לפי הקוד
  const st = teams.open({ kind: 'word', qid: 1, idx: 0, seed: 12345, now: 0, sec: 90, word: 'גחלת', code: '9123' });
  check('open: the code sets the board', st.ans.join() === '8,0,1,2' && st.tiles[8] === 'ג' && st.tiles[0] === 'ח' && st.tiles[1] === 'ל' && st.tiles[2] === 'ת', st.tiles);
}

// ---------- 2. המאגר ----------
const NUM = (extra = {}) => ({ text: 'כמה שנים חי מתושלח?', type: 'team_number', answer_value: 969, unit: 'שנים', ...extra });
const WORD = (extra = {}) => ({ text: 'נשארת לוחשת אחרי שהאש כבתה', type: 'team_word', word: 'גחלת', decoys: 'שרמ', ...extra });
async function bank() {
  let r = await api('POST', '/api/questions', NUM());
  const qn = r.data;
  check('number: created with defaults (90s, 100 + 50, no range, no media/options)', r.status === 201 && qn.type === 'team_number'
    && qn.answer_value === 969 && qn.unit === 'שנים' && qn.time_limit_sec === 90 && qn.team_points === 100 && qn.hit_bonus === 50
    && qn.range_min === null && qn.range_max === null && qn.options.length === 0 && qn.media.length === 0 && qn.word === null, qn);
  r = await api('POST', '/api/questions', NUM({ text: 'עם טווח', range_min: 1, range_max: 1000, time_limit_sec: 120, team_points: 300, hit_bonus: 0 }));
  check('number: range + custom points stored', r.status === 201 && r.data.range_min === 1 && r.data.range_max === 1000 && r.data.team_points === 300
    && r.data.hit_bonus === 0 && r.data.time_limit_sec === 120, r.data);
  r = await api('POST', '/api/questions', WORD());
  const qw = r.data;
  check('word: created (burn 13, decoys normalized, answer_value null)', r.status === 201 && qw.word === 'גחלת' && qw.decoys === 'שרמ'
    && qw.burn_sec === 13 && qw.answer_value === null && qw.options.length === 0 && qw.range_min === null, qw);
  r = await api('POST', '/api/questions', WORD({ text: 'מילה עם סופית', word: 'מדחום', decoys: '', burn_sec: 0 }));
  check('word: final letters allowed, burn 0 = off', r.status === 201 && r.data.word === 'מדחום' && r.data.burn_sec === 0, r.data);
  r = await api('POST', '/api/questions', { text: 'רגילה', type: 'choice', options: [{ text: 'א', percent: 100 }, { text: 'ב', percent: 0 }] });
  check('other types: team fields are null', r.status === 201 && r.data.word === null && r.data.team_points === null && r.data.range_min === null, r.data);

  const bad = async (name, body, word) => {
    const x = await api('POST', '/api/questions', body);
    check(`invalid: ${name}`, x.status === 400 && String(x.data.error).includes(word), x);
  };
  await bad('number without secret', NUM({ answer_value: '' }), 'המספר הסודי');
  await bad('number not integer', NUM({ answer_value: 9.5 }), 'מספר שלם');
  await bad('number negative', NUM({ answer_value: -3 }), 'מספר שלם');
  await bad('number too big', NUM({ answer_value: 1000000000 }), 'מספר שלם');
  await bad('only one range end', NUM({ range_min: 1 }), 'שני הערכים');
  await bad('secret outside range', NUM({ range_min: 1, range_max: 500 }), 'בתוך הטווח');
  await bad('range reversed', NUM({ range_min: 1000, range_max: 1 }), 'קטן');
  await bad('round 20s', NUM({ time_limit_sec: 20 }), 'אורך הסבב');
  await bad('round 301s', NUM({ time_limit_sec: 301 }), 'אורך הסבב');
  await bad('points 10001', NUM({ team_points: 10001 }), 'לקבוצה המנצחת');
  await bad('bonus -1', NUM({ hit_bonus: -1 }), 'בונוס');
  await bad('word missing', WORD({ word: '' }), 'המילה');
  await bad('word mixed Hebrew + English', WORD({ word: 'אבc' }), 'כולה בעברית');
  await bad('word with a digit', WORD({ word: 'אב3' }), 'אותיות בלבד');
  await bad('word 1 letter', WORD({ word: 'א' }), '2 עד 6');
  await bad('word 7 letters', WORD({ word: 'אבגדהוז' }), '2 עד 6');
  await bad('decoy from the word', WORD({ decoys: 'שג' }), 'אות שבמילה');
  await bad('decoys not letters', WORD({ decoys: '5' }), 'אותיות בלבד');
  await bad('code too short', WORD({ code: '317' }), '4 ספרות');
  await bad('code with 0', WORD({ code: '3170' }), '1 עד 9');
  await bad('code: one digit for two letters', WORD({ code: '3135' }), 'כבר של האות');
  await bad('code: repeated letter, two digits', WORD({ word: 'מים', decoys: '', code: '123' }), 'חוזרת');
  r = await api('POST', '/api/questions', WORD({ text: 'באנגלית', word: 'Fire', decoys: 'x q', code: '' }));
  check('word: English allowed – stored upper case, decoys upper case, no code', r.status === 201 && r.data.word === 'FIRE' && r.data.decoys === 'XQ' && r.data.code === '', r.data);
  await api('DELETE', `/api/questions/${r.data.id}`);
  r = await api('POST', '/api/questions', WORD({ text: 'What is hot? (English clue)', word: 'מים', decoys: '', code: '1-2-1' }));
  check('word: code stored (dashes removed), English clue kept as is', r.status === 201 && r.data.code === '121' && r.data.text === 'What is hot? (English clue)', r.data);
  await api('DELETE', `/api/questions/${r.data.id}`);
  await bad('too many decoys', WORD({ decoys: 'שרמקנבדה' }), 'יותר מדי');
  await bad('burn 3s', WORD({ burn_sec: 3 }), 'העלמת');

  // עריכה מרוכזת: זמן מענה לא חל על שאלות קבוצתיות
  const ch = (await api('POST', '/api/questions', { text: 'אמריקאית', type: 'choice', options: [{ text: 'א', percent: 100 }, { text: 'ב', percent: 0 }] })).data;
  r = await api('POST', '/api/questions/bulk', { ids: [qn.id, qw.id, ch.id], set: { time_limit_sec: 30, difficulty: 3 } });
  const items = (await api('GET', '/api/questions')).data.items;
  const after = (id) => items.find((q) => q.id === id);
  check('bulk: time skipped for team types, difficulty applied', r.status === 200 && r.data.changed === 3 && r.data.skipped_boom === 2
    && r.data.skipped_team === 2 && after(qn.id).time_limit_sec === 90 && after(qw.id).time_limit_sec === 90 && after(qn.id).difficulty === 3
    && after(qw.id).word === 'גחלת' && after(ch.id).time_limit_sec === 30, r.data);
  r = await api('GET', '/api/questions?type=team_word');
  check('list: filter type=team_word', r.status === 200 && r.data.items.length === 2 && r.data.items.every((q) => q.type === 'team_word'), r.data.items?.length);

  // ייבוא מקובץ: עמודות בסוף התבנית (המספר הסודי והיחידה – בעמודות "ערך אמת" ו"יחידה")
  {
    const tpl = (await (await fetch(BASE + '/api/questions/template.csv', { headers: { cookie } })).text()).replace(/^﻿/, '');
    const head = tpl.split('\r\n')[0].split(',').map((h) => h.replace(/^"|"$/g, ''));
    const at = (name) => head.indexOf(name);
    const row = (base, extra = {}) => {
      const cells = Array(head.length).fill('');
      base.forEach((v, i) => { cells[i] = v; });
      for (const [name, v] of Object.entries(extra)) { if (at(name) < 0) throw new Error('no column ' + name); cells[at(name)] = v; }
      return cells.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',');
    };
    const csv = '﻿' + [tpl.split('\r\n')[0],
      row(['כמה שנים חי מתושלח? (ייבוא)', 'מספר קבוצתי', 'תנ"ך', '120', '969', 'שנים'], { 'טווח מ- (מספר קבוצתי)': '900', 'טווח עד (מספר קבוצתי)': '1,000', 'נקודות לקבוצה (קבוצתית)': '150', 'בונוס פגיעה (קבוצתית)': '0' }),
      row(['רמז מהקובץ', 'מילה קבוצתית', '', ''], { 'מילה (מילה קבוצתית)': 'גחלת', 'קוד התשובה (מילה קבוצתית)': '3175', 'אותיות מסיחות (מילה קבוצתית)': 'ש, ר, מ', 'העלמת אות כל (מילה קבוצתית)': '0' }),
      row(['מספר בלי ערך', 'מספר קבוצתי']),
      row(['מספר מחוץ לטווח', 'team_number', '', '', '5'], { 'טווח מ- (מספר קבוצתי)': '10', 'טווח עד (מספר קבוצתי)': '20' }),
      row(['מילה עם מסיח מהמילה', 'מילה קבוצתית'], { 'מילה (מילה קבוצתית)': 'גחלת', 'אותיות מסיחות (מילה קבוצתית)': 'ג' }),
      row(['מילה ארוכה מדי', 'מילה קבוצתית'], { 'מילה (מילה קבוצתית)': 'אבגדהוז' }),
    ].join('\r\n') + '\r\n';
    const fd = new FormData();
    fd.append('file', new Blob([csv], { type: 'text/csv' }), 'q.csv');
    const res = await fetch(BASE + '/api/questions/import', { method: 'POST', headers: { cookie }, body: fd });
    const data = await res.json();
    const err = (line) => data.errors.find((e) => e.line === line)?.message || '';
    check('import: 2 team rows in, 4 rejected with the form\'s reasons', res.status === 200 && data.inserted === 2 && data.errors.length === 4
      && /חסר המספר הסודי/.test(err(4)) && /בתוך הטווח/.test(err(5)) && /אות מסיחה/.test(err(6)) && /אותיות/.test(err(7)), data);
    const all = (await api('GET', '/api/questions')).data.items;
    const n = all.find((q) => q.text === 'כמה שנים חי מתושלח? (ייבוא)');
    check('import: team number – secret, unit, range, round length, points', n && n.type === 'team_number' && n.answer_value === 969 && n.unit === 'שנים'
      && n.range_min === 900 && n.range_max === 1000 && n.time_limit_sec === 120 && n.team_points === 150 && n.hit_bonus === 0, n);
    const w = all.find((q) => q.text === 'רמז מהקובץ');
    check('import: team word – word, code, decoys (commas skipped), burn off, defaults 90s / 100 / 50', w && w.type === 'team_word' && w.word === 'גחלת' && w.code === '3175'
      && w.decoys === 'שרמ' && w.burn_sec === 0 && w.time_limit_sec === 90 && w.team_points === 100 && w.hit_bonus === 50, w);
    // תבנית ישנה (v2, בלי עמודות) – הפניה לתבנית החדשה
    const fd2 = new FormData();
    fd2.append('file', new Blob(['﻿שאלה,סוג,קטגוריה,זמן,תשובה 1,אחוז 1\r\n"רמז","מילה קבוצתית",,,,\r\n'], { type: 'text/csv' }), 'old.csv');
    const old = await (await fetch(BASE + '/api/questions/import', { method: 'POST', headers: { cookie }, body: fd2 })).json();
    check('import: old v2 file – team row rejected, pointing to the new template', old.inserted === 0 && /התבנית החדשה/.test(old.errors[0]?.message), old);
    for (const q of [n, w]) if (q) await api('DELETE', `/api/questions/${q.id}`);
  }
  return { qn, qw };
}

// ---------- משחק חי (בתוך התהליך) ----------
let game;
let db;
const mkQ = async (body) => (await api('POST', '/api/questions', body)).data;
const host = (gid) => game.snapshot(gid, { host: true });
const screen = (gid) => game.snapshot(gid);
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
let phoneNo = 1000;
function join(gid, n) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const p = game.playerByPhone(`05200${String(phoneNo++).padStart(5, '0')}`);
    game.joinGame(gid, p.id);
    out.push(p.id);
  }
  return out;
}
const teamOf = (gid, pid) => game.teamOf(gid, pid);
const tstate = (gid) => JSON.parse(db.prepare('SELECT team_state FROM games WHERE id = ?').get(gid).team_state || 'null');
const setCur = (gid, patch) => {
  const ts = tstate(gid);
  Object.assign(ts.cur, patch);
  db.prepare('UPDATE games SET team_state = ? WHERE id = ?').run(JSON.stringify(ts), gid);
};
const rowsOf = (gid, kind) => db.prepare('SELECT * FROM answers WHERE game_id = ? AND kind = ? ORDER BY id').all(gid, kind);
const pOf = (s, id) => s.players.find((p) => p.id === id);
async function waitStage(gid, stage, ms = 3000) {
  for (let t = 0; t < ms; t += 50) { if (game.getGame(gid).q_state === stage) return true; await sleep(50); }
  return false;
}

// חלוקה אוטומטית / המנחה / גורל, רשומים מראש ומצטרפים באמצע
async function assignment(qn, qw) {
  const gid = await newGame('חלוקה', [{ question_id: qn.id, chapter: 1 }, { question_id: qw.id, chapter: 1 }]);
  let s = host(gid);
  check('settings: defaults team_mode auto / team_who all', s.game.settings.team_mode === 'auto' && s.game.settings.team_who === 'all', s.game.settings);
  // רשום מראש עם קבוצה, ועוד אחד "אוטומטית"
  let r = await api('POST', `/api/games/${gid}/players`, { players: [{ name: 'רחל', phone: '0539990001', team: 'ice' }, { name: 'לאה', phone: '0539990002', team: 'auto' }] });
  check('host adds invited players with a team', r.status === 200 && r.data.added === 2, r.data);
  s = host(gid);
  const rachel = s.teams.waiting.find((w) => w.name === 'רחל');
  check('teams.waiting (host only): invited player pre-assigned to ice', rachel && rachel.team === 'ice'
    && s.teams.waiting.find((w) => w.name === 'לאה').team === null && screen(gid).teams.waiting === undefined, s.teams);
  await control(gid, 'start');
  const ids = join(gid, 4);
  check('auto: joiners alternate fire/ice (ties → fire)', ids.map((id) => teamOf(gid, id)).join() === 'fire,ice,fire,ice', ids.map((id) => teamOf(gid, id)));
  const rp = game.playerByPhone('0539990001');
  game.joinGame(gid, rp.id);
  check('invited player keeps the pre-assigned team on join', teamOf(gid, rp.id) === 'ice');
  s = host(gid);
  check('snapshot: players[].team + counts', pOf(s, ids[0]).team === 'fire' && s.teams.counts.fire === 2 && s.teams.counts.ice === 3
    && s.teams.counts.none === 0 && s.teams.total === 2 && s.teams.played === 0, s.teams);

  // המנחה מחלק: מצטרף חדש – בלי קבוצה; כשהסבב נפתח – משובץ לקבוצה הקטנה
  r = await api('POST', `/api/games/${gid}/teams/mode`, { mode: 'manual' });
  check('/teams/mode → manual', r.status === 200 && r.data.teams.mode === 'manual' && r.data.game.settings.team_mode === 'manual', r.data.teams);
  r = await api('POST', `/api/games/${gid}/teams/mode`, { mode: 'x' });
  check('/teams/mode rejects a bad mode', r.status === 400, r.data);
  const [late] = join(gid, 1);
  check('manual: new joiner waits for the host (no team)', teamOf(gid, late) === null && host(gid).teams.counts.none === 1);
  r = await api('POST', `/api/games/${gid}/teams/move`, { player_ids: [ids[0], ids[2]], team: 'ice' });
  check('/teams/move: two players to ice', r.status === 200 && teamOf(gid, ids[0]) === 'ice' && teamOf(gid, ids[2]) === 'ice'
    && db.prepare('SELECT set_by FROM game_teams WHERE game_id = ? AND player_id = ?').get(gid, ids[0]).set_by === 'host', r.data);
  r = await api('POST', `/api/games/${gid}/teams/move`, { player_ids: [ids[2]], team: null });
  check('/teams/move: team null → waiting', r.status === 200 && teamOf(gid, ids[2]) === null);
  r = await api('POST', `/api/games/${gid}/teams/move`, { player_ids: [ids[2]], team: 'water' });
  check('/teams/move rejects a bad team', r.status === 400, r.data);
  r = await api('POST', `/api/games/${gid}/teams/shuffle`, { how: 'join' });
  const order = db.prepare('SELECT player_id FROM game_players WHERE game_id = ? ORDER BY joined_at, rowid').all(gid).map((x) => x.player_id);
  check('/teams/shuffle join: alternate by join order', r.status === 200 && order.every((pid, i) => teamOf(gid, pid) === (i % 2 ? 'ice' : 'fire')),
    order.map((pid) => teamOf(gid, pid)));
  r = await api('POST', `/api/games/${gid}/teams/shuffle`, { how: 'random' });
  const cnt = (t) => order.filter((pid) => teamOf(gid, pid) === t).length;
  check('/teams/shuffle random: balanced, drawn_at set', r.status === 200 && Math.abs(cnt('fire') - cnt('ice')) <= 1 && r.data.teams.drawn_at > 0, r.data.teams);
  r = await api('POST', `/api/games/${gid}/teams/show`, { show: true });
  check('/teams/show: overlay flag on the screen', r.status === 200 && screen(gid).teams.show === true, r.data.teams);
  await api('POST', `/api/games/${gid}/teams/move`, { player_ids: [late], team: null });
  await control(gid, 'chapter');
  s = await control(gid, 'next');
  check('first team item: "teams" stage before the round', s.stage === 'teams' && screen(gid).question.text === '' && s.team.start_at === null
    && s.team.kind === 'number', [s.stage, s.team]);
  check('manual: unassigned player auto-placed when the team item opens', teamOf(gid, late) !== null);
  r = await api('POST', `/api/games/${gid}/team/extend`, { sec: 30 });
  check('/team/extend: only during a live round', r.status === 400, r.data);
  s = await control(gid, 'next');
  check('round opens: stage team, overlay off, players = all joined', s.stage === 'team' && s.team.start_at > 0 && s.team.players.length === 6
    && s.teams.show === false, s.team);
  r = await api('POST', `/api/games/${gid}/teams/move`, { player_ids: [ids[1]], team: 'fire' });
  check('/teams/move blocked during a live round', r.status === 400, r.data);
  r = await api('POST', `/api/games/${gid}/teams/shuffle`, { how: 'random' });
  check('/teams/shuffle blocked during a live round', r.status === 400, r.data);
  const before = s.team.end_at;
  r = await api('POST', `/api/games/${gid}/team/extend`, { sec: 30 });
  check('/team/extend +30s', r.status === 200 && r.data.team.end_at === before + 30000, [before, r.data.team?.end_at]);
  r = await api('POST', `/api/games/${gid}/team/extend`, { sec: 2 });
  check('/team/extend rejects 2s', r.status === 400, r.data);
  // מצטרף באמצע סבב: הקבוצה הקטנה, ומנחש מיד
  const fireN = s.teams.counts.fire;
  const iceN = s.teams.counts.ice;
  const [mid] = join(gid, 1);
  s = host(gid);
  check('late joiner during the round: smaller team, playing at once', teamOf(gid, mid) === (iceN < fireN ? 'ice' : 'fire') && s.team.players.includes(mid)
    && game.teamGuess(gid, mid, '500').status === 'ok', [fireN, iceN, teamOf(gid, mid)]);
  await control(gid, 'reveal');   // סיום הסבב והכרעה
  // מצב "גורל": לפני כל פריט קבוצתי – הגרלה מחדש
  await api('POST', `/api/games/${gid}/teams/mode`, { mode: 'draw' });
  s = await control(gid, 'next');
  const drawn = db.prepare(`SELECT COUNT(*) AS n FROM game_teams WHERE game_id = ? AND set_by = 'draw' AND set_at = ?`).get(gid, s.teams.drawn_at).n;
  check('draw mode: teams stage again, everyone re-drawn, drawn_at fresh', s.stage === 'teams' && drawn === 7
    && Date.now() - s.teams.drawn_at < 3000 && Math.abs(s.teams.counts.fire - s.teams.counts.ice) <= 1, [s.stage, drawn, s.teams]);
  await control(gid, 'end');
}

// סבב מספר מלא: חום, מילים הפוכות לקרח, פגיעה, ניקוד; ואז נגמר הזמן ואף אחד לא ניחש
async function numberRound(qn) {
  const qc = await mkQ({ text: 'שאלה רגילה', type: 'choice', options: [{ text: 'נכון', percent: 100 }, { text: 'לא', percent: 0 }] });
  const qt = await mkQ(NUM({ text: 'נגמר הזמן', answer_value: 500, team_points: 40, hit_bonus: 10 }));
  const qz = await mkQ(NUM({ text: 'אף אחד', answer_value: 7 }));
  const gid = await newGame('מספר', [{ question_id: qc.id, chapter: 1 }, { question_id: qn.id, chapter: 1 },
    { question_id: qt.id, chapter: 1 }, { question_id: qz.id, chapter: 1 }]);
  await control(gid, 'start');
  const [p1, p2, p3, p4, p5] = join(gid, 5);   // אש: 1, 3, 5 · קרח: 2, 4
  await control(gid, 'chapter');
  await control(gid, 'next');
  game.submit(gid, p1, qc.id, 'answer', 1);
  await control(gid, 'close');
  await control(gid, 'reveal');
  let s = await control(gid, 'next');
  check('teams stage first, then the round', s.stage === 'teams');
  s = await control(gid, 'next');
  check('number round open: digits 3, unit, no range; host sees the answer', s.stage === 'team' && s.team.digits === 3 && s.team.unit === 'שנים'
    && s.team.range === null && s.team.answer === 969 && s.team.result === null, s.team);
  const sc = screen(gid);
  check('screen: no answer before the end', sc.team.answer === null && sc.question.answer_value === null && sc.team.digits === 3, sc.team);
  check('teamPhone: play / digits / left_ms', (() => { const t = game.teamPhone(gid, p2); return t.role === 'play' && t.team === 'ice' && t.kind === 'number'
    && t.digits === 3 && t.left_ms > 80000 && t.round === s.index && t.question_id === qn.id; })(), game.teamPhone(gid, p2));
  let g = game.teamGuess(gid, p1, '100');
  check('fire far → קפוא', g.status === 'ok' && g.band === 'קפוא' && g.team === 'fire' && g.trend === null, g);
  g = game.teamGuess(gid, p2, '100');
  check('ice far → רותח (inverted)', g.status === 'ok' && g.band === 'רותח' && g.team === 'ice', g);
  g = game.teamGuess(gid, p1, '900');
  check('fire closer → רותח + warmer (התחממת)', g.band === 'רותח' && g.trend === 'warmer' && teams.trendWord(g.team, g.trend) === 'התחממת'
    && g.trend_word === 'התחממת' && Math.abs(g.heat - (1 - 69 / 969)) < 1e-9, g);
  g = game.teamGuess(gid, p2, '900');
  check('ice closer → קפוא + התקררת', g.band === 'קפוא' && g.trend === 'warmer' && g.trend_word === 'התקררת', g);
  check('invalid input: letters / 10 digits', game.teamGuess(gid, p1, 'abc').status === 'invalid' && game.teamGuess(gid, p1, '1234567890').status === 'invalid');
  s = host(gid);
  const scr = screen(gid);
  check('host sees guessed values; screen only heat/trend', s.team.last[p1].value === '900' && s.team.log.at(-1).value === '900'
    && scr.team.last[p1].value === undefined && scr.team.log.every((e) => e.value === undefined) && scr.team.best.fire.value === undefined
    && scr.team.last[p1].heat > 0.9 && s.team.guesses === 4 && s.team.guessed === 2, [s.team.last, scr.team.last]);
  g = game.teamGuess(gid, p3, '969');
  check('exact hit → win, round over at once', g.status === 'win' && g.exact === true && game.getGame(gid).q_state === 'team_end', g);
  s = host(gid);
  check('result: fire, hitter p3, not timeout, points/bonus', s.team.result.team === 'fire' && s.team.result.pid === p3 && s.team.result.timeout === false
    && s.team.result.points === 100 && s.team.result.bonus === 50 && s.team.result.value === '969', s.team.result);
  check('teamGuess after the end → closed', game.teamGuess(gid, p4, '1').status === 'closed');
  const pts = (id) => db.prepare(`SELECT COALESCE(SUM(points), 0) AS s FROM answers WHERE game_id = ? AND player_id = ? AND kind IN ('team','thit')`).get(gid, id).s;
  check('points: only fire players who guessed (p1, p3) + bonus to p3', pts(p1) === 100 && pts(p3) === 150 && pts(p5) === 0 && pts(p2) === 0 && pts(p4) === 0,
    [p1, p2, p3, p4, p5].map(pts));
  check('team rows: value 1 = fire', rowsOf(gid, 'team').every((a) => a.value === 1) && rowsOf(gid, 'thit').length === 1, rowsOf(gid, 'team'));
  const pl = (id) => pOf(s, id);
  check('evening score includes team points, chapter score does not', pl(p3).evening_score - pl(p3).chapter_score === 150
    && pl(p1).evening_score - pl(p1).chapter_score === 100 && pl(p2).evening_score === pl(p2).chapter_score, s.players);
  check('teamResult (phone)', JSON.stringify(game.teamResult(gid, p3)) === JSON.stringify({ ...game.teamResult(gid, p3), team: 'fire', mine: 'fire', points: 100, bonus: 50 })
    && game.teamResult(gid, p2).mine === 'ice' && game.teamResult(gid, p2).points === 0, [game.teamResult(gid, p3), game.teamResult(gid, p2)]);
  const sc2 = screen(gid);
  check('screen after the end: answer + values revealed, score 1:0', sc2.team.answer === 969 && sc2.team.last[p1].value === '900'
    && sc2.teams.score.fire === 1 && sc2.teams.score.ice === 0 && sc2.teams.rounds.length === 1 && sc2.teams.rounds[0].pid === p3
    && sc2.teams.rounds[0].type === 'team_number' && sc2.teams.played === 1, sc2.teams);

  // נגמר הזמן: שוויון בחום – מי שהגיעה אליו קודם
  s = await control(gid, 'next');
  check('second team item: no teams stage (not first, not draw)', s.stage === 'team' && s.team.final === false, s.stage);
  game.teamGuess(gid, p1, '400');
  await sleep(20);
  game.teamGuess(gid, p2, '600');
  game.teamGuess(gid, p4, '100');
  // הקפאה: הזמנים זזים, ניחוש בזמן הקפאה לא נקלט
  const end0 = host(gid).team.end_at;
  await control(gid, 'pause');
  check('paused: guess → closed, teamPhone paused', game.teamGuess(gid, p2, '500').status === 'closed' && game.teamPhone(gid, p2).paused === true);
  await sleep(300);
  await control(gid, 'resume');
  const end1 = host(gid).team.end_at;
  check('resume: round end shifted by the pause', end1 - end0 >= 290 && end1 - end0 < 2000, [end0, end1]);
  setCur(gid, { end_at: Date.now() - 5000 });
  check('time up → team_end (server ticker)', await waitStage(gid, 'team_end'));
  s = host(gid);
  check('timeout: tie at 0.8 → the earlier team (fire), pid p1', s.team.result.timeout === true && s.team.result.team === 'fire'
    && s.team.result.pid === p1 && Math.abs(s.team.result.heat - 0.8) < 1e-9 && s.team.result.bonus === 0, s.team.result);
  check('timeout: fire guesser gets 40, no hit bonus', rowsOf(gid, 'team').filter((a) => a.question_id === qt.id).map((a) => a.player_id).join() === String(p1)
    && !rowsOf(gid, 'thit').some((a) => a.question_id === qt.id), rowsOf(gid, 'team'));

  // אף אחד לא ניחש: אין מנצחת
  s = await control(gid, 'next');
  check('last team item: final flag', s.team.final === true);
  s = await control(gid, 'reveal');
  check('nobody guessed → no winner, no points', s.stage === 'team_end' && s.team.result.team === null && s.team.result.pid === null
    && !rowsOf(gid, 'team').some((a) => a.question_id === qz.id), s.team.result);
  check('teams.rounds keeps the no-winner round', s.teams.rounds.length === 3 && s.teams.rounds[2].team === null && s.teams.score.fire === 2, s.teams);

  // חזרה אחורה: הסבב בוטל
  s = await control(gid, 'back');
  check('back: round result removed, stage idle', s.stage === 'idle' && s.index === 3 && s.teams.rounds.length === 2 && s.team.result === null
    && tstate(gid).rounds['3'] === undefined && tstate(gid).cur === null, [s.stage, s.teams.rounds]);
  // מעבר אחורה לשאלה הראשונה: כל הסבבים שאחריה בוטלו, הנקודות נמחקו
  s = await control(gid, 'jump', { index: 1 });
  check('jump back: rounds from there on removed, team points gone', s.teams.rounds.length === 0 && rowsOf(gid, 'team').length === 0
    && rowsOf(gid, 'tguess').length === 0 && pOf(s, p3).evening_score === pOf(s, p3).chapter_score, s.teams);

  // הדוח
  await control(gid, 'next');                 // מסך הקבוצות
  await control(gid, 'next');                 // הסבב
  game.teamGuess(gid, p2, '969');             // הקרח פוגעת
  const rep = (await api('GET', `/api/games/${gid}/report`)).data;
  const tr = rep.team_rounds && rep.team_rounds[0];
  check('report: team_rounds + per-player team points', tr && tr.index === 1 && tr.team === 'ice' && tr.pid === p2 && tr.name && tr.timeout === false
    && tr.value === '969' && tr.guesses.ice === 1 && tr.players.ice === 2 && tr.players.fire === 3 && tr.type === 'team_number'
    && rep.team_score.ice === 1 && rep.players.find((p) => p.id === p2).team === 'ice' && rep.players.find((p) => p.id === p2).team_points === 150
    && rep.players.find((p) => p.id === p1).team_points === 0, rep.team_rounds);
  await control(gid, 'end');
}

// סבב מילה: לוח, העלמת אותיות, הקשות לא תקינות ופגיעה
// סבב מילה עם קוד תשובה קבוע: הלוח לפי הקוד; המנחה רואה את הקוד, המסך – לא
async function codeRound() {
  const qc = (await api('POST', '/api/questions', WORD({ text: 'עם קוד', code: '3175' }))).data;
  const gid = await newGame('קוד', [{ question_id: qc.id, chapter: 1 }], { team_who: 'all' });
  await control(gid, 'start');
  join(gid, 2);
  await control(gid, 'chapter');
  let s = await control(gid, 'next');         // מסך הקבוצות
  check('code: host sees the code before the round opens, screen does not', s.team?.code === '3175' && screen(gid).team?.code == null, [s.team?.code, screen(gid).team?.code]);
  s = await control(gid, 'next');
  check('code round: board by the code (ג→3, ח→1, ל→7, ת→5)', s.stage === 'team' && s.team.ans.map((i) => i + 1).join('') === '3175'
    && s.team.tiles[2] === 'ג' && s.team.tiles[0] === 'ח' && s.team.tiles[6] === 'ל' && s.team.tiles[4] === 'ת', s.team);
  await control(gid, 'end');
}

async function wordRound(qw) {
  const gid = await newGame('מילה', [{ question_id: qw.id, chapter: 1 }], { team_who: 'all' });
  await api('PUT', `/api/games/${gid}`, { name: 'מילה', settings: { finalists: 2 } });
  await control(gid, 'start');
  const [p1, p2] = join(gid, 2);
  await control(gid, 'chapter');
  await control(gid, 'next');                 // מסך הקבוצות
  let s = await control(gid, 'next');
  check('word round: 9 tiles, length 4, burn 13s, next burn scheduled', s.stage === 'team' && s.team.tiles.length === 9 && s.team.length === 4
    && s.team.burn_sec === 13 && s.team.next_burn_at - s.team.start_at === 13000 && s.team.word === 'גחלת' && s.team.ans.length === 4, s.team);
  const sc = screen(gid);
  check('screen: tiles shown, word/ans hidden', sc.team.tiles.length === 9 && sc.team.word === null && sc.team.ans === null, sc.team);
  check('teamPhone: word length 4', game.teamPhone(gid, p1).length === 4 && game.teamPhone(gid, p1).digits === null);
  const ans = s.team.ans;
  const key = ans.map((i) => i + 1).join('');
  check('word: wrong length / digit 0 → invalid', game.teamGuess(gid, p1, '123').status === 'invalid' && game.teamGuess(gid, p1, '1230').status === 'invalid');
  // ניחוש חלקי של האש: 2 אותיות במקום
  const decoy = [0, 1, 2, 3, 4, 5, 6, 7, 8].find((i) => !ans.includes(i)) + 1;
  const partial = `${ans[0] + 1}${ans[1] + 1}${decoy}${decoy}`;
  let g = game.teamGuess(gid, p1, partial);
  check('word heat: 2 of 4 in place = 0.5 (פושר)', g.status === 'ok' && Math.abs(g.heat - 0.5) < 1e-9 && g.band === 'פושר', g);
  // העלמת אות: האש מובילה (הקרח עוד לא ניחשה)
  setCur(gid, { next_burn_at: Date.now() - 10 });
  await sleep(450);
  s = host(gid);
  const removed = Object.entries(s.team.removed);
  check('burn: one decoy removed by the leading team (fire)', removed.length === 1 && removed[0][1].by === 'fire' && !ans.includes(Number(removed[0][0]))
    && s.team.next_burn_at > Date.now(), s.team.removed);
  g = game.teamGuess(gid, p2, key);
  check('word exact hit → win for ice', g.status === 'win' && g.team === 'ice' && game.getGame(gid).q_state === 'team_end', g);
  s = host(gid);
  check('word result value is the word (final letters)', s.team.result.value === 'גחלת' && s.team.result.team === 'ice', s.team.result);
  s = await control(gid, 'next');
  check('team-only chapter ends without a chapter winner', s.stage === 'chapter_end' && s.chapter.winner_id === null && s.chapter.team_only === true
    && s.chapter.winners.length === 0, s.chapter);
  await control(gid, 'end');
}

// פרק עם הדחות: השאלה הקבוצתית לא נספרת בשאלות ההדחה. "רק פעילים" – מי שהודח צופה
async function eliminations(qn) {
  const opts = [{ text: 'נכון', percent: 100 }, { text: 'לא', percent: 0 }];
  const q1 = await mkQ({ text: 'הדחה 1', type: 'choice', options: opts });
  const q2 = await mkQ({ text: 'הדחה 2', type: 'choice', options: opts });
  const qb = await mkQ({ text: 'בום', type: 'boom', target: 1234 });
  const gid = await newGame('הדחות', [{ question_id: q1.id, chapter: 1 }, { question_id: qn.id, chapter: 1 },
    { question_id: q2.id, chapter: 1 }, { question_id: qb.id, chapter: 1 }], { finalists: 2, team_who: 'active' });
  const d = (await api('GET', `/api/games/${gid}`)).data;
  check('game detail: elim questions exclude the team item', d.chapters[0].elim === 2 && d.chapters[0].teams === 1 && d.chapters[0].team_only === false, d.chapters[0]);
  await control(gid, 'start');
  const ids = join(gid, 6);
  await control(gid, 'chapter');
  let s = await control(gid, 'next');
  check('elim_left counts only scored questions (2)', s.chapter.elim_left === 2, s.chapter);
  ids.slice(0, 4).forEach((pid) => game.submit(gid, pid, q1.id, 'answer', 1));
  ids.slice(4).forEach((pid) => game.submit(gid, pid, q1.id, 'answer', 2));
  await control(gid, 'close');
  s = await control(gid, 'reveal');
  const out = s.players.filter((p) => p.status === 'eliminated').map((p) => p.id);
  check('quota by 2 elim questions: 2 out (not 1)', out.length === 2 && s.elimination.quota === 2, s.elimination);
  await control(gid, 'next');                 // מסך הקבוצות
  s = await control(gid, 'next');
  check('active only: eliminated players are not in the round', s.team.players.length === 4 && out.every((id) => !s.team.players.includes(id)), s.team.players);
  check('eliminated player: watch', game.teamGuess(gid, out[0], '5').status === 'watch' && game.teamPhone(gid, out[0]).role === 'watch');
  game.teamGuess(gid, ids[0], '969');
  s = await control(gid, 'next');
  check('after the team item: next elim question, statuses unchanged', s.stage === 'open' && s.index === 2
    && s.players.filter((p) => p.status === 'active').length === 4 && s.chapter.elim_left === 1, [s.stage, s.chapter]);
  await control(gid, 'end');
}

async function run() {
  pure();
  require('../server.js');
  for (let i = 0; i < 50; i++) {
    try { if ((await fetch(BASE + '/api/health')).ok) break; } catch { /* עוד לא עלה */ }
    await sleep(100);
  }
  game = require('../services/game');
  db = require('../db').db;
  await api('POST', '/api/login', { password: 'pw' });
  const { qn, qw } = await bank();
  const list = (await api('GET', '/api/games')).data;
  void list;
  await assignment(qn, qw);
  await numberRound(qn);
  await wordRound(qw);
  await codeRound();
  await eliminations(qn);
  const gl = (await api('GET', '/api/games')).data;
  check('games list: team_count', gl.find((x) => x.name === 'מספר')?.team_count === 3, gl.map((x) => [x.name, x.team_count]));
}

(async () => {
  try {
    await run();
  } catch (err) {
    console.error(err);
    results.push({ name: 'crash', ok: false });
  }
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed}/${results.length} teams checks passed`);
  process.exit(failed ? 1 : 0);
})();
