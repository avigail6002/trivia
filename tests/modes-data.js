// שאלת מספר / מילה – הנתונים (docs/SPEC-modes.md סעיף 1): הגירה של השאלות הקבוצתיות הישנות (team_number / team_word →
// number / word, פריטים במשחקים → mode = 'team', settings.teams = true), אידמפוטנטיות, שמירה וטעינה של שאלות מספר / מילה,
// קלט ישן שמומר, שגיאות תקינות, ייבוא מקובץ ורשימות רעיונות.
// מסד זמני ופורט 3981 – לא נוגע במסד האמיתי. הפעלה: node tests/modes-data.js
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const { DatabaseSync } = require('node:sqlite');
const tz = require('../tz');

const ROOT = path.join(__dirname, '..');
const PORT = 3981;
const BASE = `http://127.0.0.1:${PORT}`;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'trivia-modes-data-'));
const DB_FILE = path.join(TMP, 't.db');
const ENV = {
  ...process.env, PORT: String(PORT), PASSWORD_POLICY: 'test', QUESTION_FLOW: 'off', DB_FILE, ADMIN_PASSWORD: 'pw', ADMIN_EMAIL: 'boss@test.local',
  SESSION_SECRET: 's', YEMOT_TOKEN: 'tok', PUBLIC_URL: 'http://app.test', NODE_ENV: 'test', PAYMENT_PROVIDER: 'mock', BREVO_API_KEY: '',
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, c, d) => { results.push({ name, ok: Boolean(c) }); console.log(`${c ? 'PASS' : 'FAIL'}  ${name}${c ? '' : '  →  ' + String(JSON.stringify(d)).slice(0, 700)}`); };

class Client {
  constructor() { this.cookie = ''; }
  async api(method, url, body, form = null) {
    const opts = { method, headers: { cookie: this.cookie } };
    if (form) opts.body = form;
    else if (body !== undefined) { opts.body = JSON.stringify(body); opts.headers['content-type'] = 'application/json'; }
    const res = await fetch(BASE + url, opts);
    const set = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
    if (set.length) this.cookie = set.map((c) => c.split(';')[0]).join('; ');
    const text = await res.text();
    try { return { status: res.status, data: JSON.parse(text) }; } catch { return { status: res.status, data: text }; }
  }
  get(u) { return this.api('GET', u); }
  post(u, b = {}) { return this.api('POST', u, b); }
  put(u, b = {}) { return this.api('PUT', u, b); }
  upload(u, text, name) {
    const fd = new FormData();
    fd.append('file', new Blob([text]), name);
    return this.api('POST', u, undefined, fd);
  }
}

// הפעלת db.js בתהליך נפרד (כמו הפעלת השרת) – יוצר את המבנה ומריץ את ההגירות
function runDb() {
  const r = spawnSync(process.execPath, ['-e', "require('./db')"], { cwd: ROOT, env: ENV, encoding: 'utf8' });
  if (r.status !== 0) throw new Error('db.js failed: ' + r.stderr);
  return r.stdout + r.stderr;
}
const open = () => { const c = new DatabaseSync(DB_FILE); tz.registerSql(c); return c; };
const backups = () => fs.readdirSync(TMP).filter((f) => f.startsWith('backup-')).length;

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

const OPT_NUM = JSON.stringify([{ range_min: 900, range_max: 1000, word: null, decoys: null, burn_sec: null, code: null, team_points: 150, hit_bonus: 0 }]);
const OPT_WORD = JSON.stringify([{ range_min: null, range_max: null, word: 'גחלת', decoys: 'שרמ', burn_sec: 13, code: '3175', team_points: 100, hit_bonus: 50 }]);

// ---------- 1. הגירה של מסד ישן ----------
function migration() {
  runDb();   // מסד חדש במבנה הנוכחי
  let c = open();
  check('fresh DB: game_questions.mode and idea_questions.mode exist',
    c.prepare('PRAGMA table_info(game_questions)').all().some((x) => x.name === 'mode')
    && c.prepare('PRAGMA table_info(idea_questions)').all().some((x) => x.name === 'mode'));
  // המבנה הישן: בלי עמודת האופן
  c.exec('ALTER TABLE game_questions DROP COLUMN mode');
  c.exec('ALTER TABLE idea_questions DROP COLUMN mode');
  const q = c.prepare(`INSERT INTO questions (id, text, type, options, time_limit_sec, answer_value, unit) VALUES (?, ?, ?, ?, ?, ?, ?)`);
  q.run(1, 'כמה שנים חי מתושלח?', 'team_number', OPT_NUM, 120, 969, 'שנים');
  q.run(2, 'נשארת לוחשת', 'team_word', OPT_WORD, 90, null, '');
  q.run(3, 'מה הבירה?', 'choice', JSON.stringify([{ text: 'ירושלים', percent: 100 }, { text: 'חיפה', percent: 0 }]), 15, null, '');
  q.run(4, 'כמה פסוקים?', 'number', '[]', 15, 5845, 'פסוקים');
  const g = c.prepare(`INSERT INTO games (id, name, join_code, settings) VALUES (?, ?, ?, ?)`);
  g.run(1, 'עם מספר קבוצתי', '1111', '{"exact_bonus":300}');
  g.run(2, 'בלי קבוצתי', '2222', '{}');
  g.run(3, 'הגדרות שבורות', '3333', 'not json');
  const gq = c.prepare(`INSERT INTO game_questions (game_id, question_id, position, chapter) VALUES (?, ?, ?, 1)`);
  gq.run(1, 1, 1); gq.run(1, 3, 2); gq.run(2, 3, 1); gq.run(2, 4, 2); gq.run(3, 2, 1);
  c.prepare(`INSERT INTO idea_packs (id, title, kind, settings) VALUES (1, 'משחק מוכן', 'game', '{"finalists":3}'), (2, 'רשימה', 'list', '{}')`).run();
  const iq = c.prepare(`INSERT INTO idea_questions (pack_id, text, type, options, time_limit_sec, answer_value, unit, sort) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
  iq.run(1, 'נשארת לוחשת', 'team_word', OPT_WORD, 90, null, '', 1);
  iq.run(1, 'מה הבירה?', 'choice', JSON.stringify([{ text: 'א', percent: 100 }, { text: 'ב', percent: 0 }]), 15, null, '', 2);
  iq.run(2, 'כמה פסוקים?', 'number', '[]', 15, 5845, 'פסוקים', 1);
  c.close();

  const before = backups();
  const log = runDb();
  c = open();
  const type = (id) => c.prepare('SELECT type FROM questions WHERE id = ?').get(id).type;
  check('migration: team_number → number, team_word → word, others untouched',
    type(1) === 'number' && type(2) === 'word' && type(3) === 'choice' && type(4) === 'number', [type(1), type(2), type(3), type(4)]);
  check('migration: options JSON untouched', c.prepare('SELECT options FROM questions WHERE id = 1').get().options === OPT_NUM
    && c.prepare('SELECT options FROM questions WHERE id = 2').get().options === OPT_WORD);
  const mode = (gid, qid) => c.prepare('SELECT mode FROM game_questions WHERE game_id = ? AND question_id = ?').get(gid, qid).mode;
  check('migration: items of the old team questions → mode team, others NULL',
    mode(1, 1) === 'team' && mode(3, 2) === 'team' && mode(1, 3) === null && mode(2, 3) === null && mode(2, 4) === null,
    [mode(1, 1), mode(3, 2), mode(1, 3), mode(2, 4)]);
  const set = (id) => c.prepare('SELECT settings FROM games WHERE id = ?').get(id).settings;
  check('migration: games with a team item → settings.teams = true (other settings kept)',
    JSON.parse(set(1)).teams === true && JSON.parse(set(1)).exact_bonus === 300 && JSON.parse(set(3)).teams === true && set(2) === '{}', [set(1), set(2), set(3)]);
  const ideas = c.prepare('SELECT pack_id, type, mode FROM idea_questions ORDER BY id').all().map((r) => ({ ...r }));
  check('migration: idea questions → word with mode team; others untouched',
    ideas[0].type === 'word' && ideas[0].mode === 'team' && ideas[1].mode === null && ideas[2].type === 'number' && ideas[2].mode === null, ideas);
  const pset = (id) => JSON.parse(c.prepare('SELECT settings FROM idea_packs WHERE id = ?').get(id).settings);
  check('migration: ready game with a team item → settings.teams; a list without – unchanged',
    pset(1).teams === true && pset(1).finalists === 3 && pset(2).teams === undefined, [pset(1), pset(2)]);
  check('migration: a backup was saved, and the conversion is logged', backups() > before && /הומרו/.test(log), log);
  const dump = () => JSON.stringify([
    c.prepare('SELECT id, type, options FROM questions ORDER BY id').all(),
    c.prepare('SELECT * FROM game_questions ORDER BY game_id, question_id').all(),
    c.prepare('SELECT id, settings FROM games ORDER BY id').all(),
    c.prepare('SELECT id, type, mode FROM idea_questions ORDER BY id').all(),
    c.prepare('SELECT id, settings FROM idea_packs ORDER BY id').all(),
  ]);
  const snap = dump();
  c.close();

  const n = backups();
  const log2 = runDb();
  c = open();
  check('second run: nothing changes, no new backup, nothing logged', dump() === snap && backups() === n && !/הומרו/.test(log2), log2);
  c.close();
}

// ---------- 2. השירותים (בתהליך הבדיקה) ----------
function services() {
  process.env.DB_FILE = DB_FILE;
  const { db, migrateModes } = require('../db');
  const Q = require('../services/questions');

  const n1 = Q.getQuestion(1);
  check('toQuestion number (migrated): options [], range fields, no team fields',
    n1.type === 'number' && n1.options.length === 0 && n1.range_min === 900 && n1.range_max === 1000 && n1.answer_value === 969
    && n1.unit === 'שנים' && n1.time_limit_sec === 120 && !('team_points' in n1) && !('burn_sec' in n1) && n1.word === null, n1);
  const w2 = Q.getQuestion(2);
  check('toQuestion word (migrated): options [], word / decoys / code / length',
    w2.type === 'word' && w2.options.length === 0 && w2.word === 'גחלת' && w2.decoys === 'שרמ' && w2.code === '3175' && w2.length === 4
    && w2.answer_value === null && w2.range_min === null && w2.scale === null, w2);
  check('toQuestion other types: number/word fields are null', Q.getQuestion(3).word === null && Q.getQuestion(3).length === null && Q.getQuestion(3).range_min === null);
  const row = { id: 9, text: 'x', type: 'team_word', options: OPT_WORD };
  check('toQuestion of an old-type row (archive) → the new type', Q.toQuestion(row).type === 'word' && Q.toQuestion(row).word === 'גחלת');

  check('legacyType', JSON.stringify([Q.legacyType('team_number'), Q.legacyType('team_word'), Q.legacyType('number'), Q.legacyType('choice')])
    === JSON.stringify([{ type: 'number', mode: 'team' }, { type: 'word', mode: 'team' }, { type: 'number', mode: null }, { type: 'choice', mode: null }]));
  check('modeOf', Q.modeOf('number', 'boom') === 'boom' && Q.modeOf('word', null) === 'individual' && Q.modeOf('word', 'xx') === 'individual'
    && Q.modeOf('choice', 'team') === null && Q.modeOf('boom', 'boom') === null);
  check('TYPES: word in, team types out', Q.TYPES.includes('word') && !Q.TYPES.includes('team_number') && !Q.TYPES.includes('team_word'));

  // עדכון שאלה שהגיעה מהשאלות הקבוצתיות: השדות הישנים ב-options נשמרים
  const { q, errors } = Q.validate({ ...w2, code: '', decoys: 'ס' });
  Q.updateQuestion(2, q);
  const stored = JSON.parse(db.prepare('SELECT options FROM questions WHERE id = 2').get().options)[0];
  check('update word: own fields replaced, old extra keys kept', !errors.length && stored.word === 'גחלת' && stored.decoys === 'ס' && stored.code === ''
    && stored.burn_sec === 13 && stored.team_points === 100, [errors, stored]);
  const { q: qn } = Q.validate({ ...n1, range_min: '', range_max: '' });
  Q.updateQuestion(1, qn);
  const n1b = Q.getQuestion(1);
  check('update number: range removed, extra keys stay hidden', n1b.range_min === null && n1b.range_max === null && n1b.options.length === 0
    && JSON.parse(db.prepare('SELECT options FROM questions WHERE id = 1').get().options)[0].team_points === 150, n1b);

  // שחזור מהארכיון: שורות בסוגים הישנים מומרות גם בתוך טרנזקציה (בלי גיבוי)
  db.prepare(`INSERT INTO questions (id, text, type, options, time_limit_sec, answer_value) VALUES (50, 'שוחזרה', 'team_number', '[]', 90, 7)`).run();
  db.prepare(`INSERT INTO games (id, name, join_code, settings) VALUES (50, 'שוחזר', '5050', '{}')`).run();
  db.prepare(`INSERT INTO game_questions (game_id, question_id, position, chapter) VALUES (50, 50, 1, 1)`).run();
  const nb = backups();
  db.exec('BEGIN');
  const n = migrateModes();
  db.exec('COMMIT');
  check('migrateModes inside a transaction: converts, marks, no backup', n === 1 && Q.getQuestion(50).type === 'number'
    && db.prepare('SELECT mode FROM game_questions WHERE game_id = 50').get().mode === 'team'
    && JSON.parse(db.prepare('SELECT settings FROM games WHERE id = 50').get().settings).teams === true && backups() === nb, n);
  check('migrateModes again → 0', migrateModes() === 0);
  db.prepare('DELETE FROM game_questions WHERE game_id = 50').run();
  db.prepare('DELETE FROM games WHERE id = 50').run();
  db.prepare('DELETE FROM questions WHERE id = 50').run();
  db.close();
}

// ---------- 3. דרך ה-API ----------
const WORD = (o = {}) => ({ text: 'נשארת לוחשת אחרי שהאש כבתה', type: 'word', word: 'גחלת', decoys: 'שרמ', code: '3175', ...o });
const NUM = (o = {}) => ({ text: 'כמה שנים חי מתושלח?', type: 'number', answer_value: 969, unit: 'שנים', ...o });

async function api() {
  const admin = new Client();
  const A = new Client();
  await admin.post('/api/login', { password: 'pw' });
  await A.post('/api/signup', { name: 'משפחת א', email: 'a@test.local', password: 'password1', accept: true });

  let r = await admin.get('/api/questions');
  const mig = r.data.items.find((x) => x.id === 2);
  check('the migrated questions are in the admin bank as word / number', mig?.type === 'word' && mig.word === 'גחלת'
    && r.data.items.find((x) => x.id === 1)?.type === 'number', r.data.items);

  r = await A.post('/api/questions', WORD());
  const w = r.data;
  check('create word', r.status === 201 && w.type === 'word' && w.word === 'גחלת' && w.decoys === 'שרמ' && w.code === '3175' && w.length === 4
    && w.options.length === 0 && w.answer_value === null && w.time_limit_sec === 15, r.data);
  r = await A.post('/api/questions', WORD({ text: 'באנגלית', word: 'hello', decoys: 'xz', code: '' }));
  check('create word in English → capitals', r.status === 201 && r.data.word === 'HELLO' && r.data.decoys === 'XZ' && r.data.length === 5, r.data);
  r = await A.put(`/api/questions/${w.id}`, WORD({ word: 'אש', decoys: '', code: '', time_limit_sec: 200 }));
  check('update word (time up to 300)', r.status === 200 && r.data.word === 'אש' && r.data.length === 2 && r.data.time_limit_sec === 200, r.data);
  r = await A.get('/api/questions?type=word');
  check('reload: list by type word', r.data.items.length === 2 && r.data.items.find((x) => x.id === w.id)?.word === 'אש', r.data.items);

  r = await A.post('/api/questions', NUM({ range_min: 900, range_max: 1000 }));
  const n = r.data;
  check('create number with a range hint', r.status === 201 && n.type === 'number' && n.range_min === 900 && n.range_max === 1000
    && n.options.length === 0 && n.scale === 'percent' && n.tolerance === 100 && n.word === null, r.data);
  r = await A.put(`/api/questions/${n.id}`, NUM({ range_min: '', range_max: '' }));
  check('update number: range removed', r.status === 200 && r.data.range_min === null && r.data.range_max === null, r.data);
  r = await A.post('/api/questions', NUM({ text: 'בלי טווח' }));
  check('create number without range', r.status === 201 && r.data.range_min === null && r.data.options.length === 0, r.data);

  // קלט ישן
  r = await A.post('/api/questions', { text: 'מספר קבוצתי ישן', type: 'team_number', answer_value: 500, range_min: 1, range_max: 1000, team_points: 300, hit_bonus: 0 });
  check('legacy team_number input → number (time 90, range kept)', r.status === 201 && r.data.type === 'number' && r.data.time_limit_sec === 90
    && r.data.range_min === 1 && r.data.range_max === 1000 && !('team_points' in r.data), r.data);
  r = await A.post('/api/questions', { text: 'מילה קבוצתית ישנה', type: 'team_word', word: 'מדחום', decoys: '', burn_sec: 0, code: '' });
  check('legacy team_word input → word', r.status === 201 && r.data.type === 'word' && r.data.word === 'מדחום' && r.data.length === 5 && !('burn_sec' in r.data), r.data);
  r = await A.get('/api/questions?type=team_word');
  check('legacy type filter → the new type', r.data.items.length === 3 && r.data.items.every((x) => x.type === 'word'), r.data.items);

  // שגיאות
  const bad = async (name, body, re) => {
    const x = await A.post('/api/questions', body);
    check(`invalid: ${name}`, x.status === 400 && re.test(x.data.error), x.data);
  };
  await bad('word missing', WORD({ word: '' }), /חסרה המילה/);
  await bad('word 7 letters', WORD({ word: 'אבגדהוז', decoys: '', code: '' }), /2 עד 6/);
  await bad('word 1 letter', WORD({ word: 'א', decoys: '', code: '' }), /2 עד 6/);
  await bad('word mixed Hebrew / English', WORD({ word: 'אבcd', decoys: '', code: '' }), /כולה בעברית או כולה באנגלית/);
  await bad('word with a digit', WORD({ word: 'אב1', decoys: '', code: '' }), /אותיות בלבד/);
  await bad('decoy that is in the word', WORD({ decoys: 'ג' }), /אות מסיחה/);
  await bad('bad code', WORD({ code: '12' }), /./);
  await bad('word without text', WORD({ text: '' }), /חסר נוסח השאלה/);
  await bad('word time 301', WORD({ time_limit_sec: 301 }), /300/);
  await bad('number range: only one value', NUM({ range_min: 900 }), /שני הערכים/);
  await bad('number range: min ≥ max', NUM({ range_min: 1000, range_max: 900 }), /קטן מהשני/);
  await bad('number range: not integers', NUM({ range_min: 1.5, range_max: 1000 }), /שלמים/);
  await bad('number range: answer outside', NUM({ range_min: 1, range_max: 100 }), /בתוך הטווח/);
  await bad('team types are not real types any more', { text: 'x', type: 'teamish' }, /שאלת מילה/);

  // עדכון מרוכז: זמן המענה חל גם על מספר / מילה
  r = await A.post('/api/questions/bulk', { ids: [w.id, n.id], set: { time_limit_sec: 40 } });
  const list = (await A.get('/api/questions')).data.items;
  check('bulk time on number / word: applied, nothing skipped', r.status === 200 && r.data.changed === 2 && r.data.skipped_boom === 0
    && list.find((x) => x.id === w.id).time_limit_sec === 40 && list.find((x) => x.id === n.id).time_limit_sec === 40, r.data);

  // ייבוא מקובץ: התבנית החדשה (31 עמודות) והישנה של השאלות הקבוצתיות (31) – העמודות של הטווח והמילה באותו מקום
  const line = (cells) => cells.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',');
  const rowOf = (fixed, extra = {}, len = 28) => {
    const out = [...fixed, ...Array(len - fixed.length).fill('')];
    for (const [i, v] of Object.entries(extra)) out[Number(i)] = v;
    return out;
  };
  const header = (await (await fetch(BASE + '/api/questions/template.csv', { headers: { cookie: A.cookie } })).text()).replace(/^\uFEFF/, '').split('\r\n')[0];
  check('template.csv header: 31 columns', header.split(',').length === 31, header);
  const csv = [
    header,
    line(rowOf(['ייבוא מילה', 'שאלת מילה', 'ייבוא', '30'], { 25: 'שלום', 26: '', 27: 'בג' })),
    line(rowOf(['ייבוא מספר', 'שאלת מספר', 'ייבוא', '20', '50', 'ק"מ'], { 23: '10', 24: '100' })),
    line(rowOf(['ייבוא מילה קבוצתית ישנה', 'מילה קבוצתית', 'ייבוא', '90'], { 25: 'גחלת', 26: '3175', 27: 'שרמ', 28: '13', 29: '100', 30: '50' }, 31)),
    line(rowOf(['ייבוא מספר קבוצתי ישן', 'מספר קבוצתי', 'ייבוא', '', '969', 'שנים'], { 23: '900', 24: '1000', 29: '100', 30: '50' }, 31)),
    line(rowOf(['ייבוא מילה שגויה', 'שאלת מילה', 'ייבוא', '30'], { 25: 'abcdefg' })),
  ].join('\r\n');
  r = await A.upload('/api/questions/import', '﻿' + csv, 'q.csv');
  check('import: word / number (+range) / legacy team rows; a bad word is an error', r.status === 200 && r.data.inserted === 4
    && r.data.errors.length === 1 && r.data.errors[0].line === 6, r.data);
  const imp = (await A.get('/api/questions?category=ייבוא')).data.items;
  const by = (t) => imp.find((x) => x.text === t) || {};
  check('import: stored as word / number with their fields', by('ייבוא מילה').type === 'word' && by('ייבוא מילה').word === 'שלום' && by('ייבוא מילה').decoys === 'בג'
    && by('ייבוא מספר').type === 'number' && by('ייבוא מספר').range_min === 10 && by('ייבוא מספר').range_max === 100
    && by('ייבוא מילה קבוצתית ישנה').type === 'word' && by('ייבוא מילה קבוצתית ישנה').code === '3175'
    && by('ייבוא מספר קבוצתי ישן').type === 'number' && by('ייבוא מספר קבוצתי ישן').time_limit_sec === 90 && by('ייבוא מספר קבוצתי ישן').range_min === 900, imp);

  // רשימות רעיונות / משחק מוכן: סוג קבוצתי ישן → word באופן team
  r = await admin.post('/api/admin/ideas', { title: 'משחק מוכן חדש', kind: 'game' });
  const pack = r.data;
  r = await admin.post(`/api/admin/ideas/${pack.id}/questions`, { question: { text: 'נשארת לוחשת', type: 'team_word', word: 'גחלת', decoys: 'שרמ', code: '3175' } });
  check('idea with a legacy team type → word, mode team', r.status === 201 && r.data.type === 'word' && r.data.mode === 'team' && r.data.word === 'גחלת', r.data);
  r = await admin.post(`/api/admin/ideas/${pack.id}/questions`, { question: NUM({ text: 'מספר בבום', range_min: '', range_max: '' }), mode: 'boom' });
  check('idea number with an explicit mode', r.status === 201 && r.data.mode === 'boom', r.data);
  r = await admin.post(`/api/admin/ideas/${pack.id}/questions`, { question: { text: 'אמריקאית', type: 'choice', options: [{ text: 'א', percent: 100 }, { text: 'ב', percent: 0 }] }, mode: 'team' });
  check('idea of another type: no mode', r.status === 201 && r.data.mode === null, r.data);
  r = await admin.get(`/api/admin/ideas/${pack.id}`);
  check('idea pack reload: types and modes', r.data.questions.map((x) => `${x.type}:${x.mode}`).join() === 'word:team,number:boom,choice:null', r.data.questions);
  r = await admin.get('/api/admin/ideas/1');
  check('migrated ready game: word item with mode team, settings.teams', r.data.questions[0].type === 'word' && r.data.questions[0].mode === 'team'
    && r.data.settings.teams === true, r.data);

  // משחק מוכן → משחק של הלקוח: האופן עובר לפריט ו-settings.teams נדלק (תלוי ב-services/game.js: saveGame מקבל items[].mode)
  await admin.put(`/api/admin/ideas/${pack.id}`, { active: true });
  r = await A.post(`/api/ideas/games/${pack.id}/take`);
  check('take a ready game with a team item', r.status === 201, r.data);
  if (r.status === 201) {
    const d = (await A.get(`/api/games/${r.data.id}`)).data;
    const modeOf = (it) => it.mode ?? it.question?.mode;
    check('[game.js] the new game: settings.teams, item modes kept', d.settings?.teams === true && modeOf(d.items[0]) === 'team' && modeOf(d.items[1]) === 'boom'
      && d.items[0].question.base === 'word', { settings: d.settings, items: d.items?.map((it) => ({ mode: it.mode, q: it.question?.type, base: it.question?.base, qmode: it.question?.mode })) });
  }

  // משחק → משחק מוכן: האופן של כל פריט נשמר (המשחק שהוגר – מספר באופן team)
  r = await admin.post('/api/admin/ideas/from-game', { game_id: 1 });
  check('pack from a migrated game', r.status === 200 || r.status === 201, r.data);
  if (r.data?.pack) {
    const qs = (await admin.get(`/api/admin/ideas/${r.data.pack.id}`)).data.questions;
    check('[game.js] pack from game: number item keeps mode team', qs[0]?.type === 'number' && qs[0]?.mode === 'team' && qs[1]?.type === 'choice' && qs[1]?.mode === null, qs);
  }
}

(async () => {
  try {
    migration();
    services();
    await startServer();
    await api();
  } catch (err) {
    check('no exception', false, err.stack);
  } finally {
    if (child) child.kill();
    const failed = results.filter((x) => !x.ok);
    if (failed.length && child) console.log('---- server log ----\n' + child.log.slice(-3000));
    console.log(`\n${results.length - failed.length}/${results.length} modes-data checks passed`);
    await sleep(300);
    try { fs.rmSync(TMP, { recursive: true, force: true }); } catch { /* קובץ נעול */ }
    process.exit(failed.length ? 1 : 0);
  }
})();
