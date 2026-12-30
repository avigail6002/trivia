// ניהול שחקנים: רשימה, רישום מראש של טלפון ושם, אייקון (תמונה / טקסט וצבע), עריכה ומחיקה
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const express = require('express');
const multer = require('multer');
const { db, AVATAR_DIR } = require('../db');
const multi = require('../services/multi');
const { avatarOf, avatarErrors, iconOf, ownName, seenBy, setOwnName, byName } = require('../services/players');
const { sniffMedia, readHead } = require('../services/mediaType');
const { isAdmin, mustOwnGame } = require('../middleware/auth');
const roster = require('../services/roster');
const archive = require('../services/archive');
const sheet = require('../services/sheet');
const sheetUpload = require('../services/sheetUpload');
const playerSheet = require('../services/playerSheet');

const router = express.Router();

const MIME_EXT = { 'image/png': '.png', 'image/jpeg': '.jpg', 'image/webp': '.webp', 'image/gif': '.gif' };
const MAX_AVATAR_BYTES = 3 * 1024 * 1024;

const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => {
      fs.mkdirSync(AVATAR_DIR, { recursive: true });
      cb(null, AVATAR_DIR);
    },
    filename: (req, file, cb) => cb(null, crypto.randomBytes(16).toString('hex') + MIME_EXT[file.mimetype]),
  }),
  limits: { fileSize: MAX_AVATAR_BYTES, files: 1 },
  fileFilter: (req, file, cb) => {
    if (MIME_EXT[file.mimetype]) return cb(null, true);
    const err = new Error('BAD_TYPE');
    err.code = 'BAD_TYPE';
    cb(err);
  },
});

// המשחקים של השחקן p: שהצטרף אליהם, או שנרשם אליהם מראש ועוד לא התקשר (services/roster.js)
const GAMES_OF = `(SELECT game_id FROM game_players WHERE player_id = p.id UNION SELECT game_id FROM game_invites WHERE player_id = p.id)`;
// שיחק אי פעם (יש תשובות שיימחקו אם השחקן יימחק)
const HAS_RESULTS = 'EXISTS (SELECT 1 FROM answers WHERE player_id = p.id) AS has_results';

// הנקודות של שחקן: התשובות + בונוס הבום של פרקים שניצח (chapters.winner_bonus) – כמו evening_score בלוח המנחה
const PLAYER_SQL = `
  SELECT p.*, ${HAS_RESULTS},
    (SELECT COUNT(*) FROM ${GAMES_OF}) AS games_count,
    COALESCE((SELECT SUM(points) FROM answers WHERE player_id = p.id), 0)
      + COALESCE((SELECT SUM(winner_bonus) FROM chapters WHERE winner_id = p.id), 0) AS total_points
  FROM players p`;

// השחקנים של חלק מהמשחקים, והסיכומים – רק מהמשחקים האלה. cond – תנאי על המשחק (g)
const scopedSql = (cond, extra = '') => `
  SELECT p.*, ${HAS_RESULTS}, ${extra}
    (SELECT COUNT(*) FROM ${GAMES_OF} m JOIN games g ON g.id = m.game_id WHERE ${cond}) AS games_count,
    COALESCE((SELECT SUM(a.points) FROM answers a JOIN games g ON g.id = a.game_id WHERE a.player_id = p.id AND ${cond}), 0)
      + COALESCE((SELECT SUM(c.winner_bonus) FROM chapters c JOIN games g ON g.id = c.game_id WHERE c.winner_id = p.id AND ${cond}), 0) AS total_points
  FROM players p
  WHERE EXISTS (SELECT 1 FROM ${GAMES_OF} m JOIN games g ON g.id = m.game_id WHERE ${cond})`;

function toPlayer(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    phone: row.phone,
    avatar: avatarOf(row),
    avatar_text: row.avatar_text || '',
    avatar_color: row.avatar_color || '',
    games_count: row.games_count ?? 0,
    has_results: Boolean(row.has_results),
    own_name: Boolean(row.own_name),   // השם והאייקון של החשבון הזה בלבד (המספר רשום גם אצל חשבון אחר)
    waiting: Boolean(row.waiting),   // ברשימה של משחק אחד: נרשם מראש ועוד לא התקשר
    total_points: row.total_points ?? 0,
    created_at: row.created_at,
  };
}

// לקוח (לא מנהלת) רואה רק שחקנים שהשתתפו במשחקים שלו, והסיכומים – רק מהמשחקים שלו
const OWNED_SQL = scopedSql('g.owner_id = $owner');
const GAME_SQL = scopedSql('g.id = $game', 'NOT EXISTS (SELECT 1 FROM game_players WHERE game_id = $game AND player_id = p.id) AS waiting,');

const getPlayer = (id) => toPlayer(db.prepare(`${PLAYER_SQL} WHERE p.id = ?`).get(id));
const getOwnedPlayer = (id, owner) => toPlayer(seenBy(owner, db.prepare(`${OWNED_SQL} AND p.id = $id`).get({ owner, id })));
const viewPlayer = (req, id) => (isAdmin(req) ? getPlayer(id) : getOwnedPlayer(id, req.account.id));

// לקוח רשאי לשנות / למחוק שחקן רק אם השחקן השתתף במשחקים שלו (אחרת 404), ורק אם לא השתתף במשחקים של אחרים (409)
function guardPlayer(req, res, id) {
  if (isAdmin(req)) return true;
  const owner = req.account.id;
  const { mine, shared } = roster.relationOf(id, owner);
  if (!mine) { res.status(404).json({ error: 'השחקן לא נמצא' }); return false; }
  if (shared) { res.status(409).json({ error: 'השחקן משתתף גם במשחקים של חשבונות אחרים, ולכן אי אפשר להעלות לו תמונה. אפשר לבחור לו אייקון' }); return false; }
  return true;
}

function adminOnly(req, res) {
  if (isAdmin(req)) return true;
  res.status(403).json({ error: 'אין הרשאה' });
  return false;
}

function removeAvatarFile(file) {
  if (!file) return;
  const full = path.join(AVATAR_DIR, path.basename(file));
  fs.rm(full, { force: true }, () => {});
}

function readBody(body = {}) {
  const phone = String(body.phone || '').replace(/\D/g, '');
  const name = String(body.name || '').trim();
  const text = String(body.avatar_text ?? '').trim();
  const avatar_text = iconOf(text)?.e || text;
  const avatar_color = String(body.avatar_color ?? '').trim();
  const errors = [];
  if (phone.length < 9 || phone.length > 10) errors.push('מספר הטלפון חייב להכיל 9 או 10 ספרות');
  if (!name) errors.push('חסר שם');
  if (name.length > 40) errors.push('השם ארוך מדי');
  errors.push(...avatarErrors(avatar_text, avatar_color));
  return { phone, name, avatar_text, avatar_color, error: errors.join(' · ') };
}

// ברירת המחדל לכולם (גם למנהלת): רק השחקנים מהמשחקים שלי. ?game=<מזהה> – של משחק אחד (רק לבעליו / למנהלת).
// ?games= – המשחקים שלי, בבחירה מרובה (services/multi.js): מי שהיה באחד מהם, או כולם חוץ ממי שהיה בהם. הסיכומים – מכל המשחקים שלי.
// למנהלת בלבד: ?owner=all (כל המערכת), ?owner=<מזהה חשבון>, ?owner=none (רשומים שאינם באף משחק)
router.get('/', (req, res) => {
  // seen – השמות והאייקונים כמו שהחשבון הזה רואה אותם (null = הפרטים הכלליים)
  const list = (sql, params, seen = null) => res.json(db.prepare(sql).all(...(params ? [params] : [])).map((p) => seenBy(seen, p)).sort(byName).map(toPlayer));
  if (req.query.game) {
    try {
      const g = mustOwnGame(req, req.query.game);
      return list(GAME_SQL, { game: g.id }, g.owner_id);
    } catch (err) {
      if (!err.status) console.error(err);
      return res.status(err.status || 500).json({ error: err.status ? err.message : 'שגיאה בשרת' });
    }
  }
  const games = multi.parse(req.query.games, (x) => /^\d{1,15}$/.test(x));
  if (games) {
    const inGames = `EXISTS (SELECT 1 FROM ${GAMES_OF} m WHERE m.game_id IN (${games.list.map(Number).join(',')}))`;
    return list(`${OWNED_SQL} AND ${games.not ? 'NOT ' : ''}${inGames}`, { owner: req.account.id }, req.account.id);
  }
  const owner = isAdmin(req) ? String(req.query.owner || '') : '';
  if (owner === 'all') return list(PLAYER_SQL);
  if (owner === 'none') return list(`${PLAYER_SQL} WHERE NOT EXISTS (SELECT 1 FROM ${GAMES_OF})`);
  const of = /^\d+$/.test(owner) ? Number(owner) : req.account.id;
  list(OWNED_SQL, { owner: of }, of);
});

// ---------- שחקנים מאקסל ----------
router.get('/template.xlsx', (req, res) => sheet.sendXlsx(res, 'players-template.xlsx', playerSheet.template()));

// קריאת קובץ שחקנים (xlsx / csv) לתצוגה לפני ההוספה – לא שומר דבר. השמירה: POST /api/games/:id/players
router.post('/parse-file', sheetUpload, (req, res) => {
  try {
    res.json({ rows: playerSheet.parsePlayers(req.file.buffer) });
  } catch (err) {
    sendError(res, err);
  }
});

// האייקונים שתפוסים בידי שחקנים אחרים במשחקים של השחקן (לבחירת אייקון על ידי המנחה). ?game= – גם במשחק הזה
router.get('/:id/icons', (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!viewPlayer(req, id)) return res.status(404).json({ error: 'השחקן לא נמצא' });
    res.json({ taken: [...takenIcons(req, id, req.query.game).keys()] });
  } catch (err) {
    sendError(res, err);
  }
});

const takenIcons = (req, id, game) => roster.takenIcons(id, {
  owner: isAdmin(req) ? null : req.account.id,
  gameId: game ? mustOwnGame(req, game).id : null,
});

function sendError(res, err) {
  if (!err.status) console.error(err);
  res.status(err.status || 500).json({ error: err.status ? err.message : 'שגיאה בשרת' });
}

// רישום מראש של שחקן – למנהלת בלבד (שחקן הוא רשומה גלובלית לפי טלפון)
router.post('/', (req, res) => {
  if (!adminOnly(req, res)) return;
  const { phone, name, avatar_text, avatar_color, error } = readBody(req.body);
  if (error) return res.status(400).json({ error });
  if (db.prepare('SELECT 1 FROM players WHERE phone = ?').get(phone)) {
    return res.status(409).json({ error: 'מספר הטלפון כבר רשום' });
  }
  const r = db.prepare('INSERT INTO players (phone, name, avatar_text, avatar_color) VALUES (?, ?, ?, ?)')
    .run(phone, name, avatar_text, avatar_color);
  res.status(201).json(getPlayer(Number(r.lastInsertRowid)));
});

// החשבון שהשם והאייקון אצלו הם אלה שעורכים: לקוח – הוא עצמו; מנהלת – בעל המשחק (game_id), או היא עצמה כשערכה שורה עם own_name
function editScope(req) {
  if (!isAdmin(req)) return req.account.id;
  if (req.body?.game_id) return mustOwnGame(req, req.body.game_id).owner_id;
  return req.body?.own_name === true ? req.account.id : null;
}

// remove_image: true – מסיר את התמונה באותה שמירה. game_id (לא חובה) – לבדוק שהאייקון פנוי גם במשחק הזה.
// שחקן שרשום גם אצל חשבון אחר: השם והאייקון נשמרים רק אצל החשבון שעורך (player_names), והטלפון לא משתנה
router.put('/:id', (req, res) => {
  const id = Number(req.params.id);
  let scope;
  try { scope = editScope(req); } catch (err) { return sendError(res, err); }
  const rel = roster.relationOf(id, req.account.id);
  if (!isAdmin(req) && !rel.mine) return res.status(404).json({ error: 'השחקן לא נמצא' });
  const own = Boolean(ownName(scope, id)) || (!isAdmin(req) && rel.shared);
  const { phone, name, avatar_text, avatar_color, error } = readBody(req.body);
  if (error) return res.status(400).json({ error });
  const old = seenBy(scope, db.prepare('SELECT * FROM players WHERE id = ?').get(id));
  if (!old) return res.status(404).json({ error: 'השחקן לא נמצא' });
  if (own && !isAdmin(req) && phone !== old.phone) {
    return res.status(409).json({ error: 'השחקן רשום גם אצל חשבון אחר, ולכן אפשר לשנות אצלך רק את השם והאייקון ולא את הטלפון' });
  }
  const removeImage = req.body?.remove_image === true && Boolean(old.avatar_file);
  if (db.prepare('SELECT 1 FROM players WHERE phone = ? AND id <> ?').get(phone, id)) {
    return res.status(409).json({ error: 'מספר הטלפון כבר רשום לשחקן אחר' });
  }
  // אייקון מהרשימה (חדש, או כזה שהתמונה הסתירה עד עכשיו) – רק אם הוא פנוי אצל שאר השחקנים במשחק
  if (iconOf(avatar_text) && (avatar_text !== old.avatar_text || removeImage)) {
    let holder;
    try {
      holder = takenIcons(req, id, req.body?.game_id).get(avatar_text);
    } catch (err) {
      return sendError(res, err);
    }
    if (holder) return res.status(409).json({ error: `האייקון כבר נבחר על ידי ${holder}. בחרו אייקון אחר` });
  }
  if (own) {
    setOwnName(scope, id, { name, avatar_text, avatar_color });
    if (phone !== old.phone) db.prepare('UPDATE players SET phone = ? WHERE id = ?').run(phone, id);
  } else {
    db.prepare('UPDATE players SET phone = ?, name = ?, avatar_text = ?, avatar_color = ?, avatar_file = ? WHERE id = ?')
      .run(phone, name, avatar_text, avatar_color, removeImage ? null : old.avatar_file, id);
    if (removeImage) removeAvatarFile(old.avatar_file);
  }
  notifyPlayerGames(id);
  res.json(viewPlayer(req, id));
});

// העלאת תמונת אייקון (שדה file)
router.post('/:id/avatar', (req, res) => {
  const id = Number(req.params.id);
  if (!guardPlayer(req, res, id)) return;
  upload.single('file')(req, res, (err) => {
    if (err) {
      if (req.file) removeAvatarFile(req.file.filename);
      const message = err.code === 'LIMIT_FILE_SIZE' ? 'התמונה גדולה מדי (עד 3MB)'
        : err.code === 'BAD_TYPE' ? 'אפשר להעלות רק תמונה מסוג png, jpg, webp או gif'
        : 'שגיאה בהעלאת התמונה';
      return res.status(400).json({ error: message });
    }
    if (!req.file) return res.status(400).json({ error: 'לא נבחרה תמונה' });
    // אבטחה: התוכן חייב להיות תמונה אמיתית מהסוג שהוצהר (לא רק הסוג שהדפדפן שלח)
    let sniffed = null;
    try { sniffed = sniffMedia(readHead(req.file.path)); } catch { sniffed = null; }
    if (!sniffed || !MIME_EXT[sniffed.mime]) {
      removeAvatarFile(req.file.filename);
      return res.status(400).json({ error: 'אפשר להעלות רק תמונה מסוג png, jpg, webp או gif' });
    }
    // הסיומת לפי התוכן (למשל JPG שהדפדפן סימן כ-PNG)
    if (path.extname(req.file.filename) !== MIME_EXT[sniffed.mime]) {
      const fixed = path.basename(req.file.filename, path.extname(req.file.filename)) + MIME_EXT[sniffed.mime];
      try {
        fs.renameSync(path.join(AVATAR_DIR, req.file.filename), path.join(AVATAR_DIR, fixed));
        req.file.filename = fixed;
      } catch {
        removeAvatarFile(req.file.filename);
        return res.status(500).json({ error: 'שגיאה בהעלאת התמונה' });
      }
    }
    const old = db.prepare('SELECT avatar_file FROM players WHERE id = ?').get(id);
    if (!old) {
      removeAvatarFile(req.file.filename);
      return res.status(404).json({ error: 'השחקן לא נמצא' });
    }
    db.prepare('UPDATE players SET avatar_file = ? WHERE id = ?').run(req.file.filename, id);
    removeAvatarFile(old.avatar_file);
    notifyPlayerGames(id);
    res.json(viewPlayer(req, id));
  });
});

router.delete('/:id/avatar', (req, res) => {
  const id = Number(req.params.id);
  if (!guardPlayer(req, res, id)) return;
  const old = db.prepare('SELECT avatar_file FROM players WHERE id = ?').get(id);
  if (!old) return res.status(404).json({ error: 'השחקן לא נמצא' });
  db.prepare('UPDATE players SET avatar_file = NULL WHERE id = ?').run(id);
  removeAvatarFile(old.avatar_file);
  notifyPlayerGames(id);
  res.json(viewPlayer(req, id));
});

// שם / אייקון ששונו מופיעים מיד במסך ההקרנה ובלוח המנחה של המשחקים שהשחקן בהם
function notifyPlayerGames(id) {
  const game = require('../services/game');
  for (const g of roster.gamesOf(id)) game.notify(g.id);
}

// עדכון המסכים של משחקים פעילים אחרי שינוי מרוכז בשחקנים
function notifyLiveGames() {
  const game = require('../services/game');
  for (const { id } of db.prepare(`SELECT id FROM games WHERE status = 'live'`).all()) game.notify(id);
}

// איפוס האייקונים של כל השחקנים: תמונות, מילים וצבעים – כולם חוזרים לאייקון האוטומטי (לפי השם)
router.post('/reset-icons', (req, res) => {
  if (!adminOnly(req, res)) return;
  const files = db.prepare('SELECT avatar_file FROM players WHERE avatar_file IS NOT NULL').all();
  const r = db.prepare(`UPDATE players SET avatar_text = '', avatar_color = '', avatar_file = NULL`).run();
  for (const f of files) removeAvatarFile(f.avatar_file);
  notifyLiveGames();
  res.json({ ok: true, changed: r.changes });
});

// בחירת אייקונים אוטומטית לשחקנים: { ids, game_id, replace } – ראו roster.autoIcons
router.post('/auto-icons', (req, res) => {
  try {
    const gameId = req.body?.game_id ? mustOwnGame(req, req.body.game_id).id : null;
    res.json(roster.autoIcons(req.body?.ids, { owner: isAdmin(req) ? null : req.account.id, gameId, replace: req.body?.replace === true, view: req.account.id }));
  } catch (err) {
    sendError(res, err);
  }
});

// איפוס נקודות של שחקנים בכל המשחקים שלהם: { ids, all } – בלי all: רק במשחקים שלי; all (למנהלת בלבד): בכל המשחקים, גם של הלקוחות.
// התשובות, ההדחות והניצחונות בפרקים נשארים. לאיפוס במשחק אחד: POST /api/games/:id/players/reset-points
router.post('/reset-points', (req, res) => {
  const ids = req.body?.ids;
  if (!Array.isArray(ids)) return res.status(400).json({ error: 'רשימת השחקנים לא תקינה' });
  const all = req.body?.all === true;
  if (all && !adminOnly(req, res)) return;
  try {
    res.json(roster.resetPoints(ids, { owner: all ? null : req.account.id }));
  } catch (err) {
    sendError(res, err);
  }
});

// מחיקת כל השחקנים – כולל ההשתתפות, התשובות והניקוד שלהם בכל המשחקים. דורש אישור מפורש.
// כל שחקן עובר לארכיון עם כל אלה (services/archive.js) – משם אפשר לשחזר או למחוק לצמיתות
router.post('/delete-all', (req, res) => {
  if (!adminOnly(req, res)) return;
  if (req.body?.confirm !== 'DELETE_ALL') return res.status(400).json({ error: 'חסר אישור למחיקה' });
  let deleted = 0;
  try {
    archive.tx(() => {
      for (const { id } of db.prepare('SELECT id FROM players ORDER BY id').all()) {
        if (roster.archivePlayer(id, { reason: 'admin', by: req.account })) deleted += 1;
      }
      // שאריות בלי שחקן (לא אמורות להיות – ON DELETE CASCADE): כמו קודם, הניקוד של כל המשחקים מתאפס
      db.exec('DELETE FROM answers');
      db.exec('DELETE FROM chapter_players');
      db.exec('DELETE FROM game_players');
      db.exec('UPDATE chapters SET winner_id = NULL, winner_bonus = 0');
    });
  } catch (e) {
    console.error(e);
    return res.status(500).json({ error: 'המחיקה נכשלה. לא נמחק דבר.' });
  }
  notifyLiveGames();
  res.json({ ok: true, deleted });
});

// מחיקה מרובה: { ids, with_results } – with_results: גם מי ששיחק, כולל התשובות והניקוד שלו
router.post('/bulk-delete', (req, res) => {
  try {
    res.json(roster.deletePlayers(req.body?.ids, { owner: isAdmin(req) ? null : req.account.id, withResults: req.body?.with_results === true, by: req.account }));
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'המחיקה נכשלה. לא נמחק דבר.' });
  }
});

router.delete('/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!guardPlayer(req, res, id)) return;
  const { n } = db.prepare('SELECT COUNT(*) AS n FROM answers WHERE player_id = ?').get(id);
  if (n) return res.status(409).json({ error: 'לשחקן יש תשובות במשחקים קודמים ולכן אי אפשר למחוק אותו' });
  // מחיקה = העברה לארכיון של המנהלת (התמונה נשארת בדיסק עד מחיקה לצמיתות)
  const admin = isAdmin(req);
  const archiveId = roster.archivePlayer(id, { reason: admin ? 'admin' : 'customer', by: req.account, owner: admin ? null : req.account });
  if (!archiveId) return res.status(404).json({ error: 'השחקן לא נמצא' });
  res.json({ ok: true });
});

module.exports = router;
