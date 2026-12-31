// חיבור למסד הנתונים: קובץ SQLite יחיד (data/trivia.db), באמצעות SQLite המובנה ב-Node.js
//
// המיגרציה אידמפוטנטית: טבלה שהמבנה שלה שונה מהמבנה הנוכחי (עמודות חסרות/מיותרות או אילוצי CHECK ישנים)
// נבנית מחדש (יצירה – העתקה – החלפת שם) בתוך טרנזקציה. לפני כל שינוי מבנה נשמר גיבוי data/backup-<זמן>.db
// אפשר להחליף את קובץ המסד במשתנה הסביבה DB_FILE (לבדיקות)
//
// v3 (docs/SPEC-v3.md סעיף 12): סוגי שאלות choice|number|poll|boom, הגדרות משחק ב-JSON, פרקים
// (chapters) ומצב שחקן בפרק (chapter_players). מנגנון ההקפאה והשאלה המפילה של v2 הוסרו.
// v4 (docs/SPEC-modes.md): סוג word, אופן לכל פריט במשחק (game_questions.mode), והמרת השאלות הקבוצתיות (migrateModes)
//
// זמנים: שעון ישראל, דרך הפונקציה il_now() שנרשמת בכל חיבור (tz.js) – לא לפי השעון של השרת
const tz = require('./tz');
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const DB_FILE = process.env.DB_FILE
  ? path.resolve(process.env.DB_FILE)
  : path.join(__dirname, 'data', 'trivia.db');
const DATA_DIR = path.dirname(DB_FILE);
const AVATAR_DIR = path.join(DATA_DIR, 'avatars');
const MEDIA_DIR = path.join(DATA_DIR, 'media');   // תמונות / וידאו / אודיו שמוצגים עם השאלות
const RECEIPT_DIR = path.join(DATA_DIR, 'receipts');   // אסמכתאות של תשלומים ידניים (נגישות רק למנהלת)
const BRAND_DIR = path.join(DATA_DIR, 'brand');         // קבצים שהמנהלת מעלה לתצוגה ציבורית (לוגו המיילים)
fs.mkdirSync(AVATAR_DIR, { recursive: true });
fs.mkdirSync(MEDIA_DIR, { recursive: true });
fs.mkdirSync(RECEIPT_DIR, { recursive: true });
fs.mkdirSync(BRAND_DIR, { recursive: true });
const TICKET_DIR = path.join(DATA_DIR, 'ticket-files');  // קבצים שצורפו לפניות (נגישים רק לבעל הפנייה ולמנהלת)
fs.mkdirSync(TICKET_DIR, { recursive: true });
const BLOG_DIR = path.join(DATA_DIR, 'blog-images');     // תמונות השער של מאמרי הבלוג שהמנהלת מעלה (ציבוריות: ‎/blog-images)
fs.mkdirSync(BLOG_DIR, { recursive: true });

const db = new DatabaseSync(DB_FILE);
tz.registerSql(db);
// synchronous=NORMAL: ההמלצה של SQLite למצב WAL. בלי סנכרון לדיסק בכל שינוי (בדיסק רשת כמו ב-Railway זה יקר),
// בלי סיכון להשחתה, וקריסה של השרת לא מאבדת כלום – רק נפילת חשמל של המכונה עצמה עלולה לאבד את השבריר האחרון
db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 5000;');

// מטמון של שאילתות מוכנות: הקוד קורא ל-db.prepare(...) בכל בקשה, וההכנה עצמה היא כ-7% מזמן המעבד בעומס.
// אותו טקסט SQL → אותה שאילתה מוכנה (בטוח: בלי iterate ובלי הגדרות לשאילתה). מוגבל בגודל, בגלל שאילתות שנבנות דינמית
const rawPrepare = db.prepare.bind(db);
const prepared = new Map();
db.prepare = (sql) => {
  let st = prepared.get(sql);
  if (!st) {
    if (prepared.size >= 1000) prepared.clear();
    st = rawPrepare(sql);
    prepared.set(sql, st);
  }
  return st;
};

// מבנה הטבלאות. name = שם הטבלה שנוצרת (בבנייה מחדש – שם זמני)
const SCHEMA = {
  questions: (name) => `CREATE TABLE IF NOT EXISTS ${name} (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    text           TEXT    NOT NULL,
    type           TEXT    NOT NULL DEFAULT 'choice',   -- choice | number | word | poll | boom | mines (team_number / team_word ישנים – מומרים ל-number / word, migrateModes)
    options        TEXT    NOT NULL DEFAULT '[]',       -- JSON [{text, percent}], בסקר percent=null, בבום [], בשדה מוקשים [{text, ok, why}],
                                                        -- במספר [] או [{range_min, range_max}] (טווח לרמז), במילה [{word, decoys, code}] (אולי עם שדות ישנים – לא מוחקים)
    category       TEXT    DEFAULT '',
    difficulty     INTEGER DEFAULT 2,
    time_limit_sec INTEGER DEFAULT 15,
    answer_value   REAL,                                -- מספר: ערך האמת (באופן בום – המספר הסודי) · מילה: NULL
    unit           TEXT    NOT NULL DEFAULT '',         -- מספר: יחידה ("במיליונים")
    scale          TEXT    NOT NULL DEFAULT 'percent',  -- מספרית: percent | log | linear
    tolerance      REAL,                                -- percent: T (ברירת מחדל 100), log: K (10), linear: טווח
    ask_option     INTEGER NOT NULL DEFAULT 1,          -- סקר: על איזו תשובה שואלים "כמה אחוז בחרו" · שדה מוקשים: מספר המתמודדים
    target         INTEGER,                             -- בום: המספר הסודי (NULL = הגרלה בפתיחה) · שדה מוקשים: הנקודות לחלוקה
    target_prime   INTEGER NOT NULL DEFAULT 0,          -- בום: הגרלת ראשוני בלבד · שדה מוקשים: 1 = הגרלה בכל תור (0 = לפי הסדר)
    show_sec       INTEGER,                             -- כמה שניות השאלה מוצגת לפני האפשרויות / המענה (NULL = לפי המשחק / ברירת המחדל)
    options_sec    INTEGER,                             -- כמה שניות האפשרויות מוצגות לפני המענה (NULL = כנ"ל)
    needs_edit     INTEGER NOT NULL DEFAULT 0,          -- 1 = שאלה אישית: הלקוח צריך להשלים תשובה לפני שמשחקים (נמחק בשמירה שלו)
    media          TEXT    NOT NULL DEFAULT '',         -- JSON [{file, kind: image|video|audio, mode: before|with|after, sec, caption}] – עד אחד לכל mode; ריק = אין
    owner_id       INTEGER,                             -- החשבון שהשאלה שייכת למאגר שלו
    created_at    TEXT    DEFAULT (il_now()),
    history_of     INTEGER                              -- העתק שמור: השאלה כפי ששוחקה, לפני ששינו לה במאגר את הסוג (המזהה של השאלה במאגר).
                                                        -- המשחקים ששיחקו אותה מפנים אליו (services/questions.js – keepPlayed). לא מוצג במאגר. NULL = שאלה במאגר
  )`,
  players: (name) => `CREATE TABLE IF NOT EXISTS ${name} (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    phone        TEXT UNIQUE NOT NULL,
    name         TEXT NOT NULL,
    avatar_text  TEXT DEFAULT '',
    avatar_color TEXT DEFAULT '',
    avatar_file  TEXT,
    created_at   TEXT DEFAULT (il_now())
  )`,
  games: (name) => `CREATE TABLE IF NOT EXISTS ${name} (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    name            TEXT NOT NULL,
    join_code       TEXT NOT NULL,
    status          TEXT NOT NULL DEFAULT 'draft',      -- draft | live | ended
    current_q_index INTEGER NOT NULL DEFAULT -1,
    q_state         TEXT NOT NULL DEFAULT 'idle',       -- השלב (stage), ראו SPEC-v3 סעיף 14.2
    q_opened_at     INTEGER,                            -- פתיחת השלב המתוזמן הנוכחי (מילישניות)
    settings        TEXT NOT NULL DEFAULT '{}',         -- JSON {eliminated_mode, exact_bonus, boom_bonus, boom_guess_sec, finalists, teams}
    chapter_titles  TEXT NOT NULL DEFAULT '{}',         -- JSON {"1": "כותרת"}
    chapter_no      INTEGER NOT NULL DEFAULT 0,         -- הפרק הנוכחי (0 = עוד לא נפתח פרק)
    owner_id        INTEGER,                            -- החשבון שיצר את המשחק
    screen_key      TEXT NOT NULL DEFAULT (lower(hex(randomblob(12)))),  -- מפתח למסך ההקרנה (?k=)
    max_players     INTEGER,                            -- מגבלת משתתפים (NULL = ללא מגבלה)
    plan            TEXT NOT NULL DEFAULT '',           -- '' | trial | event | subscription
    purchase_id     INTEGER,                            -- הרכישה שמכסה את המשחק
    created_at      TEXT DEFAULT (il_now()),
    touched_at      TEXT DEFAULT (il_now()),            -- פעולה אחרונה של המנחה (עריכה / שינוי מצב / פתיחת הלובי) – לזיהוי משחקים נטושים
    pack_id         INTEGER,                            -- נוצר מהמשחק המוכן הזה (idea_packs)
    free_players    INTEGER NOT NULL DEFAULT 0,         -- משחק מוכן שהתקבל בחינם: עד כמה משתתפים (0 = לפי החבילה)
    team_state      TEXT                                -- שאלות קבוצתיות: JSON {v, rounds: {index: תוצאה}, cur: הסבב (services/teams.js), drawn_at, show}
  )`,
  game_questions: (name) => `CREATE TABLE IF NOT EXISTS ${name} (
    game_id      INTEGER NOT NULL REFERENCES games(id)     ON DELETE CASCADE,
    question_id  INTEGER NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
    position     INTEGER NOT NULL,                      -- 1..n
    chapter      INTEGER NOT NULL DEFAULT 1,            -- נגזר מהסדר: כל שאלת בום סוגרת פרק
    mode         TEXT,                                  -- שאלת מספר / מילה: boom | individual | team (NULL = ברירת המחדל – individual). docs/SPEC-modes.md
    PRIMARY KEY (game_id, question_id)
  )`,
  game_players: (name) => `CREATE TABLE IF NOT EXISTS ${name} (
    game_id    INTEGER NOT NULL REFERENCES games(id)   ON DELETE CASCADE,
    player_id  INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    joined_at  TEXT DEFAULT (il_now()),
    PRIMARY KEY (game_id, player_id)
  )`,
  // שחקנים שנרשמו למשחק מראש (services/roster.js). מי שהתקשר והצטרף נמצא ב-game_players
  game_invites: (name) => `CREATE TABLE IF NOT EXISTS ${name} (
    game_id    INTEGER NOT NULL REFERENCES games(id)   ON DELETE CASCADE,
    player_id  INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    created_at TEXT DEFAULT (il_now()),
    PRIMARY KEY (game_id, player_id)
  )`,
  // הפרדה בין לקוחות: המתקשר מזוהה פעם אחת לפי הטלפון (players), אבל השם, האייקון והתמונה שלו נשמרים לכל חשבון בנפרד.
  // חשבון רואה רק את השורה שלו (services/players.js – seenBy). players.name / avatar_* – לתצוגה של המנהלת בלבד
  player_names: (name) => `CREATE TABLE IF NOT EXISTS ${name} (
    owner_id     INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    player_id    INTEGER NOT NULL REFERENCES players(id)  ON DELETE CASCADE,
    name         TEXT NOT NULL,
    avatar_text  TEXT NOT NULL DEFAULT '',
    avatar_color TEXT NOT NULL DEFAULT '',
    avatar_file  TEXT,
    PRIMARY KEY (owner_id, player_id)
  )`,
  // שאלות קבוצתיות (אש נגד קרח): הקבוצה של כל שחקן במשחק – גם של מי שנרשם מראש (game_invites) ועוד לא התקשר
  game_teams: (name) => `CREATE TABLE IF NOT EXISTS ${name} (
    game_id    INTEGER NOT NULL REFERENCES games(id)   ON DELETE CASCADE,
    player_id  INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    team       TEXT NOT NULL,                          -- fire | ice
    set_by     TEXT NOT NULL DEFAULT 'auto',           -- auto (בהצטרפות / שיבוץ אוטומטי) | host (המנחה) | draw (הגרלה)
    set_at     INTEGER,                                -- מילישניות
    PRIMARY KEY (game_id, player_id)
  )`,
  // אזור של מוסד: המשחקים שהמנהלת יצרה עבורו, והאנשים שיכולים להיכנס אליו (services/bigGames.js)
  institutions: (name) => `CREATE TABLE IF NOT EXISTS ${name} (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    name       TEXT NOT NULL,
    created_at TEXT DEFAULT (il_now())
  )`,
  // הכניסה לאזור נכנסת לתוקף רק כשנכנסים מהקישור שנשלח למייל (account_id), כי כתובת המייל לא נבדקת בהרשמה
  institution_members: (name) => `CREATE TABLE IF NOT EXISTS ${name} (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    institution_id INTEGER NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
    email          TEXT NOT NULL,                      -- באותיות קטנות
    token_hash     TEXT NOT NULL,
    account_id     INTEGER REFERENCES accounts(id) ON DELETE CASCADE,
    sent_at        INTEGER NOT NULL,                   -- מילישניות
    joined_at      TEXT,
    UNIQUE (institution_id, email)
  )`,
  // משחק מורחב (מאות שחקנים בקבוצות) – רק המנהלת יוצרת (services/bigGames.js). שורה כאן = המשחק מורחב
  big_games: (name) => `CREATE TABLE IF NOT EXISTS ${name} (
    game_id    INTEGER PRIMARY KEY REFERENCES games(id) ON DELETE CASCADE,
    institution_id INTEGER REFERENCES institutions(id) ON DELETE SET NULL,
    capacity   INTEGER NOT NULL DEFAULT 300,           -- עד כמה שחקנים
    open       INTEGER NOT NULL DEFAULT 0,             -- פתוח לעריכה אצל המוסד (המנהלת פותחת)
    open_until TEXT,                                   -- עד סוף היום הזה (YYYY-MM-DD), ריק – בלי הגבלה
    self_run   INTEGER NOT NULL DEFAULT 0,             -- המוסד יכול גם להפעיל (כל עוד המשחק לא סגור לו)
    created_at TEXT DEFAULT (il_now())
  )`,
  // רקעים שהועלו למסך של המשחקים המורחבים. institution_id ריק = לכל המוסדות (המנהלת העלתה)
  big_backdrops: (name) => `CREATE TABLE IF NOT EXISTS ${name} (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    institution_id INTEGER REFERENCES institutions(id) ON DELETE CASCADE,
    file           TEXT NOT NULL,                      -- data/brand
    created_at     TEXT DEFAULT (il_now())
  )`,
  game_groups: (name) => `CREATE TABLE IF NOT EXISTS ${name} (
    id       INTEGER PRIMARY KEY AUTOINCREMENT,
    game_id  INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
    position INTEGER NOT NULL,                         -- מספר הקבוצה: 1..n
    name     TEXT NOT NULL,
    color    TEXT NOT NULL,
    file     TEXT                                      -- תמונה (data/brand)
  )`,
  // השם והקבוצה של שחקן במשחק המורחב. השם נשמר לכל משחק בנפרד: אותו מספר יכול להופיע אצל מוסדות שונים
  big_players: (name) => `CREATE TABLE IF NOT EXISTS ${name} (
    game_id   INTEGER NOT NULL REFERENCES games(id)   ON DELETE CASCADE,
    player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    name      TEXT NOT NULL DEFAULT '',
    group_id  INTEGER REFERENCES game_groups(id) ON DELETE SET NULL,
    PRIMARY KEY (game_id, player_id)
  )`,
  // הנציגים שעלו לכל בום / שדה מוקשים במשחק מורחב – כדי שאפשר יהיה לא לחזור על אותו שחקן (services/squads.js)
  boom_reps: (name) => `CREATE TABLE IF NOT EXISTS ${name} (
    game_id     INTEGER NOT NULL REFERENCES games(id)     ON DELETE CASCADE,
    question_id INTEGER NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
    player_id   INTEGER NOT NULL REFERENCES players(id)   ON DELETE CASCADE,
    PRIMARY KEY (game_id, question_id, player_id)
  )`,
  // הנקודות של כל קבוצה בכל שאלה (services/squads.js). בבום – רק הקבוצות שזכו
  group_scores: (name) => `CREATE TABLE IF NOT EXISTS ${name} (
    game_id     INTEGER NOT NULL REFERENCES games(id)       ON DELETE CASCADE,
    question_id INTEGER NOT NULL REFERENCES questions(id)   ON DELETE CASCADE,
    group_id    INTEGER NOT NULL REFERENCES game_groups(id) ON DELETE CASCADE,
    points      INTEGER NOT NULL DEFAULT 0,
    avg         REAL,                                  -- הדיוק הממוצע 0–1
    members     INTEGER NOT NULL DEFAULT 0,            -- בכמה חילקנו
    answered    INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (game_id, question_id, group_id)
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
    mines        TEXT,                                  -- שדה מוקשים: מצב הלוח והתורות של השאלה הפעילה (JSON, services/mines.js)
    UNIQUE (game_id, number)
  )`,
  chapter_players: (name) => `CREATE TABLE IF NOT EXISTS ${name} (
    chapter_id        INTEGER NOT NULL REFERENCES chapters(id) ON DELETE CASCADE,
    player_id         INTEGER NOT NULL REFERENCES players(id)  ON DELETE CASCADE,
    status            TEXT    NOT NULL DEFAULT 'active',  -- active | eliminated | gallery | spectator
    eliminated_at     INTEGER,                            -- מספר הפריט בפרק שבו הודח
    eliminated_reason TEXT,                               -- score | timeout | boom (גם מוקש בשדה מוקשים) | draw
    final_rank        INTEGER,
    boom_deadline     INTEGER,                            -- בום: עד מתי (מילישניות) צריך להגיע הניחוש הבא
    PRIMARY KEY (chapter_id, player_id)
  )`,
  answers: (name) => `CREATE TABLE IF NOT EXISTS ${name} (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    game_id     INTEGER NOT NULL REFERENCES games(id)     ON DELETE CASCADE,
    question_id INTEGER NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
    player_id   INTEGER NOT NULL REFERENCES players(id)   ON DELETE CASCADE,
    kind        TEXT    NOT NULL DEFAULT 'answer',      -- answer | vote | estimate | gallery | guess | pick (הקשה בשדה מוקשים) | bonus | tguess / team / thit (שאלות קבוצתיות)
    seq         INTEGER NOT NULL DEFAULT 0,             -- מספר הניחוש בבום (1..), אחרת 0
    digit       INTEGER,                                -- הספרה שהוקשה (אמריקאית / הצבעה)
    value       REAL,                                   -- המספר שהוקש (מספרית / הערכה / ניחוש)
    accuracy    REAL,                                   -- 0..1 (בבום: החום)
    points      REAL    NOT NULL DEFAULT 0,             -- ללא עיגול
    correct     INTEGER NOT NULL DEFAULT 0,             -- דיוק ≥ 0.9 (בבום: פגיעה מדויקת)
    ms          INTEGER NOT NULL DEFAULT 0,             -- זמן התגובה מפתיחת השלב
    created_at  TEXT DEFAULT (il_now()),
    UNIQUE (game_id, question_id, player_id, kind, seq)
  )`,
  // ---------- חשבונות, רכישות וניהול ----------
  accounts: (name) => `CREATE TABLE IF NOT EXISTS ${name} (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    email       TEXT UNIQUE NOT NULL,                  -- באותיות קטנות
    name        TEXT NOT NULL DEFAULT '',
    phone       TEXT NOT NULL DEFAULT '',
    pass_hash   TEXT NOT NULL DEFAULT '',              -- scrypt$salt$hash, או 'env' (סיסמת המנהלת מ-.env)
    role        TEXT NOT NULL DEFAULT 'owner',         -- owner | admin
    status      TEXT NOT NULL DEFAULT 'active',        -- active | blocked
    created_at  TEXT DEFAULT (il_now()),
    last_login  TEXT,
    login_count INTEGER NOT NULL DEFAULT 0,
    signup_method TEXT NOT NULL DEFAULT 'password',    -- איך נרשם: password | google
    google_sub  TEXT                                   -- מזהה חשבון Google המקושר (NULL = לא מקושר)
  )`,
  password_resets: (name) => `CREATE TABLE IF NOT EXISTS ${name} (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    token_hash TEXT UNIQUE NOT NULL,                   -- SHA-256 של הקוד
    account_id INTEGER NOT NULL,
    expires    INTEGER NOT NULL,                       -- מילישניות
    used_at    TEXT,
    created_by INTEGER,                                -- NULL = הלקוח עצמו, אחרת מזהה המנהלת
    created_at TEXT DEFAULT (il_now())
  )`,
  sessions: (name) => `CREATE TABLE IF NOT EXISTS ${name} (
    sid     TEXT PRIMARY KEY,
    sess    TEXT NOT NULL,
    expires INTEGER NOT NULL
  )`,
  // כניסות, הרשמות וניסיונות שנכשלו (לא כולל סיסמאות). נמחקות אחרי 180 יום
  auth_events: (name) => `CREATE TABLE IF NOT EXISTS ${name} (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    kind       TEXT NOT NULL,                          -- login | signup | google | logout | forgot | reset
    ok         INTEGER NOT NULL DEFAULT 0,
    reason     TEXT NOT NULL DEFAULT '',               -- קוד הסיבה (כישלון) או פרט (הצלחה)
    email      TEXT NOT NULL DEFAULT '',               -- כפי שהוקלד (אחרי נרמול)
    account_id INTEGER,
    ip         TEXT NOT NULL DEFAULT '',
    user_agent TEXT NOT NULL DEFAULT '',
    at         TEXT DEFAULT (il_now())
  )`,
  audit_log: (name) => `CREATE TABLE IF NOT EXISTS ${name} (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    actor_id    INTEGER,
    actor_email TEXT NOT NULL DEFAULT '',
    action      TEXT NOT NULL,
    target      TEXT NOT NULL DEFAULT '',
    details     TEXT NOT NULL DEFAULT '{}',
    at          TEXT DEFAULT (il_now())
  )`,
  app_settings: (name) => `CREATE TABLE IF NOT EXISTS ${name} (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL DEFAULT ''
  )`,
  products: (name) => `CREATE TABLE IF NOT EXISTS ${name} (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    kind          TEXT NOT NULL DEFAULT 'event',       -- event | subscription
    name          TEXT NOT NULL,
    description   TEXT NOT NULL DEFAULT '',
    max_players   INTEGER NOT NULL DEFAULT 30,
    price_agorot  INTEGER NOT NULL DEFAULT 0,
    valid_hours   INTEGER NOT NULL DEFAULT 48,         -- כרטיס אירוע: תוקף מרגע השימוש
    period_days   INTEGER NOT NULL DEFAULT 30,         -- מנוי: אורך התקופה
    active        INTEGER NOT NULL DEFAULT 1,
    sort          INTEGER NOT NULL DEFAULT 0,
    coupon_only   INTEGER NOT NULL DEFAULT 0,          -- תשלום בהעברה: בקשה בפנייה, ואחרי אישור התשלום – קופון אישי
    created_at    TEXT DEFAULT (il_now())
  )`,
  coupons: (name) => `CREATE TABLE IF NOT EXISTS ${name} (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    code         TEXT UNIQUE NOT NULL,                 -- באותיות גדולות
    kind         TEXT NOT NULL DEFAULT 'percent',      -- percent | fixed | free
    value        INTEGER NOT NULL DEFAULT 0,           -- percent: 1..100, fixed: אגורות
    product_ids  TEXT NOT NULL DEFAULT '[]',           -- JSON, ריק = כל המוצרים
    max_uses     INTEGER,                              -- NULL = ללא הגבלה
    used_count   INTEGER NOT NULL DEFAULT 0,
    per_account  INTEGER NOT NULL DEFAULT 1,           -- 0 = ללא הגבלה
    allowed_emails TEXT NOT NULL DEFAULT '[]',         -- JSON: מיילים / @דומיינים שרשאים להשתמש. ריק = כולם
    max_players  INTEGER,                              -- מספר המשתתפים ברכישה במקום זה של החבילה (NULL = כמו בחבילה)
    valid_from   TEXT,
    valid_until  TEXT,
    active       INTEGER NOT NULL DEFAULT 1,
    note         TEXT NOT NULL DEFAULT '',
    created_at   TEXT DEFAULT (il_now())
  )`,
  coupon_uses: (name) => `CREATE TABLE IF NOT EXISTS ${name} (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    coupon_id   INTEGER NOT NULL,
    account_id  INTEGER NOT NULL,
    purchase_id INTEGER,
    at          TEXT DEFAULT (il_now())
  )`,
  purchases: (name) => `CREATE TABLE IF NOT EXISTS ${name} (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    account_id      INTEGER NOT NULL,
    product_id      INTEGER,
    kind            TEXT NOT NULL DEFAULT 'event',     -- העתק מהמוצר בזמן הרכישה
    product_name    TEXT NOT NULL DEFAULT '',
    max_players     INTEGER NOT NULL DEFAULT 0,
    valid_hours     INTEGER NOT NULL DEFAULT 48,
    period_days     INTEGER NOT NULL DEFAULT 30,
    price_agorot    INTEGER NOT NULL DEFAULT 0,
    discount_agorot INTEGER NOT NULL DEFAULT 0,
    paid_agorot     INTEGER NOT NULL DEFAULT 0,
    coupon_id       INTEGER,
    coupon_code     TEXT NOT NULL DEFAULT '',
    status          TEXT NOT NULL DEFAULT 'pending',   -- pending | paid | failed | refunded | granted
    provider        TEXT NOT NULL DEFAULT '',
    provider_ref    TEXT NOT NULL DEFAULT '',
    game_id         INTEGER,                           -- כרטיס אירוע: המשחק שבו נוצל
    valid_until     INTEGER,                           -- מילישניות
    note            TEXT NOT NULL DEFAULT '',
    granted_by      INTEGER,
    pay_method      TEXT NOT NULL DEFAULT '',          -- תשלום ידני (provider = manual): transfer | bit | cash | other, או צ׳ק (ראו PAY_METHODS)
    receipt_file    TEXT NOT NULL DEFAULT '',          -- תשלום ידני: קובץ האסמכתא (data/receipts)
    created_at      TEXT DEFAULT (il_now()),
    created_ms      INTEGER,
    paid_at         TEXT
  )`,
  idea_packs: (name) => `CREATE TABLE IF NOT EXISTS ${name} (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    title       TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    category    TEXT NOT NULL DEFAULT '',
    active      INTEGER NOT NULL DEFAULT 1,
    sort        INTEGER NOT NULL DEFAULT 0,
    kind        TEXT NOT NULL DEFAULT 'list',          -- list (רשימת רעיונות) | game (משחק מוכן: הלקוח מקבל משחק שלם בלחיצה)
    settings    TEXT NOT NULL DEFAULT '{}',            -- משחק מוכן: הגדרות המשחק (כמו games.settings)
    chapter_titles TEXT NOT NULL DEFAULT '{}',         -- משחק מוכן: {"1": "כותרת"}
    source_game_id INTEGER,                            -- משחק מוכן: המשחק של המנהלת שממנו נוצר (לעדכון חוזר)
    boost_sort  INTEGER,                               -- הקפצה לראש: המקום בין המוקפצים (NULL = לא מוקפץ)
    boost_until TEXT,                                  -- היום האחרון של ההקפצה, YYYY-MM-DD (NULL = עד ביטול)
    boost_label TEXT NOT NULL DEFAULT '',              -- הכיתוב על הכרטיס המוקפץ ("לחנוכה"); ריק = ברירת המחדל
    home        INTEGER NOT NULL DEFAULT 0,            -- משחק מוכן: פרסום בדף הבית (עד boost_until, services/promos.js)
    promo       TEXT NOT NULL DEFAULT '{}',            -- הפרסום: JSON {title, text, cta, theme, tease_id}
    free_players INTEGER NOT NULL DEFAULT 0,           -- משחק מוכן בחינם: עד כמה משתתפים (0 = לפי החבילה של הלקוח)
    created_at  TEXT DEFAULT (il_now())
  )`,
  idea_questions: (name) => `CREATE TABLE IF NOT EXISTS ${name} (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    pack_id        INTEGER NOT NULL REFERENCES idea_packs(id) ON DELETE CASCADE,
    text           TEXT    NOT NULL,
    type           TEXT    NOT NULL DEFAULT 'choice',
    options        TEXT    NOT NULL DEFAULT '[]',
    category       TEXT    DEFAULT '',
    difficulty     INTEGER DEFAULT 2,
    time_limit_sec INTEGER DEFAULT 15,
    answer_value   REAL,
    unit           TEXT    NOT NULL DEFAULT '',
    scale          TEXT    NOT NULL DEFAULT 'percent',
    tolerance      REAL,
    ask_option     INTEGER NOT NULL DEFAULT 1,
    target         INTEGER,
    target_prime   INTEGER NOT NULL DEFAULT 0,
    show_sec       INTEGER,
    options_sec    INTEGER,
    needs_edit     INTEGER NOT NULL DEFAULT 0,
    media          TEXT    NOT NULL DEFAULT '',
    sort           INTEGER NOT NULL DEFAULT 0,
    chapter        INTEGER,                             -- משחק מוכן: מספר הפרק של הפריט (NULL = לפי הבומים)
    mode           TEXT,                                -- משחק מוכן: האופן של שאלת מספר / מילה (כמו game_questions.mode)
    created_at     TEXT    DEFAULT (il_now())
  )`,
  // ---------- פניות (צור קשר) ----------
  tickets: (name) => `CREATE TABLE IF NOT EXISTS ${name} (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    account_id      INTEGER,                           -- NULL = פנייה מ"צור קשר" באתר בלי חשבון (guest_*)
    guest_name      TEXT NOT NULL DEFAULT '',          -- פנייה בלי חשבון: השם, המייל והטלפון שהפונה כתב/ה
    guest_email     TEXT NOT NULL DEFAULT '',
    guest_phone     TEXT NOT NULL DEFAULT '',
    topic           TEXT NOT NULL DEFAULT 'general',   -- shared/ticket-topics.json
    subject         TEXT NOT NULL,
    status          TEXT NOT NULL DEFAULT 'open',      -- open | closed
    last_author     TEXT NOT NULL DEFAULT 'customer',  -- customer | admin – מי כתב אחרון
    admin_unread    INTEGER NOT NULL DEFAULT 1,        -- יש הודעה מהלקוח שהמנהלת עוד לא פתחה
    customer_unread INTEGER NOT NULL DEFAULT 0,        -- יש מענה שהלקוח עוד לא פתח
    created_at      TEXT DEFAULT (il_now()),
    updated_at      TEXT DEFAULT (il_now()),
    closed_at       TEXT,
    req_product_id  INTEGER,                           -- בקשת רכישה בהעברה: החבילה המבוקשת
    req_players     INTEGER,                           -- בקשת רכישה: מספר המשתתפים המבוקש
    req_coupon_id   INTEGER,                           -- הקופון שנוצר לבקשה
    req_coupon_mailed_at TEXT,                         -- מתי נשלח ללקוח מייל "יש לך קופון" (בסגירת הפנייה)
    req_ignored_at  TEXT,                              -- "התעלם" בלוח הבקרה: הבקשה לא נספרת ב"מחכה לטיפול" (מתאפס כשהלקוח כותב שוב)
    req_coupon_mail_failed_at TEXT                     -- הניסיון הראשון לשלוח את המייל הזה נכשל (ונשלח שוב מאוחר יותר – req_coupon_mailed_at)
  )`,
  ticket_messages: (name) => `CREATE TABLE IF NOT EXISTS ${name} (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    ticket_id  INTEGER NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
    kind       TEXT NOT NULL DEFAULT 'message',         -- message | closed | reopened (אירועי סטטוס בהיסטוריה) | feedback (נשלחה בקשת משוב)
    author     TEXT NOT NULL DEFAULT 'customer',        -- customer | admin
    author_id  INTEGER,
    body       TEXT NOT NULL DEFAULT '',
    emailed    INTEGER NOT NULL DEFAULT 0,              -- נשלח במייל לצד השני
    emailed_at TEXT,                                    -- מתי המייל יצא בפועל (אחרי כישלון ושליחה חוזרת – מאוחר מ-created_at)
    email_failed_at TEXT,                               -- הניסיון הראשון לשלוח את המייל נכשל
    created_at TEXT DEFAULT (il_now())
  )`,
  ticket_files: (name) => `CREATE TABLE IF NOT EXISTS ${name} (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    ticket_id  INTEGER NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
    message_id INTEGER,
    author     TEXT NOT NULL DEFAULT 'customer',        -- customer | admin
    name       TEXT NOT NULL DEFAULT '',                -- שם הקובץ המקורי
    mime       TEXT NOT NULL DEFAULT '',
    size       INTEGER NOT NULL DEFAULT 0,
    file       TEXT NOT NULL,                           -- שם אקראי ב-data/ticket-files
    created_at TEXT DEFAULT (il_now())
  )`,
  // ---------- יומן המיילים שנשלחו (services/mailLog.js) ----------
  mail_log: (name) => `CREATE TABLE IF NOT EXISTS ${name} (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    template    TEXT NOT NULL DEFAULT '',               -- סוג המייל: התבנית ב-shared/mail-templates.json (reset, ticket_reply, feedback...)
    to_email    TEXT NOT NULL DEFAULT '',               -- באותיות קטנות
    to_name     TEXT NOT NULL DEFAULT '',
    account_id  INTEGER,                                -- החשבון של הנמען (NULL – כתובת בלי חשבון, או מייל פנימי אלייך)
    ticket_id   INTEGER,                                -- הפנייה שהמייל שייך אליה
    thread      TEXT NOT NULL DEFAULT '',               -- השרשור: ticket:<מספר> למיילים של פנייה, אחרת to:<מייל הנמען>
    subject     TEXT NOT NULL DEFAULT '',
    body_text   TEXT NOT NULL DEFAULT '',               -- הגרסה הטקסטואלית, כפי שנשלחה (סודות מוסתרים)
    body_html   TEXT NOT NULL DEFAULT '',
    status      TEXT NOT NULL DEFAULT 'sent',           -- sent | failed | logged (השליחה לא מוגדרת – רק נרשם ביומן השרת)
    error       TEXT NOT NULL DEFAULT '',               -- למה נכשל (תשובת Brevo)
    provider_id TEXT NOT NULL DEFAULT '',               -- מזהה ההודעה ב-Brevo (messageId)
    masked      INTEGER NOT NULL DEFAULT 0,             -- הוסתרו במייל השמור קישור איפוס / סיסמה
    actor_id    INTEGER,                                -- המנהלת ששלחה (NULL – נשלח אוטומטית מפעולה של הלקוח)
    ref_id      INTEGER,                                -- ההודעה בפנייה (ticket_messages) שהמייל נשלח עליה – מענה / התראה אלייך
    resend_of   INTEGER,                                -- שליחה חוזרת: המייל שנכשל ונשלח כאן שוב
    resent_id   INTEGER,                                -- המייל נכשל ונשלח שוב: הניסיון הבא (resend_of שלו = המייל הזה)
    archived_at TEXT,                                   -- בארכיון: חשבון הלקוח נמחק (המיילים לא נמחקים לעולם)
    archived_name  TEXT NOT NULL DEFAULT '',            -- בארכיון: השם והמייל של החשבון שנמחק
    archived_email TEXT NOT NULL DEFAULT '',
    ticket_subject TEXT NOT NULL DEFAULT '',            -- בארכיון: נושא הפנייה (הפנייה עצמה נמחקה עם החשבון)
    archive_id  INTEGER,                                -- בארכיון: הרשומה של הלקוח שנמחק בטבלת archive (שחזור הלקוח מחזיר גם את המיילים)
    at          TEXT DEFAULT (il_now())
  )`,
  // ---------- ארכיון (services/archive.js): כל מה שנמחק נשמר כאן, עד שחזור או מחיקה לצמיתות ----------
  archive: (name) => `CREATE TABLE IF NOT EXISTS ${name} (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    kind        TEXT NOT NULL,                          -- account | game | question | ticket | player | coupon | product | idea_pack | idea_question
    ref_id      INTEGER NOT NULL,                       -- המזהה המקורי (בשחזור הרשומה חוזרת עם אותו מזהה)
    title       TEXT NOT NULL DEFAULT '',               -- לתצוגה: שם הלקוח / המשחק, טקסט השאלה, נושא הפנייה, קוד הקופון...
    info        TEXT NOT NULL DEFAULT '',               -- פרט משני: מייל, קוד משחק, טלפון...
    account_id  INTEGER,                                -- הלקוח שהרשומה שייכת לו (המזהה המקורי)
    owner_name  TEXT NOT NULL DEFAULT '',               -- השם והמייל של הלקוח בזמן המחיקה
    owner_email TEXT NOT NULL DEFAULT '',
    batch_id    INTEGER,                                -- נמחק יחד עם לקוח: הרשומה של הלקוח כאן (שחזור הלקוח מחזיר גם אותו)
    reason      TEXT NOT NULL DEFAULT 'admin',          -- admin (המנהלת מחקה) | customer (הלקוח מחק) | account (נמחק עם החשבון)
    data        TEXT NOT NULL DEFAULT '{}',             -- JSON {rows: {טבלה: [שורות]}, nulls: [...]} – הרשומה וכל מה שנמחק איתה
    counts      TEXT NOT NULL DEFAULT '{}',             -- JSON לתצוגה: {answers: 120, messages: 4...}
    files       TEXT NOT NULL DEFAULT '[]',             -- JSON [[תיקייה, קובץ]] – קבצים שנשמרים בדיסק עד המחיקה לצמיתות
    actor_id    INTEGER,                                -- מי מחק
    actor_email TEXT NOT NULL DEFAULT '',
    archived_at TEXT DEFAULT (il_now())
  )`,
  // ---------- ריצות קודמות של משחק (services/gameRuns.js): "איפוס" ו"התחלה מחדש" שומרים כאן את התוצאות במקום למחוק ----------
  game_runs: (name) => `CREATE TABLE IF NOT EXISTS ${name} (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    game_id    INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
    account_id INTEGER,                                 -- בעל המשחק בזמן השמירה
    run_no     INTEGER NOT NULL DEFAULT 1,              -- מספר הריצה במשחק (1, 2...)
    how        TEXT NOT NULL DEFAULT 'reset',           -- reset (איפוס לטיוטה) | restart (התחלה מחדש עם אותם שחקנים)
    started_at TEXT,                                    -- הפרק הראשון / התשובה הראשונה
    ended_at   TEXT,                                    -- התשובה / סוף הפרק האחרון
    from_ms    INTEGER NOT NULL DEFAULT 0,              -- טווח הזמן של הריצה ביומן ההקשות של ימות (Date.now)
    to_ms      INTEGER NOT NULL DEFAULT 0,
    players    INTEGER NOT NULL DEFAULT 0,
    answers    INTEGER NOT NULL DEFAULT 0,
    chapters   INTEGER NOT NULL DEFAULT 0,
    top        TEXT NOT NULL DEFAULT '[]',              -- JSON: שלושת הראשונים [{name, score}]
    report     TEXT NOT NULL DEFAULT '{}',              -- JSON: הדוח המלא ("יומן ותוצאות") כפי שהיה ברגע השמירה
    saved_by   INTEGER,                                 -- מי איפס (החשבון)
    saved_at   TEXT DEFAULT (il_now())
  )`,
  // ---------- "ניקוי יומן ההקשות" של משחק: הסתרה מהלקוח – הקבצים עצמם נמחקים רק אוטומטית אחרי 90 יום (routes/yemot.js) ----------
  yemot_log_hides: (name) => `CREATE TABLE IF NOT EXISTS ${name} (
    game_id    INTEGER PRIMARY KEY REFERENCES games(id) ON DELETE CASCADE,
    before_ms  INTEGER NOT NULL DEFAULT 0,              -- הקשות מלפני הרגע הזה (Date.now) לא מוצגות ללקוח
    by_id      INTEGER,                                 -- מי ניקה
    at         TEXT DEFAULT (il_now())
  )`,
  // ---------- הבלוג (services/blog.js): מאמר = שורה; התוכן עצמו (כותרות, פרקים, שאלות נפוצות...) ב-JSON ----------
  blog_posts: (name) => `CREATE TABLE IF NOT EXISTS ${name} (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    slug       TEXT NOT NULL UNIQUE,                    -- הכתובת: ‎/blog/<slug>
    status     TEXT NOT NULL DEFAULT 'draft',               -- draft | published (נבדק בקוד – services/blogStore.js, בלי אילוץ במסד – ראו migrate)
    content    TEXT NOT NULL DEFAULT '{}',              -- JSON: title, metaTitle, description, excerpt, keywords, summary, sections, faq, related, image_alt, old_slugs
    published  TEXT,                                    -- תאריך הפרסום YYYY-MM-DD (נקבע בפרסום הראשון, ניתן לעריכה)
    updated    TEXT,                                    -- תאריך העדכון האחרון של התוכן YYYY-MM-DD
    image      TEXT,                                    -- תמונת השער: ‎/blog-covers/... (המובנות) או ‎/blog-images/... (שהועלו). NULL = בלי תמונה
    image_w    INTEGER,
    image_h    INTEGER,
    sort       INTEGER,                                 -- המקום ברשימה שנקבע בניהול (NULL = לפי תאריך הפרסום, לפני כולם)
    pinned     INTEGER NOT NULL DEFAULT 0,              -- 1 = המאמר הרחב שבראש הבלוג (אחד לכל היותר)
    created_at TEXT DEFAULT (il_now()),
    changed_at TEXT DEFAULT (il_now())
  )`,
  // ---------- מונה הכניסות לאתר (services/visits.js): סיכום ליום, בלי פרטים על המבקר ----------
  visits: (name) => `CREATE TABLE IF NOT EXISTS ${name} (
    day      TEXT NOT NULL,                             -- YYYY-MM-DD (שעון ישראל)
    path     TEXT NOT NULL,                             -- הדף הציבורי שבו נכנסו
    source   TEXT NOT NULL,                             -- Google / שם האתר המפנה / ישיר
    views    INTEGER NOT NULL DEFAULT 0,                -- כניסות
    visitors INTEGER NOT NULL DEFAULT 0,                -- מבקרים שזו הכניסה הראשונה שלהם באותו יום
    PRIMARY KEY (day, path, source)
  )`,
  visit_seen: (name) => `CREATE TABLE IF NOT EXISTS ${name} (
    day  TEXT NOT NULL,                                 -- נמחק כל יום
    hash TEXT NOT NULL,                                 -- גיבוב עם מפתח יומי אקראי, לא כתובת IP
    PRIMARY KEY (day, hash)
  )`,
  // רשימת הכניסות: שורה לכל כניסה, נמחקת אחרי 30 יום. בלי כתובת IP. מייל – רק דרך החשבון, למי שהיה מחובר
  visit_log: (name) => `CREATE TABLE IF NOT EXISTS ${name} (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    at         TEXT NOT NULL DEFAULT (il_now()),
    path       TEXT NOT NULL,
    source     TEXT NOT NULL,
    device     TEXT NOT NULL DEFAULT '',                -- phone | tablet | computer
    browser    TEXT NOT NULL DEFAULT '',
    country    TEXT NOT NULL DEFAULT '',                -- קוד המדינה בשתי אותיות, לפי הכתובת (הכתובת עצמה לא נשמרת)
    account_id INTEGER,                                 -- החשבון המחובר, אם היה
    mine       INTEGER NOT NULL DEFAULT 0,              -- 1 = מכשיר שהמנהלת סימנה "המכשיר שלי"
    bot        TEXT NOT NULL DEFAULT '',                -- שם הבוט, למי שמזדהה בעצמו (Googlebot…)
    real       INTEGER                                  -- 1 = האתר נפתח בדפדפן, 0 = עוד לא, NULL = לא נבדק (כניסות ישנות ובוטים)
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
    db.exec(`UPDATE ${tmp} SET type = 'choice' WHERE type IS NULL OR type NOT IN ('choice','number','word','poll','boom','mines','team_number','team_word')`);
  }
  if (table === 'games' && !oldCols.includes('settings')) {
    const set = db.prepare(`UPDATE ${tmp} SET settings = ? WHERE id = ?`);
    for (const r of db.prepare(`SELECT * FROM ${table}`).all()) set.run(settingsFromV2(r), r.id);
    // משחק פעיל במבנה הישן: אין לו פרקים במבנה החדש – חוזר ללובי (התשובות נשמרות)
    db.exec(`UPDATE ${tmp} SET current_q_index = -1, q_state = 'idle', q_opened_at = NULL, chapter_no = 0
      WHERE status = 'live'`);
  }
  // game_questions.mode: ב-v2 הייתה עמודה בשם הזה (normal / boom / poll) – ערך שאינו אופן של v4, או אופן בפריט שאינו
  // שאלת מספר / מילה, מתאפס (= ברירת המחדל)
  if (table === 'game_questions') {
    db.exec(`UPDATE ${tmp} SET mode = NULL WHERE mode IS NOT NULL AND (mode NOT IN ('boom', 'individual', 'team')
      OR question_id NOT IN (SELECT id FROM questions WHERE type IN ('number', 'word', 'team_number', 'team_word')))`);
  }
  // touched_at חדש: משחקים קיימים – לפי זמן היצירה (ולא "עכשיו"), כדי שמשחקים נטושים ישנים יזוהו מיד
  if (table === 'games' && !oldCols.includes('touched_at')) db.exec(`UPDATE ${tmp} SET touched_at = created_at`);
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
  tz.registerSql(mem);
  for (const t of TABLES) mem.exec(SCHEMA[t](t));

  const master = new Map(db.prepare(`SELECT name, sql FROM sqlite_master WHERE type = 'table'`).all()
    .map((r) => [r.name, r.sql || '']));
  const plan = TABLES.filter((t) => {
    if (!master.has(t)) return false;
    const have = columnsOf(db, t);
    const want = columnsOf(mem, t);
    // ברירת מחדל ישנה של זמן (datetime('now','localtime') – לפי שעון השרת) → בנייה מחדש עם il_now()
    return /\bCHECK\b/i.test(master.get(t)) || /'localtime'/i.test(master.get(t))
      || want.some((c) => !have.includes(c))
      || have.some((c) => !want.includes(c));
  });
  // מסד ישן מ-v2 (שאלות scored) – גם בלי שינוי מבנה
  const legacyTypes = master.has('questions') && columnsOf(db, 'questions').includes('type')
    && db.prepare(`SELECT 1 FROM questions WHERE type = 'scored' LIMIT 1`).get();
  mem.close();

  if (plan.length || legacyTypes) {
    backup();
    backedUp = true;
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

let backedUp = false;
migrate();
fixStoredTimes();
migrateModes();

// v4 (docs/SPEC-modes.md סעיף 1): השאלות הקבוצתיות הפכו לאופן של שאלת מספר / מילה.
// team_number → number, team_word → word (רק הסוג; ה-JSON שב-options נשאר כמו שהוא), כל הפריטים שלהן במשחקים → mode = 'team',
// ובמשחקים שיש בהם פריט כזה – settings.teams = true. כך גם ברשימות הרעיונות / במשחקים המוכנים (idea_questions, idea_packs).
// אידמפוטנטי: כשאין שאלות בסוגים הישנים – לא קורה כלום. נקרא גם אחרי שחזור מהארכיון (services/archive.js),
// ואז בתוך הטרנזקציה של השחזור. מחזיר כמה שאלות הומרו
function migrateModes() {
  const OLD = `('team_number', 'team_word')`;
  const has = (t) => db.prepare(`SELECT 1 FROM ${t} WHERE type IN ${OLD} LIMIT 1`).get();
  if (!has('questions') && !has('idea_questions')) return 0;
  const own = !db.isTransaction;
  if (own && !backedUp) { backup(); backedUp = true; }
  if (own) db.exec('BEGIN IMMEDIATE');
  try {
    const withTeams = (table, ids) => {
      const get = db.prepare(`SELECT settings FROM ${table} WHERE id = ?`);
      const set = db.prepare(`UPDATE ${table} SET settings = ? WHERE id = ?`);
      for (const id of ids) {
        let s = {};
        try { s = JSON.parse(get.get(id)?.settings || '{}'); } catch { s = {}; }
        if (!s || typeof s !== 'object' || Array.isArray(s)) s = {};
        if (s.teams !== true) set.run(JSON.stringify({ ...s, teams: true }), id);
      }
    };
    withTeams('games', db.prepare(`SELECT DISTINCT gq.game_id AS id FROM game_questions gq JOIN questions q ON q.id = gq.question_id
      WHERE q.type IN ${OLD}`).all().map((r) => r.id));
    withTeams('idea_packs', db.prepare(`SELECT DISTINCT pack_id AS id FROM idea_questions WHERE type IN ${OLD}`).all().map((r) => r.id));
    db.exec(`UPDATE game_questions SET mode = 'team' WHERE question_id IN (SELECT id FROM questions WHERE type IN ${OLD})`);
    db.exec(`UPDATE idea_questions SET mode = 'team' WHERE type IN ${OLD}`);
    const conv = `type = CASE type WHEN 'team_number' THEN 'number' ELSE 'word' END`;
    const n = db.prepare(`UPDATE questions SET ${conv} WHERE type IN ${OLD}`).run().changes
      + db.prepare(`UPDATE idea_questions SET ${conv} WHERE type IN ${OLD}`).run().changes;
    if (own) db.exec('COMMIT');
    if (own) console.log(`שאלות קבוצתיות הומרו לשאלות מספר / מילה באופן קבוצתי (${n})`);
    return n;
  } catch (err) {
    if (own) db.exec('ROLLBACK');
    throw err;
  }
}

// המרה חד-פעמית של זמנים שכבר נשמרו: עד המעבר ל-il_now() הזמנים נשמרו לפי שעון השרת.
// שרת בשעון UTC (Railway) – כל הזמנים שנשמרו מוזזים לשעון ישראל (לפי שעון החורף/הקיץ של כל תאריך).
// שרת שכבר רץ בשעון ישראל – אין מה להמיר. בשני המקרים מסומן tz_israel, כדי שזה לא יקרה שוב
function fixStoredTimes() {
  const done = db.prepare(`SELECT 1 FROM app_settings WHERE key = 'tz_israel'`).get();
  if (done) return;
  const hasData = db.prepare('SELECT 1 FROM accounts LIMIT 1').get() || db.prepare('SELECT 1 FROM games LIMIT 1').get();
  const shift = tz.systemWasUtc && hasData;
  // כל עמודות הזמן: ברירת מחדל il_now(), ועוד עמודות שמתעדכנות בקוד
  const EXTRA = { accounts: ['last_login'], password_resets: ['used_at'], purchases: ['paid_at'], tickets: ['closed_at'] };
  const cols = TABLES.flatMap((t) => {
    const timeCols = db.prepare(`PRAGMA table_info(${t})`).all().filter((c) => c.dflt_value === 'il_now()').map((c) => c.name);
    return [...new Set([...timeCols, ...(EXTRA[t] || [])])].map((c) => [t, c]);
  });
  if (shift && !backedUp) backup();
  db.exec('BEGIN IMMEDIATE');
  try {
    let n = 0;
    if (shift) {
      for (const [t, c] of cols) {
        n += db.prepare(`UPDATE ${t} SET ${c} = il_from_utc(${c}) WHERE ${c} GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9] [0-9][0-9]:[0-9][0-9]:[0-9][0-9]'`).run().changes;
      }
    }
    db.prepare(`INSERT INTO app_settings (key, value) VALUES ('tz_israel', ?)`).run(shift ? 'shifted' : 'none');
    db.exec('COMMIT');
    if (shift) console.log(`הזמנים במסד הנתונים הומרו משעון UTC לשעון ישראל (${n} ערכים)`);
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}
// אינדקס לחישובי ניקוד לפי שחקן (סכום הנקודות של כל שחקן בערב, דף השחקנים) – ביצועים בלבד, לא משנה תוצאות
db.exec('CREATE INDEX IF NOT EXISTS idx_answers_player_game ON answers (player_id, game_id)');
db.exec(`CREATE INDEX IF NOT EXISTS idx_games_owner ON games (owner_id);
  CREATE INDEX IF NOT EXISTS idx_questions_owner ON questions (owner_id);
  CREATE INDEX IF NOT EXISTS idx_game_players_player ON game_players (player_id);
  CREATE INDEX IF NOT EXISTS idx_player_names_player ON player_names (player_id);
  CREATE INDEX IF NOT EXISTS idx_game_invites_player ON game_invites (player_id);
  CREATE INDEX IF NOT EXISTS idx_purchases_account ON purchases (account_id);
  CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions (expires);
  CREATE INDEX IF NOT EXISTS idx_idea_questions_pack ON idea_questions (pack_id);
  CREATE INDEX IF NOT EXISTS idx_tickets_account ON tickets (account_id);
  CREATE INDEX IF NOT EXISTS idx_ticket_messages_ticket ON ticket_messages (ticket_id);
  CREATE INDEX IF NOT EXISTS idx_ticket_files_ticket ON ticket_files (ticket_id);
  CREATE INDEX IF NOT EXISTS idx_auth_events_at ON auth_events (at);
  CREATE INDEX IF NOT EXISTS idx_auth_events_account ON auth_events (account_id);
  CREATE INDEX IF NOT EXISTS idx_visit_log_at ON visit_log (at);
  CREATE INDEX IF NOT EXISTS idx_visit_log_bot ON visit_log (id) WHERE bot <> '';
  CREATE INDEX IF NOT EXISTS idx_mail_log_at ON mail_log (at);
  CREATE INDEX IF NOT EXISTS idx_mail_log_account ON mail_log (account_id);
  CREATE INDEX IF NOT EXISTS idx_mail_log_ticket ON mail_log (ticket_id);
  CREATE INDEX IF NOT EXISTS idx_mail_log_thread ON mail_log (thread);
  CREATE INDEX IF NOT EXISTS idx_mail_log_to ON mail_log (to_email);
  CREATE INDEX IF NOT EXISTS idx_mail_log_status ON mail_log (status);
  CREATE INDEX IF NOT EXISTS idx_mail_log_archived ON mail_log (archived_at);
  CREATE INDEX IF NOT EXISTS idx_mail_log_archive ON mail_log (archive_id);
  CREATE INDEX IF NOT EXISTS idx_archive_kind ON archive (kind, archived_at);
  CREATE INDEX IF NOT EXISTS idx_archive_ref ON archive (kind, ref_id);
  CREATE INDEX IF NOT EXISTS idx_archive_account ON archive (account_id);
  CREATE INDEX IF NOT EXISTS idx_archive_batch ON archive (batch_id);
  CREATE INDEX IF NOT EXISTS idx_game_runs_game ON game_runs (game_id);
  CREATE INDEX IF NOT EXISTS idx_chapter_players_player ON chapter_players (player_id);
  CREATE INDEX IF NOT EXISTS idx_game_teams_player ON game_teams (player_id);
  CREATE INDEX IF NOT EXISTS idx_chapters_winner ON chapters (winner_id);
  CREATE INDEX IF NOT EXISTS idx_answers_question ON answers (question_id);
  CREATE INDEX IF NOT EXISTS idx_game_questions_question ON game_questions (question_id);
  CREATE UNIQUE INDEX IF NOT EXISTS idx_accounts_google ON accounts (google_sub) WHERE google_sub IS NOT NULL;
  CREATE INDEX IF NOT EXISTS idx_game_groups_game ON game_groups (game_id);
  CREATE INDEX IF NOT EXISTS idx_big_players_player ON big_players (player_id);
  CREATE INDEX IF NOT EXISTS idx_games_purchase ON games (purchase_id);`);
// משחקים ישנים בלי מפתח מסך
db.exec(`UPDATE games SET screen_key = lower(hex(randomblob(12))) WHERE screen_key IS NULL OR screen_key = ''`);
// ערכים התחלתיים: מוצרים (רק כשהטבלה ריקה) והגדרות
if (!db.prepare('SELECT 1 FROM products LIMIT 1').get()) {
  const ins = db.prepare(`INSERT INTO products (kind, name, max_players, price_agorot, valid_hours, period_days, sort)
    VALUES (?, ?, ?, ?, 48, 30, ?)`);
  ins.run('event', 'אירוע קטן', 30, 6900, 1);
  ins.run('event', 'אירוע בינוני', 80, 11900, 2);
  ins.run('event', 'אירוע גדול', 100, 18900, 3);
  ins.run('subscription', 'מנוי חודשי', 100, 3900, 4);
}
// הבלוג: המאמרים הראשונים (shared/blog-articles.json) נכנסים פעם אחת בלבד – גם אם המנהלת מחקה אחר כך את כולם, הם לא חוזרים
if (!db.prepare(`SELECT 1 FROM app_settings WHERE key = 'blog_seeded'`).get()) {
  const seed = require('./shared/blog-articles.json');
  const ins = db.prepare(`INSERT OR IGNORE INTO blog_posts (slug, status, content, published, updated, image, image_w, image_h)
    VALUES (?, 'published', ?, ?, ?, ?, 1200, 630)`);
  // בסדר הפוך: כולם באותו תאריך, והרשימה מציגה את המספר הגבוה ראשון – כך הסדר באתר כמו בקובץ
  for (const a of [...seed.articles].reverse()) {
    const { slug, published, updated, ...content } = a;
    ins.run(slug, JSON.stringify(content), published, updated || published, `/blog-covers/${slug}.jpg`);
  }
  db.prepare(`INSERT INTO app_settings (key, value) VALUES ('blog_seeded', '1')`).run();
}
// עדכון חד-פעמי (27.12.2026) לאתר שהבלוג שלו כבר נוצר: מאמר חדש לזוגות, וניסוח קלאסי במאמר על שבע ברכות.
// מוחלפים רק המשפטים הישנים עצמם – שינויים אחרים שנעשו בניהול נשארים, ומאמר שנמחק לא חוזר
if (!db.prepare(`SELECT 1 FROM app_settings WHERE key = 'blog_rev_2026_12_27'`).get()) {
  const seed = require('./shared/blog-articles.json');
  const { slug, published, updated, ...content } = seed.articles.find((a) => a.slug === 'trivia-for-couples');
  db.prepare(`INSERT OR IGNORE INTO blog_posts (slug, status, content, published, updated, image, image_w, image_h)
    VALUES (?, 'published', ?, ?, ?, ?, 1200, 630)`).run(slug, JSON.stringify(content), published, updated, `/blog-covers/${slug}.jpg`);
  const inJson = (t) => JSON.stringify(t).slice(1, -1);
  const row = db.prepare(`SELECT id, content FROM blog_posts WHERE slug = 'sheva-brachot-trivia'`).get();
  if (row) {
    const text = seed.revisions['sheva-brachot-trivia'].reduce((t, [from, to]) => t.replaceAll(inJson(from), inJson(to)), row.content);
    if (text !== row.content) {
      JSON.parse(text);   // הגנה: תוכן שבור לא נשמר
      db.prepare(`UPDATE blog_posts SET content = ?, updated = '2026-12-27', changed_at = il_now() WHERE id = ?`).run(text, row.id);
    }
  }
  db.prepare(`INSERT INTO app_settings (key, value) VALUES ('blog_rev_2026_12_27', '1')`).run();
}
// תיקון חד-פעמי (29.12.2026): ההסבר על שאלה קבוצתית – ניחוש אחד לשחקן. מוחלף רק המשפט הישן עצמו, אם לא נערך בניהול
if (!db.prepare(`SELECT 1 FROM app_settings WHERE key = 'blog_rev_2026_12_29'`).get()) {
  const from = 'בשאלות הקבוצתיות כל חברי הקבוצה מנחשים יחד, שוב ושוב, ומקבלים אחרי כל ניחוש רק מילה אחת: רותח, חם, פושר, קר או קפוא. מי שפוגע ראשון לוקח את הסבב לקבוצה.';
  const to = 'בשאלות הקבוצתיות לכל אחד בקבוצה יש ניחוש אחד. ככל שהניחוש קרוב יותר לתשובה הוא מביא יותר נקודות, והקבוצה עם הממוצע הגבוה לוקחת את הסבב.';
  for (const row of db.prepare('SELECT id, content FROM blog_posts').all()) {
    if (row.content.includes(from)) db.prepare('UPDATE blog_posts SET content = ? WHERE id = ?').run(row.content.replaceAll(from, to), row.id);
  }
  // וטעות ניסוח בתשובה במאגר המוכן
  for (const t of ['questions', 'idea_questions']) db.prepare(`UPDATE ${t} SET options = REPLACE(options, '"באבן מקלע"', '"באבן ובקלע"') WHERE options LIKE '%"באבן מקלע"%'`).run();
  db.prepare(`INSERT INTO app_settings (key, value) VALUES ('blog_rev_2026_12_29', '1')`).run();
}
// מאמרים חדשים (27.12.2026) לאתר שהבלוג שלו כבר נוצר. נכנסים פעם אחת; מאמר שנמחק בניהול לא חוזר
if (!db.prepare(`SELECT 1 FROM app_settings WHERE key = 'blog_new_2026_12_27b'`).get()) {
  const seed = require('./shared/blog-articles.json');
  for (const wanted of ['how-to-play-7-boom', 'trivia-questions-and-answers', 'family-games-for-all-ages']) {
    const { slug, published, updated, ...content } = seed.articles.find((a) => a.slug === wanted);
    db.prepare(`INSERT OR IGNORE INTO blog_posts (slug, status, content, published, updated, image, image_w, image_h)
      VALUES (?, 'published', ?, ?, ?, ?, 1200, 630)`).run(slug, JSON.stringify(content), published, updated, `/blog-covers/${slug}.jpg`);
  }
  db.prepare(`INSERT INTO app_settings (key, value) VALUES ('blog_new_2026_12_27b', '1')`).run();
}
// ניסוח נקי יותר במאמרים הקיימים (פחות חזרות על סוגי הטלפונים, "גילאים"). מוחלפים רק המשפטים האלה עצמם – שאר השינויים מהניהול נשארים
if (!db.prepare(`SELECT 1 FROM app_settings WHERE key = 'blog_rev_2026_12_28'`).get()) {
  const inJson = (t) => JSON.stringify(t).slice(1, -1);
  for (const [slug, pairs] of Object.entries(require('./shared/blog-articles.json').revisions_2026_12_28)) {
    const row = db.prepare('SELECT id, content FROM blog_posts WHERE slug = ?').get(slug);
    if (!row) continue;
    const text = pairs.reduce((t, [from, to]) => t.replaceAll(inJson(from), inJson(to)), row.content);
    if (text === row.content) continue;
    JSON.parse(text);   // הגנה: תוכן שבור לא נשמר
    db.prepare('UPDATE blog_posts SET content = ?, changed_at = il_now() WHERE id = ?').run(text, row.id);
  }
  db.prepare(`INSERT INTO app_settings (key, value) VALUES ('blog_rev_2026_12_28', '1')`).run();
}
// משחק ניסיון: מתג (trial_enabled, כבוי כברירת מחדל) + מספר משתתפים (5).
// מסד מלפני המתג: הניסיון נשאר מופעל אם המספר שנשמר היה גדול מ-0
if (!db.prepare(`SELECT 1 FROM app_settings WHERE key = 'trial_enabled'`).get()) {
  const old = db.prepare(`SELECT value FROM app_settings WHERE key = 'trial_players'`).get();
  const n = old ? Number(old.value) : 0;
  const upsert = db.prepare(`INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`);
  upsert.run('trial_enabled', n > 0 ? '1' : '0');
  upsert.run('trial_players', String(n > 0 ? n : 5));
}

module.exports = { db, DB_FILE, DATA_DIR, AVATAR_DIR, MEDIA_DIR, RECEIPT_DIR, BRAND_DIR, TICKET_DIR, BLOG_DIR, migrateModes, backup };
