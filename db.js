// חיבור למסד הנתונים: קובץ SQLite יחיד (data/trivia.db), באמצעות SQLite המובנה ב-Node.js
//
// המיגרציה אידמפוטנטית: טבלה שהמבנה שלה שונה מהמבנה הנוכחי (עמודות חסרות/מיותרות או אילוצי CHECK ישנים)
// נבנית מחדש (יצירה – העתקה – החלפת שם) בתוך טרנזקציה. לפני כל שינוי מבנה נשמר גיבוי data/backup-<זמן>.db
// אפשר להחליף את קובץ המסד במשתנה הסביבה DB_FILE (לבדיקות)
//
// v3 (docs/SPEC-v3.md סעיף 12): סוגי שאלות choice|number|poll|boom, הגדרות משחק ב-JSON, פרקים
// (chapters) ומצב שחקן בפרק (chapter_players). מנגנון ההקפאה והשאלה המפילה של v2 הוסרו.
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const DB_FILE = process.env.DB_FILE
  ? path.resolve(process.env.DB_FILE)
  : path.join(__dirname, 'data', 'trivia.db');
const DATA_DIR = path.dirname(DB_FILE);
const AVATAR_DIR = path.join(DATA_DIR, 'avatars');
const MEDIA_DIR = path.join(DATA_DIR, 'media');   // תמונות / וידאו / אודיו שמוצגים עם השאלות
fs.mkdirSync(AVATAR_DIR, { recursive: true });
fs.mkdirSync(MEDIA_DIR, { recursive: true });

const db = new DatabaseSync(DB_FILE);
db.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;');

// מבנה הטבלאות. name = שם הטבלה שנוצרת (בבנייה מחדש – שם זמני)
const SCHEMA = {
  questions: (name) => `CREATE TABLE IF NOT EXISTS ${name} (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    text           TEXT    NOT NULL,
    type           TEXT    NOT NULL DEFAULT 'choice',   -- choice | number | poll | boom
    options        TEXT    NOT NULL DEFAULT '[]',       -- JSON [{text, percent}], בסקר percent=null, במספרית/בום []
    category       TEXT    DEFAULT '',
    difficulty     INTEGER DEFAULT 2,
    time_limit_sec INTEGER DEFAULT 15,
    answer_value   REAL,                                -- מספרית: ערך האמת
    unit           TEXT    NOT NULL DEFAULT '',         -- מספרית: יחידה ("במיליונים")
    scale          TEXT    NOT NULL DEFAULT 'percent',  -- מספרית: percent | log | linear
    tolerance      REAL,                                -- percent: T (ברירת מחדל 100), log: K (10), linear: טווח
    ask_option     INTEGER NOT NULL DEFAULT 1,          -- סקר: על איזו תשובה שואלים "כמה אחוז בחרו"
    target         INTEGER,                             -- בום: המספר הסודי (NULL = הגרלה בפתיחה)
    target_prime   INTEGER NOT NULL DEFAULT 0,          -- בום: הגרלת ראשוני בלבד
    media          TEXT    NOT NULL DEFAULT '',         -- JSON [{file, kind: image|video|audio, mode: before|with|after, sec, caption}] – עד אחד לכל mode; ריק = אין
    created_at    TEXT    DEFAULT (datetime('now','localtime'))
  )`,
  players: (name) => `CREATE TABLE IF NOT EXISTS ${name} (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    phone        TEXT UNIQUE NOT NULL,
    name         TEXT NOT NULL,
    avatar_text  TEXT DEFAULT '',
    avatar_color TEXT DEFAULT '',
    avatar_file  TEXT,
    created_at   TEXT DEFAULT (datetime('now','localtime'))
  )`,
  games: (name) => `CREATE TABLE IF NOT EXISTS ${name} (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    name            TEXT NOT NULL,
    join_code       TEXT NOT NULL,
    status          TEXT NOT NULL DEFAULT 'draft',      -- draft | live | ended
    current_q_index INTEGER NOT NULL DEFAULT -1,
    q_state         TEXT NOT NULL DEFAULT 'idle',       -- השלב (stage), ראו SPEC-v3 סעיף 14.2
    q_opened_at     INTEGER,                            -- פתיחת השלב המתוזמן הנוכחי (מילישניות)
    settings        TEXT NOT NULL DEFAULT '{}',         -- JSON {eliminated_mode, exact_bonus, boom_bonus, boom_guess_sec, finalists}
    chapter_titles  TEXT NOT NULL DEFAULT '{}',         -- JSON {"1": "כותרת"}
    chapter_no      INTEGER NOT NULL DEFAULT 0,         -- הפרק הנוכחי (0 = עוד לא נפתח פרק)
    created_at      TEXT DEFAULT (datetime('now','localtime'))
  )`,
  game_questions: (name) => `CREATE TABLE IF NOT EXISTS ${name} (
    game_id      INTEGER NOT NULL REFERENCES games(id)     ON DELETE CASCADE,
    question_id  INTEGER NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
    position     INTEGER NOT NULL,                      -- 1..n
    chapter      INTEGER NOT NULL DEFAULT 1,            -- נגזר מהסדר: כל שאלת בום סוגרת פרק
    PRIMARY KEY (game_id, question_id)
  )`,
  game_players: (name) => `CREATE TABLE IF NOT EXISTS ${name} (
    game_id    INTEGER NOT NULL REFERENCES games(id)   ON DELETE CASCADE,
    player_id  INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    joined_at  TEXT DEFAULT (datetime('now','localtime')),
    PRIMARY KEY (game_id, player_id)
  )`,
  chapters: (name) => `CREATE TABLE IF NOT EXISTS ${name} (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    game_id      INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
    number       INTEGER NOT NULL,
    status       TEXT    NOT NULL DEFAULT 'live',       -- live | ended
    started_at   INTEGER,
    ended_at     INTEGER,
    winner_id    INTEGER REFERENCES players(id) ON DELETE SET NULL,
    winner_bonus REAL    NOT NULL DEFAULT 0,            -- בונוס הבום שקיבל המנצח (נכנס לטבלת הערב)
    boom_target  INTEGER,                               -- היעד שנקבע/הוגרל בפתיחת הבום
    UNIQUE (game_id, number)
  )`,
  chapter_players: (name) => `CREATE TABLE IF NOT EXISTS ${name} (
    chapter_id        INTEGER NOT NULL REFERENCES chapters(id) ON DELETE CASCADE,
    player_id         INTEGER NOT NULL REFERENCES players(id)  ON DELETE CASCADE,
    status            TEXT    NOT NULL DEFAULT 'active',  -- active | eliminated | gallery | spectator
    eliminated_at     INTEGER,                            -- מספר הפריט בפרק שבו הודח
    eliminated_reason TEXT,                               -- score | timeout | boom
    final_rank        INTEGER,
    boom_deadline     INTEGER,                            -- בום: עד מתי (מילישניות) צריך להגיע הניחוש הבא
    PRIMARY KEY (chapter_id, player_id)
  )`,
  answers: (name) => `CREATE TABLE IF NOT EXISTS ${name} (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    game_id     INTEGER NOT NULL REFERENCES games(id)     ON DELETE CASCADE,
    question_id INTEGER NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
    player_id   INTEGER NOT NULL REFERENCES players(id)   ON DELETE CASCADE,
    kind        TEXT    NOT NULL DEFAULT 'answer',      -- answer | vote | estimate | gallery | guess
    seq         INTEGER NOT NULL DEFAULT 0,             -- מספר הניחוש בבום (1..), אחרת 0
    digit       INTEGER,                                -- הספרה שהוקשה (אמריקאית / הצבעה)
    value       REAL,                                   -- המספר שהוקש (מספרית / הערכה / ניחוש)
    accuracy    REAL,                                   -- 0..1 (בבום: החום)
    points      REAL    NOT NULL DEFAULT 0,             -- ללא עיגול
    correct     INTEGER NOT NULL DEFAULT 0,             -- דיוק ≥ 0.9 (בבום: פגיעה מדויקת)
    ms          INTEGER NOT NULL DEFAULT 0,             -- זמן התגובה מפתיחת השלב
    created_at  TEXT DEFAULT (datetime('now','localtime')),
    UNIQUE (game_id, question_id, player_id, kind, seq)
  )`,
};
const TABLES = Object.keys(SCHEMA);

const columnsOf = (conn, table) => conn.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);

function backup() {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const file = path.join(DATA_DIR, `backup-${stamp}.db`);
  db.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`);
  console.log('גיבוי מסד הנתונים לפני מיגרציה:', file);
}

// ממיר שאלה במבנה הישן (opt1..opt4 + correct) לרשימת תשובות עם אחוזים
function oldOptions(row) {
  const options = [];
  for (let n = 1; n <= 4; n++) {
    const text = row['opt' + n];
    if (text != null && String(text).trim() !== '') {
      options.push({ text: String(text), percent: Number(row.correct) === n ? 100 : 0 });
    }
  }
  return JSON.stringify(options);
}

// הגדרות v3 מעמודות v2 (boom_bonus). ברירת המחדל הישנה (300) מוחלפת בברירת המחדל החדשה (500)
function settingsFromV2(row) {
  const s = { eliminated_mode: 'out', exact_bonus: 200, boom_bonus: 500, boom_guess_sec: 10, finalists: 2 };
  const bonus = Number(row.boom_bonus);
  if (Number.isInteger(bonus) && bonus >= 0 && bonus !== 300) s.boom_bonus = bonus;
  return JSON.stringify(s);
}

function rebuild(table) {
  const tmp = table + '__new';
  db.exec(`DROP TABLE IF EXISTS ${tmp}`);
  db.exec(SCHEMA[table](tmp));
  const oldCols = columnsOf(db, table);
  const common = columnsOf(db, tmp).filter((c) => oldCols.includes(c));

  if (table === 'questions' && oldCols.includes('opt1') && !oldCols.includes('options')) {
    const insert = db.prepare(`INSERT INTO ${tmp}
      (id, text, type, options, category, difficulty, time_limit_sec, created_at)
      VALUES (?, ?, 'choice', ?, ?, ?, ?, ?)`);
    for (const r of db.prepare('SELECT * FROM questions').all()) {
      insert.run(r.id, r.text, oldOptions(r), r.category ?? '', r.difficulty ?? 2, r.time_limit_sec ?? 20,
        r.created_at ?? null);
    }
  } else {
    const cols = common.join(', ');
    db.exec(`INSERT INTO ${tmp} (${cols}) SELECT ${cols} FROM ${table}`);
  }

  if (table === 'questions') {
    // v2: scored → choice (האפשרויות והאחוזים נשמרים)
    db.exec(`UPDATE ${tmp} SET type = 'choice' WHERE type IS NULL OR type NOT IN ('choice','number','poll','boom')`);
  }
  if (table === 'games' && !oldCols.includes('settings')) {
    const set = db.prepare(`UPDATE ${tmp} SET settings = ? WHERE id = ?`);
    for (const r of db.prepare(`SELECT * FROM ${table}`).all()) set.run(settingsFromV2(r), r.id);
    // משחק פעיל במבנה הישן: אין לו פרקים במבנה החדש – חוזר ללובי (התשובות נשמרות)
    db.exec(`UPDATE ${tmp} SET current_q_index = -1, q_state = 'idle', q_opened_at = NULL, chapter_no = 0
      WHERE status = 'live'`);
  }
  if (table === 'answers') {
    if (oldCols.includes('percent')) {
      db.exec(`UPDATE ${tmp} SET accuracy = (SELECT o.percent / 100.0 FROM ${table} o WHERE o.id = ${tmp}.id)`);
    } else if (oldCols.includes('is_correct') && !oldCols.includes('accuracy')) {
      db.exec(`UPDATE ${tmp} SET accuracy = (SELECT CASE WHEN o.is_correct = 1 THEN 1.0 ELSE 0.0 END
        FROM ${table} o WHERE o.id = ${tmp}.id)`);
    }
    if (oldCols.includes('is_correct') && !oldCols.includes('correct')) {
      db.exec(`UPDATE ${tmp} SET correct = (SELECT o.is_correct FROM ${table} o WHERE o.id = ${tmp}.id)`);
    }
    if (oldCols.includes('response_ms') && !oldCols.includes('ms')) {
      db.exec(`UPDATE ${tmp} SET ms = (SELECT o.response_ms FROM ${table} o WHERE o.id = ${tmp}.id)`);
    }
  }
  db.exec(`DROP TABLE ${table}`);
  db.exec(`ALTER TABLE ${tmp} RENAME TO ${table}`);
}

function migrate() {
  // המבנה הצפוי, לפי יצירה במסד זמני בזיכרון
  const mem = new DatabaseSync(':memory:');
  for (const t of TABLES) mem.exec(SCHEMA[t](t));

  const master = new Map(db.prepare(`SELECT name, sql FROM sqlite_master WHERE type = 'table'`).all()
    .map((r) => [r.name, r.sql || '']));
  const plan = TABLES.filter((t) => {
    if (!master.has(t)) return false;
    const have = columnsOf(db, t);
    const want = columnsOf(mem, t);
    return /\bCHECK\b/i.test(master.get(t))
      || want.some((c) => !have.includes(c))
      || have.some((c) => !want.includes(c));
  });
  // מסד ישן מ-v2 (שאלות scored) – גם בלי שינוי מבנה
  const legacyTypes = master.has('questions') && columnsOf(db, 'questions').includes('type')
    && db.prepare(`SELECT 1 FROM questions WHERE type = 'scored' LIMIT 1`).get();
  mem.close();

  if (plan.length || legacyTypes) {
    backup();
    db.exec('PRAGMA foreign_keys = OFF');
    db.exec('BEGIN IMMEDIATE');
    try {
      for (const t of plan) rebuild(t);
      if (legacyTypes && !plan.includes('questions')) db.exec(`UPDATE questions SET type = 'choice' WHERE type = 'scored'`);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      db.exec('PRAGMA foreign_keys = ON');
      throw err;
    }
    const broken = db.prepare('PRAGMA foreign_key_check').all();
    if (broken.length) console.warn('אזהרה: נמצאו רשומות יתומות אחרי המיגרציה', broken.length);
    console.log('מסד הנתונים עודכן למבנה החדש:', plan.join(', ') || 'questions');
  }
  for (const t of TABLES) db.exec(SCHEMA[t](t));
  db.exec('PRAGMA foreign_keys = ON');
}

migrate();
// אינדקס לחישובי ניקוד לפי שחקן (סכום הנקודות של כל שחקן בערב, דף השחקנים) – ביצועים בלבד, לא משנה תוצאות
db.exec('CREATE INDEX IF NOT EXISTS idx_answers_player_game ON answers (player_id, game_id)');

module.exports = { db, DB_FILE, DATA_DIR, AVATAR_DIR, MEDIA_DIR };
