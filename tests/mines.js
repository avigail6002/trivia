// בדיקת סוג השאלה "שדה מוקשים": במאגר (יצירה, בדיקות תקינות, עריכה, סינון, עריכה מרוכזת),
// ובמשחק החי כסוג של שאלת בום – תורות, הקשות מהטלפון, מוקש, סיום ושורדים (מכריע פרק / דו־קרב באמצע פרק).
// מסד זמני ופורט 3971 – לא נוגע במסד האמיתי.
// הפעלה: node tests/mines.js
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const PORT = 3971;
const BASE = `http://127.0.0.1:${PORT}`;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'trivia-mines-'));
const ENV = {
  ...process.env, PORT: String(PORT), PASSWORD_POLICY: 'test', QUESTION_FLOW: 'off', DB_FILE: path.join(TMP, 't.db'), ADMIN_PASSWORD: 'pw', SESSION_SECRET: 's',
  YEMOT_TOKEN: 'tok', YEMOT_QUIET: '1', BOOM_CARD_MS: '0',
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

// לוח תקין: 6 נכונות ו-3 מוקשים (מקשים 2, 5, 7)
const S = (text) => ({ text, ok: 1 });
const M = (text, why = '') => ({ text, ok: 0, why });
const BOARD = [S('ראובן'), M('מנשה', 'בנו של יוסף'), S('זבולון'), S('דן'), M('אפרים', 'בנו של יוסף'), S('יהודה'), M('קהת'), S('אשר'), S('בנימין')];
const mines = (extra = {}) => ({ text: 'מי מהם מבני יעקב?', type: 'mines', options: BOARD, ...extra });

async function run() {
  await api('POST', '/api/login', { password: 'pw' });

  // ---------- 1. יצירה ----------
  let r = await api('POST', '/api/questions', mines());
  const q1 = r.data;
  check('create: 201 + type mines', r.status === 201 && q1.type === 'mines', r);
  check('create: 9 answers in order with ok/why', q1.options?.length === 9 && q1.options[0].text === 'ראובן' && q1.options[0].ok === true
    && q1.options[1].ok === false && q1.options[1].why === 'בנו של יוסף', q1.options);
  check('create: defaults – pool 200, 10s per turn', q1.pool === 200 && q1.time_limit_sec === 10, { pool: q1.pool, t: q1.time_limit_sec });
  check('create: no boom/number fields leak', q1.target === null && q1.answer_value === null && q1.media.length === 0, q1);
  check('create: safe cell has no why', q1.options.filter((c) => c.ok).every((c) => c.why === ''), q1.options);

  r = await api('POST', '/api/questions', mines({ text: 'נקודות וזמן', pool: 300, time_limit_sec: 12 }));
  check('create: custom pool and turn time', r.status === 201 && r.data.pool === 300 && r.data.time_limit_sec === 12, r);

  // משבצות בפורמט {text, percent} (100 = נכונה) – כמו בשאלה אמריקאית
  r = await api('POST', '/api/questions', mines({ text: 'פורמט אחוזים', options: BOARD.map((c) => ({ text: c.text, percent: c.ok ? 100 : 0 })) }));
  check('create: {text, percent} cells accepted', r.status === 201 && r.data.options.filter((c) => !c.ok).length === 3, r);
  check('create: defaults – 4 players, turns in order', q1.players === 4 && q1.turn_mode === 'order', { players: q1.players, turns: q1.turn_mode });

  // מאגר גדול מהלוח: 12 נכונות + 7 מוקשים, 10 מתמודדים, הגרלה בכל תור. שורות ריקות – מדלגים
  const BIG = [
    ...['ראובן', 'שמעון', 'לוי', 'יהודה', 'יששכר', 'זבולון', 'דן', 'נפתלי', 'גד', 'אשר', 'יוסף', 'בנימין'].map(S),
    M('מנשה', 'בנו של יוסף'), M('אפרים'), M('קהת'), M('גרשון'), M('פרץ'), M('עשו'), M('לבן'), { text: '  ', ok: 0 },
  ];
  r = await api('POST', '/api/questions', mines({ text: 'מאגר גדול', options: BIG, players: 10, turn_mode: 'random' }));
  const big = r.data;
  check('pool: 19 answers kept (blank row dropped)', r.status === 201 && big.options.length === 19 && big.options.filter((c) => !c.ok).length === 7, r);
  check('pool: 10 players + random turns stored', big.players === 10 && big.turn_mode === 'random', { players: big.players, turns: big.turn_mode });
  check('pool: no column leaks (ask_option / target_prime stay hidden)', big.ask_option === null && big.target_prime === 0 && big.target === null, big);

  // ---------- 2. בדיקות תקינות ----------
  const bad = async (name, body, word) => {
    const x = await api('POST', '/api/questions', body);
    check(`invalid: ${name}`, x.status === 400 && String(x.data.error).includes(word), x);
  };
  await bad('8 answers', mines({ options: BOARD.slice(0, 8) }), 'לפחות 9');
  await bad('blank row leaves 8', mines({ options: BOARD.map((c, i) => (i === 3 ? { ...c, text: ' ' } : c)) }), 'לפחות 9');
  await bad('61 answers', mines({ options: Array.from({ length: 61 }, (_, i) => (i < 40 ? S(`נכונה ${i}`) : M(`מוקש ${i}`))) }), 'עד 60');
  await bad('1 player', mines({ players: 1 }), 'המתמודדים');
  await bad('13 players', mines({ players: 13 }), 'המתמודדים');
  await bad('bad turn mode', mines({ turn_mode: 'x' }), 'סדר התורות');
  // תשובות עם אותו טקסט – מותר (בטופס רק אזהרה). נמחקת מיד, כדי לא לשנות את ספירת השאלות בהמשך
  r = await api('POST', '/api/questions', mines({ text: 'תשובות זהות', options: BOARD.map((c, i) => (i === 8 ? { ...c, text: 'ראובן' } : c)) }));
  check('duplicate texts: allowed, both kept', r.status === 201 && r.data.options.filter((c) => c.text === 'ראובן').length === 2, r);
  if (r.data?.id) await api('DELETE', `/api/questions/${r.data.id}`);
  await bad('no mines', mines({ options: BOARD.map((c) => ({ ...c, ok: 1 })) }), 'מוקש אחד');
  await bad('no safe cells', mines({ options: BOARD.map((c) => ({ ...c, ok: 0 })) }), 'נכונה אחת');
  await bad('pool 0', mines({ pool: 0 }), 'לחלוקה');
  await bad('turn 61s', mines({ time_limit_sec: 61 }), 'לכל תור');
  await bad('cell too long', mines({ options: BOARD.map((c, i) => (i === 0 ? { ...c, text: 'א'.repeat(30) } : c)) }), 'עד 24');

  // ---------- 3. רשימה וסינון ----------
  r = await api('GET', '/api/questions?type=mines');
  check('list: filter type=mines', r.status === 200 && r.data.items.length === 4 && r.data.items.every((q) => q.type === 'mines'), r.data.items?.map((q) => q.type));

  // ---------- 3א. עריכה מרוכזת של קושי לא מוחקת את ההגדרות (מתמודדים / תורות / נקודות) ----------
  r = await api('POST', '/api/questions/bulk', { ids: [big.id], set: { difficulty: 1 } });
  const bigAfter = (await api('GET', '/api/questions?type=mines')).data.items.find((q) => q.id === big.id);
  check('bulk keeps mines settings', r.status === 200 && bigAfter.difficulty === 1 && bigAfter.players === 10 && bigAfter.turn_mode === 'random'
    && bigAfter.pool === 200 && bigAfter.options.length === 19, bigAfter);

  // ---------- 4. עריכה ----------
  const flipped = q1.options.map((c, i) => (i === 0 ? { ...c, ok: false, why: 'לא באמת' } : c));
  r = await api('PUT', `/api/questions/${q1.id}`, { ...q1, options: flipped, pool: 250 });
  check('edit: flip a cell + change pool', r.status === 200 && r.data.options[0].ok === false && r.data.options[0].why === 'לא באמת' && r.data.pool === 250, r);
  r = await api('PUT', `/api/questions/${q1.id}`, { ...r.data, type: 'choice', options: [{ text: 'א', percent: 100 }, { text: 'ב', percent: 0 }] });
  check('edit: switch to choice works (unused question)', r.status === 200 && r.data.type === 'choice' && r.data.pool === null, r);
  r = await api('PUT', `/api/questions/${q1.id}`, mines());
  check('edit: back to mines', r.status === 200 && r.data.type === 'mines' && r.data.options.length === 9, r);

  // ---------- 5. עריכה מרוכזת: זמן מענה לא חל על שדה מוקשים ----------
  const ch = (await api('POST', '/api/questions', { text: 'אמריקאית', type: 'choice', options: [{ text: 'א', percent: 100 }, { text: 'ב', percent: 0 }] })).data;
  r = await api('POST', '/api/questions/bulk', { ids: [q1.id, ch.id], set: { time_limit_sec: 30, difficulty: 3 } });
  const after = (await api('GET', '/api/questions?type=mines')).data.items.find((q) => q.id === q1.id);
  check('bulk: mines time skipped, difficulty applied', r.status === 200 && r.data.changed === 2 && r.data.skipped_boom === 1
    && after.time_limit_sec === 10 && after.difficulty === 3, { r: r.data, after });

  // ---------- 6. במשחק: שדה מוקשים כסוג של שאלת בום ----------
  await liveDecider();
  await liveDuel(ch);

  // ---------- 7. ייבוא מקובץ: עמודות "נכונות" ו"מוקשים" בסוף התבנית ----------
  {
    // התבנית: 10 עמודות קבועות, 8 של תשובה/אחוז, ואז: נכונות, מוקשים, מתמודדים, סדר תורות, נקודות לשורדים
    const row = (text, type, time, extra) => [text, type, 'תנ"ך', time, '', '', '', '', '', '', '', '', '', '', '', '', '', '', ...extra];
    const csvLine = (cells) => cells.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',');
    const head = (await (await fetch(BASE + '/api/questions/template.csv', { headers: { cookie } })).text()).replace(/^﻿/, '').split('\r\n')[0];
    const csv = '﻿' + [head,
      csvLine(row('מי מבני יעקב? (ייבוא)', 'שדה מוקשים', '12', ['ראובן, שמעון, לוי, יהודה, דן, נפתלי', 'אפרים (בנו של יוסף, נכדו של יעקב), עשו (אחיו של יעקב), יתרו', '5', 'הגרלה בכל תור', '300'])),
      csvLine(row('ייבוא עם נקודה-פסיק', 'mines', '', ['א, ב;ג;ד;ה;ו;ז', 'ח;ט (הסבר);י', '', '', ''])),
      csvLine(row('ייבוא בלי מוקשים', 'שדה מוקשים', '', ['א, ב, ג, ד, ה, ו, ז, ח, ט', '', '', '', ''])),
      csvLine(row('ייבוא סדר שגוי', 'שדה מוקשים', '', ['א, ב, ג, ד, ה, ו, ז, ח', 'ט', '', 'כל אחד מתי שבא לו', ''])),
      csvLine(row('ייבוא בלי תשובות', 'שדה מוקשים', '', [])),
    ].join('\r\n') + '\r\n';
    const fd = new FormData();
    fd.append('file', new Blob([csv], { type: 'text/csv' }), 'q.csv');
    const res = await fetch(BASE + '/api/questions/import', { method: 'POST', headers: { cookie }, body: fd });
    const data = await res.json();
    const err = (line) => data.errors.find((e) => e.line === line)?.message || '';
    check('import: 2 mines rows in, 3 rejected with a clear reason', res.status === 200 && data.inserted === 2 && data.errors.length === 3
      && /מוקש אחד/.test(err(4)) && /סדר התורות/.test(err(5)) && /"נכונות" ו"מוקשים"/.test(err(6)), data);
    const list = (await api('GET', '/api/questions?type=mines')).data.items;
    const a = list.find((q) => q.text === 'מי מבני יעקב? (ייבוא)');
    check('import: answers, mines with why (comma inside the brackets), players, turns, pool, time per turn', a
      && a.options.length === 9 && a.options.filter((c) => c.ok).length === 6
      && JSON.stringify(a.options.filter((c) => !c.ok)) === JSON.stringify([{ text: 'אפרים', ok: false, why: 'בנו של יוסף, נכדו של יעקב' }, { text: 'עשו', ok: false, why: 'אחיו של יעקב' }, { text: 'יתרו', ok: false, why: '' }])
      && a.players === 5 && a.turn_mode === 'random' && a.pool === 300 && a.time_limit_sec === 12, a);
    const b = list.find((q) => q.text === 'ייבוא עם נקודה-פסיק');
    check('import: ";" splits (and keeps the comma), defaults – 4 players, order, 200, 10s', b
      && JSON.stringify(b.options.map((c) => c.text)) === JSON.stringify(['א, ב', 'ג', 'ד', 'ה', 'ו', 'ז', 'ח', 'ט', 'י'])
      && b.options[7].why === 'הסבר' && b.options.filter((c) => !c.ok).length === 3
      && b.players === 4 && b.turn_mode === 'order' && b.pool === 200 && b.time_limit_sec === 10, b);
  }

  // ---------- 8. רשימות הרעיונות: גם "שדה מוקשים" ----------
  {
    const pack = (await api('POST', '/api/admin/ideas', { title: 'רשימה', active: 1 })).data;
    r = await api('POST', `/api/admin/ideas/${pack.id}/questions`, mines({ text: 'רעיון: שדה מוקשים' }));
    const idea = r.data;
    check('ideas: mines question added to a list', r.status === 201 && idea.type === 'mines' && idea.options.length === 9, r);
    r = await api('POST', `/api/admin/ideas/${pack.id}/questions`, { from_question_ids: [q1.id, ch.id] });
    check('ideas: copy from bank includes mines', r.status === 201 && r.data.added === 2 && r.data.questions.some((q) => q.type === 'mines'), r);
    const packs = (await api('GET', '/api/ideas?type=mines')).data;
    check('ideas: customers filter lists by type=mines', packs.some((p) => p.id === pack.id && p.type_counts.mines === 2), packs);
    const one = (await api('GET', `/api/ideas/${pack.id}?type=mines`)).data;
    check('ideas: list questions filtered by type=mines', one.questions.length === 2 && one.questions.every((q) => q.type === 'mines'), one);
    const copied = (await api('POST', '/api/ideas/copy', { question_ids: [idea.id] })).data;
    const inBank = (await api('GET', '/api/questions?q=' + encodeURIComponent('רעיון: שדה מוקשים'))).data.items[0];
    check('ideas: a mines idea is copied to the bank intact', copied.copied === 1 && inBank?.type === 'mines'
      && JSON.stringify(inBank.options) === JSON.stringify(idea.options), { copied, inBank });
  }

  // ---------- 9. נשמר גם אחרי הפעלה מחדש של השרת (המיגרציה לא הופכת ל-choice) ----------
  child.kill();
  await sleep(400);
  await startServer();
  await api('POST', '/api/login', { password: 'pw' });
  r = await api('GET', '/api/questions?type=mines');
  const bigR = r.data.items?.find((q) => q.id === big.id);
  check('restart: mines questions intact', r.status === 200 && r.data.items.length === 9 && bigR?.options.length === 19 && bigR.players === 10 && bigR.turn_mode === 'random', r.data.items?.length);
}

// ---------- משחק חי: טלפונים מדומים (כמו ב-tests/e2e.js) ----------
class Phone {
  constructor(phone, callId) {
    this.phone = phone;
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
  timeout() { if (this.lastVar) this.params[this.lastVar] = 'None'; return this.send(); }
  get readSec() { const m = this.last.match(/read=[^=]*=(.*)$/); return m ? Number(m[1].split(',')[4]) : null; }
}
const ACK = 'm-1006';
const host = async (gid) => (await api('GET', `/api/games/${gid}/host`)).data;
const screen = async (gid) => (await fetch(`${BASE}/api/screen/${gid}`, { headers: { cookie } })).json();
async function control(gid, action) {
  const r = await api('POST', `/api/games/${gid}/${action}`);
  if (r.status !== 200) throw new Error(`${action} failed: ${JSON.stringify(r.data)}`);
  return r.data;
}
async function joinAll(gid, code, n, tag) {
  const P = Array.from({ length: n }, (_, i) => new Phone(`05${tag}000000${i + 1}`, `${tag}-call-${i + 1}`));
  for (const ph of P) { await ph.send(); await ph.press(code); }
  const s = await host(gid);
  for (const ph of P) ph.id = s.players.find((p) => p.phone === ph.phone).id;
  return P;
}
// מחכים לתור הבא: עד שהטלפון של מי שבתור מקבל "תורך" (משתנה mine_)
async function waitTurn(gid, P, qid) {
  for (let i = 0; i < 80; i++) {
    const s = await host(gid);
    const m = s.mines;
    if (!m || s.stage !== 'boom' || m.result || m.end_at != null) return { s, ph: null };
    if (m.cur != null) {
      const ph = P.find((p) => p.id === m.cur);
      const left = m.turn_at - s.server_now;
      if (left > 1000) { await sleep(Math.min(left - 900, 1500)); continue; }
      await ph.send();
      if (ph.lastVar && ph.lastVar.startsWith(`mine_${qid}_`)) return { s: await host(gid), ph };
    }
    await sleep(250);
  }
  throw new Error('turn did not come');
}
const slotOf = (m, ok) => m.board.findIndex((c) => c && c.ok === ok) + 1;   // מקש 1–9 של משבצת נכונה / מוקש

// שדה מוקשים שמכריע פרק עם הדחות: כל מי שפעיל משחק; השורדים כולם מנצחי הפרק
async function liveDecider() {
  const qm = (await api('POST', '/api/questions', mines({ text: 'שדה למשחק', players: 3, time_limit_sec: 5, pool: 300 }))).data;
  let r = await api('POST', '/api/games', { name: 'עם מוקשים', items: [{ question_id: qm.id }] });
  check('game: mines question accepted (as a boom kind)', r.status === 200 && r.data.items.length === 1, r);
  const gid = r.data.id;
  r = await api('PUT', `/api/games/${gid}`, { name: 'עם מוקשים', settings: { boom_finalists: { [qm.id]: 13 } } });
  check('game: up to 12 contestants per mines/boom', r.status === 400 && String(r.data.error).includes('12'), r);
  r = await api('PUT', `/api/games/${gid}`, { name: 'עם מוקשים', settings: { boom_finalists: { [qm.id]: 12 } } });
  check('game: 12 contestants accepted', r.status === 200, r);
  r = await api('PUT', `/api/games/${gid}`, { name: 'עם מוקשים', settings: { boom_finalists: {} } });
  const list = (await api('GET', '/api/games')).data;
  check('games list: mines counted as boom', list.find((g) => g.id === gid)?.boom_count === 1, list);

  await control(gid, 'start');
  const code = (await host(gid)).game.join_code;
  const P = await joinAll(gid, code, 3, '1');
  await control(gid, 'chapter');
  let s = await control(gid, 'next');
  check('live: next opens the board (stage boom, 3 contestants, 9 tiles)', s.stage === 'boom' && s.mines && s.mines.players.length === 3
    && s.mines.board.length === 9 && s.mines.board.every((c) => c && typeof c.ok === 'boolean') && s.mines.final === true && s.boom === null, s.mines);
  const sc = await screen(gid);
  check('screen: board hidden (no ok/why), question options hidden', sc.mines.board.every((c) => c && !('ok' in c)) && sc.question.options.length === 0
    && sc.question.type === 'mines', sc.mines.board);

  // תור 1: תשובה נכונה → צליל אישור
  let { s: s1, ph } = await waitTurn(gid, P, qm.id);
  check('phone: only the current player is asked (1 digit)', ph && ph.last.includes('תורך') && P.filter((p) => p !== ph).every((p) => !p.lastVar || !p.lastVar.startsWith('mine_')), ph && ph.last);
  const first = ph;
  await ph.press(slotOf(s1.mines, true));
  s = await host(gid);
  check('safe pick: ACK + logged as fire', ph.last.includes(ACK) && s.mines.log.length === 1 && s.mines.log[0].ok === true && s.mines.log[0].pid === ph.id
    && s.mines.alive.length === 3, [ph.last, s.mines.log]);
  // מי שלא בתור ומקיש – לא נקלט
  const other = P.find((p) => p !== ph && p.id !== s.mines.cur);
  if (other) {
    await other.send();
    await other.press(1);
    check('press out of turn: not taken', !(await host(gid)).mines.log.some((e) => e.pid === other.id), other.last);
  }

  // תור 2: מוקש → קופא
  ({ s: s1, ph } = await waitTurn(gid, P, qm.id));
  const frozen = ph;
  await ph.press(slotOf(s1.mines, false));
  s = await host(gid);
  check('mine: "קפאת" + out of the field', ph.last.includes('קפאת') && !s.mines.alive.includes(ph.id) && s.mines.log[1].ok === false
    && s.players.find((p) => p.id === ph.id).status === 'eliminated', [ph.last, s.mines.alive]);

  // תור 3: "אין הקשה" מיד (תקלה בקו) – לא קופא; הקשה לא תקינה – לא קופא, נשאר בתור
  ({ s: s1, ph } = await waitTurn(gid, P, qm.id));
  await ph.timeout();
  s = await host(gid);
  check('instant None: not frozen, asked again (same turn)', s.mines.alive.includes(ph.id) && s.mines.cur === ph.id && ph.lastVar.startsWith(`mine_${qm.id}_`), ph.last);
  await ph.press(0);
  s = await host(gid);
  check('invalid digit: NACK, still his turn', ph.last.includes(`${ACK}.${ACK}`) && s.mines.cur === ph.id && s.mines.log.length === 2 && ph.lastVar.startsWith('mine_'), ph.last);
  await ph.press(slotOf(s.mines, true));

  // ממשיכים בתשובות נכונות עד שהלוח נגמר
  for (let i = 0; i < 12; i++) {
    ({ s: s1, ph } = await waitTurn(gid, P, qm.id));
    if (!ph) break;
    await ph.press(slotOf(s1.mines, true));
  }
  for (let i = 0; i < 40 && (await host(gid)).stage === 'boom'; i++) await sleep(250);
  s = await host(gid);
  const surv = s.mines && s.mines.result ? s.mines.result.survivors : [];
  const pOf = (id) => s.players.find((p) => p.id === id);
  check('board over → chapter_end, all safe answers found', s.stage === 'chapter_end' && s.mines.totals.safe_found === 6, [s.stage, s.mines && s.mines.totals]);
  check('survivors: both alive players, 150 each (300 / 2)', surv.length === 2 && !surv.includes(frozen.id) && s.mines.result.share === 150, s.mines.result);
  check('all survivors are chapter winners (same win count), leaderboard by score', s.chapter.winners.length === 2 && surv.every((id) => s.chapter.winners.includes(id))
    && surv.every((id) => pOf(id).chapter_wins === 1) && pOf(frozen.id).chapter_wins === 0 && surv.includes(s.chapter.winner_id), [s.chapter.winners, s.chapter.winner_id]);
  check('frozen player: chapter score 0, survivors 150', pOf(frozen.id).chapter_score === 0 && surv.every((id) => pOf(id).chapter_score === 150), s.players);
  const sc2 = await screen(gid);
  check('screen after the end: board revealed', sc2.mines.board.filter(Boolean).every((c) => 'ok' in c) && sc2.mines.result.survivors.length === 2, sc2.mines);
  void first;
  await control(gid, 'end');
}

// שדה מוקשים באמצע פרק עם הדחות (דו־קרב בונוס): N המובילים משחקים, המנחה סוגרת – מי שבשדה שורד, והפרק ממשיך
async function liveDuel(chq) {
  const qm = (await api('POST', '/api/questions', mines({ text: 'שדה באמצע', players: 2, time_limit_sec: 5, pool: 100, turn_mode: 'random' }))).data;
  const boomQ = (await api('POST', '/api/questions', { text: 'בום', type: 'boom', target: 1234 })).data;
  const r = await api('POST', '/api/games', {
    name: 'דו־קרב', settings: { finalists: 2 },
    items: [{ question_id: chq.id, chapter: 1 }, { question_id: qm.id, chapter: 1 }, { question_id: boomQ.id, chapter: 1 }],
  });
  const gid = r.data.id;
  await control(gid, 'start');
  const P = await joinAll(gid, (await host(gid)).game.join_code, 3, '2');
  await control(gid, 'chapter');
  await control(gid, 'next');                       // שאלה אמריקאית
  for (const ph of P) await ph.send();
  await P[0].press(1); await P[1].press(1); await P[2].press(2);
  if ((await host(gid)).stage === 'open') await control(gid, 'close');   // כולם ענו – נסגרת לבד
  await control(gid, 'reveal');
  let s = await host(gid);
  const actives = s.players.filter((p) => p.status === 'active').map((p) => p.id);
  s = await control(gid, 'next');                   // שדה המוקשים
  check('duel: 2 contestants (top of chapter), random turns, not final', s.stage === 'boom' && s.mines.players.length === 2 && s.mines.mode === 'random'
    && s.mines.final === false && s.mines.players.every((id) => actives.includes(id)), s.mines);
  const { s: s1, ph } = await waitTurn(gid, P, qm.id);
  check('random mode: roulette before the turn', s1.mines.draw_from != null || s1.mines.eligible?.length === 1, s1.mines);
  await ph.press(slotOf(s1.mines, false));          // מוקש
  s = await control(gid, 'reveal');                 // המנחה סוגרת ("סגירה והכרעה"): מי שעוד בשדה – שורד
  const surv = s.mines.result.survivors;
  check('host close → boom_end, the one left survives with all the points', s.stage === 'boom_end' && surv.length === 1 && !surv.includes(ph.id)
    && s.mines.result.share === 100 && s.chapter.winners.length === 0, [s.stage, s.mines.result]);
  s = await control(gid, 'next');                   // הפרק ממשיך – מי שקפא חוזר לפרק
  check('after the duel: frozen player back in the chapter', s.players.find((p) => p.id === ph.id).status === 'active' && s.index === 2, s.players);
  await control(gid, 'end');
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
  console.log(`\n${results.length - failed}/${results.length} mines checks passed`);
  process.exit(failed ? 1 : 0);
})();
