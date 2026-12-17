// בדיקת מיגרציה: יוצר מסדים זמניים במבנים ישנים, מריץ עליהם את db.js החדש בתהליך נפרד (DB_FILE),
// ובודק שהשאלות, המשחקים והתשובות הומרו ל-v3. לא נוגע ב-data/trivia.db
//   1. מבנה v1 (שאלות opt1..opt4 + correct)
//   2. מבנה v2 (scored/poll, reveal_mode/boom_bonus/freeze_below, הקפאה, kind=bet)
// הפעלה: node tests/migration.js [נתיב ל-db.js]
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { DatabaseSync } = require('node:sqlite');

const DB_JS = path.resolve(process.argv[2] || path.join(__dirname, '..', 'db.js'));

const V1_SCHEMA = `
CREATE TABLE questions (
  id INTEGER PRIMARY KEY AUTOINCREMENT, text TEXT NOT NULL,
  opt1 TEXT NOT NULL, opt2 TEXT NOT NULL, opt3 TEXT NOT NULL, opt4 TEXT NOT NULL,
  correct INTEGER NOT NULL CHECK (correct BETWEEN 1 AND 4),
  category TEXT DEFAULT '', difficulty INTEGER DEFAULT 2 CHECK (difficulty BETWEEN 1 AND 3),
  time_limit_sec INTEGER DEFAULT 20, created_at TEXT DEFAULT (datetime('now','localtime')));
CREATE TABLE players (id INTEGER PRIMARY KEY AUTOINCREMENT, phone TEXT UNIQUE NOT NULL, name TEXT NOT NULL,
  created_at TEXT DEFAULT (datetime('now','localtime')));
CREATE TABLE games (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, join_code TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','live','ended')),
  current_q_index INTEGER NOT NULL DEFAULT -1,
  q_state TEXT NOT NULL DEFAULT 'idle' CHECK (q_state IN ('idle','open','closed','revealed')),
  q_opened_at INTEGER, created_at TEXT DEFAULT (datetime('now','localtime')));
CREATE TABLE game_questions (game_id INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  question_id INTEGER NOT NULL REFERENCES questions(id) ON DELETE CASCADE, position INTEGER NOT NULL,
  PRIMARY KEY (game_id, question_id));
CREATE TABLE game_players (game_id INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  joined_at TEXT DEFAULT (datetime('now','localtime')), PRIMARY KEY (game_id, player_id));
CREATE TABLE answers (id INTEGER PRIMARY KEY AUTOINCREMENT,
  game_id INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  question_id INTEGER NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
  player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  digit INTEGER NOT NULL, is_correct INTEGER NOT NULL, response_ms INTEGER NOT NULL,
  points INTEGER NOT NULL DEFAULT 0, created_at TEXT DEFAULT (datetime('now','localtime')),
  UNIQUE (game_id, question_id, player_id));`;

// המבנה של v2 – הועתק מ-db.js לפני גרסה 3
const V2_SCHEMA = `
CREATE TABLE questions (id INTEGER PRIMARY KEY AUTOINCREMENT, text TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'scored', options TEXT NOT NULL DEFAULT '[]', category TEXT DEFAULT '',
  difficulty INTEGER DEFAULT 2, time_limit_sec INTEGER DEFAULT 20, created_at TEXT DEFAULT (datetime('now','localtime')));
CREATE TABLE players (id INTEGER PRIMARY KEY AUTOINCREMENT, phone TEXT UNIQUE NOT NULL, name TEXT NOT NULL,
  avatar_text TEXT DEFAULT '', avatar_color TEXT DEFAULT '', avatar_file TEXT, created_at TEXT DEFAULT (datetime('now','localtime')));
CREATE TABLE games (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, join_code TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft', current_q_index INTEGER NOT NULL DEFAULT -1, q_state TEXT NOT NULL DEFAULT 'idle',
  q_opened_at INTEGER, reveal_mode TEXT NOT NULL DEFAULT 'on_reveal', boom_bonus INTEGER NOT NULL DEFAULT 300,
  freeze_below INTEGER NOT NULL DEFAULT 20, chapter_titles TEXT NOT NULL DEFAULT '{}',
  created_at TEXT DEFAULT (datetime('now','localtime')));
CREATE TABLE game_questions (game_id INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  question_id INTEGER NOT NULL REFERENCES questions(id) ON DELETE CASCADE, position INTEGER NOT NULL,
  mode TEXT NOT NULL DEFAULT 'normal', chapter INTEGER NOT NULL DEFAULT 1, freeze_for INTEGER NOT NULL DEFAULT 1,
  ko_threshold INTEGER NOT NULL DEFAULT 70, PRIMARY KEY (game_id, question_id));
CREATE TABLE game_players (game_id INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE, joined_at TEXT DEFAULT (datetime('now','localtime')),
  frozen_until_pos INTEGER, streak INTEGER NOT NULL DEFAULT 0, frozen_at_pos INTEGER, thawed_at_pos INTEGER,
  PRIMARY KEY (game_id, player_id));
CREATE TABLE answers (id INTEGER PRIMARY KEY AUTOINCREMENT,
  game_id INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  question_id INTEGER NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
  player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  kind TEXT NOT NULL DEFAULT 'answer', digit INTEGER, percent INTEGER, is_correct INTEGER NOT NULL DEFAULT 0,
  response_ms INTEGER NOT NULL DEFAULT 0, points INTEGER NOT NULL DEFAULT 0, created_at TEXT DEFAULT (datetime('now','localtime')),
  UNIQUE (game_id, question_id, player_id, kind));`;

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'trivia-mig-'));
let failed = false;

const migrate = (file) => execFileSync(process.execPath, ['-e', `require(${JSON.stringify(DB_JS)})`],
  { env: { ...process.env, DB_FILE: file }, encoding: 'utf8' });
const backupsIn = (d) => fs.readdirSync(d).filter((f) => /^backup-.*\.db$/.test(f));
const V3_TABLES = ['questions', 'players', 'games', 'game_questions', 'game_players', 'chapters', 'chapter_players', 'answers'];

function checkCommon(db) {
  for (const t of V3_TABLES) assert.ok(db.prepare(`SELECT name FROM sqlite_master WHERE name = ?`).get(t), `טבלה ${t} קיימת`);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM pragma_foreign_key_check').get().n, 0);
  const cols = (t) => db.prepare(`PRAGMA table_info(${t})`).all().map((c) => c.name);
  assert.ok(!cols('game_players').includes('frozen_until_pos'), 'עמודות ההקפאה הוסרו');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM game_questions WHERE mode IS NOT NULL').get().n, 0, 'מצב פריט ישן (knockout) אופס');
  assert.ok(!cols('games').includes('reveal_mode') && !cols('games').includes('freeze_below'), 'הגדרות v2 הוסרו');
  assert.ok(cols('answers').includes('seq') && cols('answers').includes('accuracy'));
}

try {
  // ---------- 1. v1 ----------
  const f1 = path.join(dir, 'v1', 'old.db');
  fs.mkdirSync(path.dirname(f1));
  let old = new DatabaseSync(f1);
  old.exec(V1_SCHEMA);
  old.exec(`
    INSERT INTO questions (text, opt1, opt2, opt3, opt4, correct, category) VALUES
      ('כמה ספרים יש בתנ"ך?', '22', '24', '39', '18', 2, 'תנ"ך'),
      ('מי היה המלך הראשון של ישראל?', 'דוד', 'שלמה', 'שאול', 'רחבעם', 3, 'תנ"ך');
    INSERT INTO players (phone, name) VALUES ('0501234567', 'משה');
    INSERT INTO games (name, join_code, status, current_q_index, q_state) VALUES ('ישן', '1234', 'ended', 1, 'revealed');
    INSERT INTO game_questions VALUES (1, 1, 1), (1, 2, 2);
    INSERT INTO game_players (game_id, player_id) VALUES (1, 1);
    INSERT INTO answers (game_id, question_id, player_id, digit, is_correct, response_ms, points)
      VALUES (1, 1, 1, 2, 1, 3000, 140), (1, 2, 1, 1, 0, 5000, 0);`);
  old.close();
  const v1out = migrate(f1);
  const v1out2 = migrate(f1);
  assert.equal(backupsIn(path.dirname(f1)).length, 1, 'v1: נוצר גיבוי אחד בדיוק');
  assert.ok(!/עודכן/.test(v1out2), 'v1: הרצה שנייה לא משנה מבנה');
  let db = new DatabaseSync(f1);
  checkCommon(db);
  let qs = db.prepare('SELECT * FROM questions ORDER BY id').all();
  assert.equal(qs.length, 2);
  assert.equal(qs[0].type, 'choice');
  assert.deepEqual(JSON.parse(qs[0].options), [
    { text: '22', percent: 0 }, { text: '24', percent: 100 }, { text: '39', percent: 0 }, { text: '18', percent: 0 }]);
  assert.equal(qs[0].scale, 'percent');
  let g = db.prepare('SELECT * FROM games').get();
  assert.equal(JSON.parse(g.settings || '{}').boom_bonus ?? 500, 500);
  let ans = db.prepare('SELECT * FROM answers ORDER BY id').all();
  assert.equal(ans.length, 2);
  assert.equal(ans[0].kind, 'answer');
  assert.equal(ans[0].accuracy, 1);
  assert.equal(ans[0].correct, 1);
  assert.equal(ans[0].ms, 3000);
  assert.equal(ans[0].points, 140);
  assert.equal(ans[1].accuracy, 0);
  assert.equal(ans[0].seq, 0);
  db.close();

  // ---------- 2. v2 ----------
  const f2 = path.join(dir, 'v2', 'old.db');
  fs.mkdirSync(path.dirname(f2));
  old = new DatabaseSync(f2);
  old.exec(V2_SCHEMA);
  old.exec(`
    INSERT INTO questions (text, type, options) VALUES
      ('כמה ספרים יש בתנ"ך?', 'scored', '[{"text":"22","percent":80},{"text":"24","percent":100}]'),
      ('איזה מאכל?', 'poll', '[{"text":"חמין","percent":null},{"text":"קוגל","percent":null}]'),
      ('שאלה שלישית', 'scored', '[{"text":"א","percent":100},{"text":"ב","percent":0}]');
    INSERT INTO players (phone, name, avatar_color) VALUES ('0501234567', 'משה', '#123456'), ('0507654321', 'אהרן', '');
    INSERT INTO games (name, join_code, status, current_q_index, q_state, q_opened_at, boom_bonus, freeze_below)
      VALUES ('פעיל', '9316', 'live', 1, 'closed', 1796567254974, 300, 20),
             ('נגמר', '1111', 'ended', 2, 'revealed', NULL, 450, 0);
    INSERT INTO game_questions VALUES (1, 1, 1, 'normal', 1, 1, 70), (1, 3, 2, 'boom', 1, 1, 70), (2, 2, 1, 'poll', 1, 1, 70);
    INSERT INTO game_players (game_id, player_id, frozen_until_pos, streak) VALUES (1, 1, 3, 2), (1, 2, NULL, 0);
    INSERT INTO answers (game_id, question_id, player_id, kind, digit, percent, is_correct, response_ms, points)
      VALUES (1, 1, 1, 'answer', 1, 80, 0, 6172, 135), (2, 2, 1, 'vote', 2, NULL, 0, 1000, 0),
             (2, 2, 1, 'bet', 2, NULL, 1, 2000, 140);`);
  old.close();
  const v2out = migrate(f2);
  const v2out2 = migrate(f2);
  assert.equal(backupsIn(path.dirname(f2)).length, 1, 'v2: נוצר גיבוי אחד בדיוק');
  assert.ok(/עודכן/.test(v2out), 'v2: המבנה עודכן');
  assert.ok(!/עודכן/.test(v2out2), 'v2: הרצה שנייה לא משנה מבנה');
  db = new DatabaseSync(f2);
  checkCommon(db);
  qs = db.prepare('SELECT * FROM questions ORDER BY id').all();
  assert.deepEqual(qs.map((q) => q.type), ['choice', 'poll', 'choice']);
  assert.deepEqual(JSON.parse(qs[0].options), [{ text: '22', percent: 80 }, { text: '24', percent: 100 }]);
  const games = db.prepare('SELECT * FROM games ORDER BY id').all();
  const s1 = JSON.parse(games[0].settings);
  assert.deepEqual(s1, { eliminated_mode: 'out', exact_bonus: 200, boom_bonus: 500, boom_guess_sec: 10, finalists: 2 });
  assert.equal(JSON.parse(games[1].settings).boom_bonus, 450, 'בונוס בום שהוגדר נשמר');
  assert.equal(games[0].q_state, 'idle', 'משחק פעיל חוזר ללובי');
  assert.equal(games[0].current_q_index, -1);
  assert.equal(games[0].chapter_no, 0);
  assert.equal(games[1].q_state, 'revealed', 'משחק שהסתיים לא משתנה');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM game_questions').get().n, 3);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM game_players').get().n, 2);
  ans = db.prepare('SELECT * FROM answers ORDER BY id').all();
  assert.equal(ans.length, 3);
  assert.equal(ans[0].accuracy, 0.8);
  assert.equal(ans[0].ms, 6172);
  assert.equal(ans[0].points, 135);
  assert.equal(ans[1].kind, 'vote');
  assert.equal(ans[1].digit, 2);
  assert.equal(ans[2].correct, 1);
  assert.equal(db.prepare('SELECT avatar_color FROM players WHERE id = 1').get().avatar_color, '#123456');
  db.close();

  console.log('PASS migration: v1 + v2 schemas converted to v3 (questions, settings, answers), idempotent, 1 backup each');
  if (v2out.trim()) console.log(v2out.trim().split('\n').map((l) => '  | ' + l).join('\n'));
  if (v1out.trim() && process.env.VERBOSE) console.log(v1out);
} catch (err) {
  failed = true;
  console.error('FAIL migration:', err.message);
} finally {
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* קובץ נעול */ }
}
process.exit(failed ? 1 : 0);
