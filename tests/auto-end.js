// בדיקת סיום אוטומטי של משחקים נטושים (24 שעות בלי פעילות) וטיוטות רדומות.
// מסד זמני (DB_FILE) – לא נוגע במסד האמיתי. השירותים נטענים ישירות, בלי שרת. "הזמן עובר" ע"י עדכון הזמנים במסד
// הפעלה: node tests/auto-end.js
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'trivia-autoend-'));
process.env.DB_FILE = path.join(TMP, 't.db');
process.env.PASSWORD_POLICY = 'test';
process.env.QUESTION_FLOW = 'off';

// מסד "ישן" בלי touched_at: המיגרציה צריכה למלא אותו מזמן היצירה (ולא "עכשיו")
{
  const old = new DatabaseSync(process.env.DB_FILE);
  old.exec(`CREATE TABLE games (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, join_code TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'draft', created_at TEXT)`);
  old.exec(`INSERT INTO games (name, join_code, status, created_at) VALUES ('ישן', '1111', 'ended', '2020-01-01 10:00:00')`);
  old.close();
}

const tz = require('../tz');
const { db } = require('../db');
const game = require('../services/game');

const results = [];
const check = (name, c, d) => { results.push({ name, ok: Boolean(c) }); console.log(`${c ? 'PASS' : 'FAIL'}  ${name}${c ? '' : '  →  ' + JSON.stringify(d).slice(0, 600)}`); };

const DAY = 24 * 60 * 60 * 1000;
const oldText = tz.stamp(new Date(Date.now() - 2 * DAY));
const oldMs = Date.now() - 2 * DAY;
// מזיז את כל הזמנים של המשחק יומיים אחורה
function age(id) {
  db.prepare('UPDATE games SET created_at = ?, touched_at = ?, q_opened_at = CASE WHEN q_opened_at IS NULL THEN NULL ELSE ? END WHERE id = ?')
    .run(oldText, oldText, oldMs, id);
  db.prepare('UPDATE answers SET created_at = ? WHERE game_id = ?').run(oldText, id);
  db.prepare('UPDATE game_players SET joined_at = ? WHERE game_id = ?').run(oldText, id);
  db.prepare('UPDATE chapters SET started_at = ?, ended_at = CASE WHEN ended_at IS NULL THEN NULL ELSE ? END WHERE game_id = ?')
    .run(oldMs, oldMs, id);
}
const count = (table, id) => db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE game_id = ?`).get(id).n;

function run() {
  // מיגרציה
  const migrated = db.prepare(`SELECT * FROM games WHERE join_code = '1111'`).get();
  check('migration: touched_at backfilled from created_at', migrated && migrated.touched_at === '2020-01-01 10:00:00', migrated);

  const qid = Number(db.prepare(`INSERT INTO questions (text, type, options) VALUES ('שאלה', 'choice', ?)`)
    .run(JSON.stringify([{ text: 'א', percent: 100 }, { text: 'ב', percent: 0 }])).lastInsertRowid);
  const newGame = (name) => game.getGame(game.saveGame(null, { name, question_ids: [qid] }));

  // ---------- משחק פעיל נטוש: מסתיים, הנתונים נשמרים ----------
  const stale = newGame('נטוש');
  game.start(stale.id);
  game.openChapter(stale.id);
  const p1 = game.playerByPhone('0501111111');
  game.joinGame(stale.id, p1.id);
  db.prepare(`INSERT INTO answers (game_id, question_id, player_id, kind, digit, points) VALUES (?, ?, ?, 'answer', 1, 50)`)
    .run(stale.id, qid, p1.id);
  const acc = Number(db.prepare(`INSERT INTO accounts (email, name) VALUES ('o@test.local', 'בעלים')`).run().lastInsertRowid);
  const pur = Number(db.prepare(`INSERT INTO purchases (account_id, kind, status, game_id, valid_until, max_players)
    VALUES (?, 'event', 'paid', ?, ?, 30)`).run(acc, stale.id, Date.now() + DAY).lastInsertRowid);
  age(stale.id);

  // ---------- משחק פעיל עם פעילות אחרונה (תשובה לפני שעה) ----------
  const recent = newGame('פעיל');
  game.start(recent.id);
  game.joinGame(recent.id, p1.id);
  age(recent.id);
  db.prepare(`INSERT INTO answers (game_id, question_id, player_id, kind, digit, created_at) VALUES (?, ?, ?, 'answer', 1, ?)`)
    .run(recent.id, qid, p1.id, tz.stamp(new Date(Date.now() - 60 * 60 * 1000)));

  // ---------- משחק פעיל ישן עם טלפון מחובר ----------
  const online = newGame('מחובר');
  game.start(online.id);
  const p2 = game.playerByPhone('0502222222');
  game.joinGame(online.id, p2.id);
  age(online.id);
  game.touchPresence(online.id, p2.id);

  // ---------- טיוטה ישנה (רדומה) ----------
  const draft = newGame('טיוטה ישנה');
  age(draft.id);

  check('stale live game: idle', game.isIdle(game.getGame(stale.id)));
  check('recent answer: not idle', !game.isIdle(game.getGame(recent.id)));
  check('connected phone: not idle', !game.isIdle(game.getGame(online.id)));

  const ended = game.sweepIdle();
  check('sweep ended only the stale live game', ended.length === 1 && ended[0] === stale.id, ended);
  check('stale game status = ended', game.getGame(stale.id).status === 'ended', game.getGame(stale.id));
  check('stale game: answers/players/chapters kept',
    count('answers', stale.id) === 1 && count('game_players', stale.id) === 1 && count('chapters', stale.id) === 1);
  const p = db.prepare('SELECT * FROM purchases WHERE id = ?').get(pur);
  check('stale game: event pass stays bound and paid', p.game_id === stale.id && p.status === 'paid', p);
  check('recent game still live', game.getGame(recent.id).status === 'live');
  check('online game still live', game.getGame(online.id).status === 'live');
  check('old draft stays a draft (not ended)', game.getGame(draft.id).status === 'draft');
  check('second sweep: nothing to end', game.sweepIdle().length === 0);

  // ---------- טיוטה רדומה: לא מצטרפים אליה, והקוד שלה לא שמור ----------
  const code = game.getGame(draft.id).join_code;
  check('dormant draft: isDormant', game.isDormant(game.getGame(draft.id)));
  check('dormant draft: not found by code', !game.findLiveGameByCode(code));
  check('dormant draft: not found by partial code', (game.findLiveGameByPartialCode(code.slice(1)) || {}).id !== draft.id);
  const fresh = newGame('טיוטה חדשה');
  check('fresh draft: found by code', (game.findLiveGameByCode(fresh.join_code) || {}).id === fresh.id);

  // משחק חדש מקבל בדיוק את הקוד של הטיוטה הרדומה (Math.random מכוון לקוד הזה)
  const realRandom = Math.random;
  Math.random = () => (Number(code) - 1000 + 0.5) / 9000;
  let other;
  try { other = newGame('משחק אחר'); } finally { Math.random = realRandom; }
  check('dormant draft code is reusable by a new game', other.join_code === code, other);
  check('code now leads to the new game', (game.findLiveGameByCode(code) || {}).id === other.id);

  // ---------- בעלי הטיוטה חוזרים: עריכה מעירה אותה עם קוד חדש, ואפשר להפעיל ----------
  game.saveGame(draft.id, { name: 'טיוטה ישנה – נערכה', question_ids: [qid] });
  const woke = game.getGame(draft.id);
  check('edit: draft still editable and awake', woke.status === 'draft' && woke.name === 'טיוטה ישנה – נערכה' && !game.isDormant(woke), woke);
  check('edit: draft got a new code (old one was taken)', woke.join_code !== code && woke.join_code.length === 4, woke);
  check('woken draft found by its new code', (game.findLiveGameByCode(woke.join_code) || {}).id === draft.id);
  check('other game keeps the code', (game.findLiveGameByCode(code) || {}).id === other.id);
  game.start(draft.id);
  check('owner can start the old draft', game.getGame(draft.id).status === 'live');

  // ---------- התחלה של טיוטה רדומה (בלי עריכה) שהקוד שלה נתפס ----------
  const d2 = newGame('טיוטה 2');
  age(d2.id);
  const c2 = game.getGame(d2.id).join_code;
  Math.random = () => (Number(c2) - 1000 + 0.5) / 9000;
  let o2;
  try { o2 = newGame('תופס'); } finally { Math.random = realRandom; }
  game.start(d2.id);
  const s2 = game.getGame(d2.id);
  check('start: dormant draft gets a fresh code if taken', o2.join_code === c2 && s2.status === 'live' && s2.join_code !== c2, { o2, s2 });

  // ---------- פתיחת הלובי (wakeDraft) מעירה טיוטה ----------
  const d3 = newGame('טיוטה 3');
  age(d3.id);
  check('lobby: dormant before', game.isDormant(game.getGame(d3.id)));
  game.wakeDraft(d3.id);
  check('lobby: awake after wakeDraft, same code kept', !game.isDormant(game.getGame(d3.id))
    && (game.findLiveGameByCode(game.getGame(d3.id).join_code) || {}).id === d3.id);

  // ---------- restart של משחק שהסתיים אוטומטית: קוד חדש אם נתפס ----------
  const sc = game.getGame(stale.id).join_code;
  Math.random = () => (Number(sc) - 1000 + 0.5) / 9000;
  let o3;
  try { o3 = newGame('תופס 2'); } finally { Math.random = realRandom; }
  game.restart(stale.id);
  const r3 = game.getGame(stale.id);
  check('restart of auto-ended game: fresh code when taken', o3.join_code === sc && r3.status === 'live' && r3.join_code !== sc, { o3, r3 });

  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} passed`);
  return failed.length === 0;
}

let ok = false;
try {
  ok = run();
} catch (err) {
  console.error(err);
}
try { db.close(); } catch { /* */ }
try { fs.rmSync(TMP, { recursive: true, force: true }); } catch { /* */ }
process.exit(ok ? 0 : 1);
