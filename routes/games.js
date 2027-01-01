// ניהול משחקים (פריטים, פרקים, הגדרות) ושליטה במהלך המשחק (לוח המנחה) – SPEC-v3 סעיף 14.2
const express = require('express');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const multer = require('multer');
const { db, BRAND_DIR } = require('../db');
const { imageInfo } = require('../services/imageInfo');
const rl = require('../services/rateLimit');
const game = require('../services/game');
const waitPages = require('../services/waitPages');
const purchases = require('../services/purchases');
const squads = require('../services/squads');
const accounts = require('../services/accounts');
const roster = require('../services/roster');
const archive = require('../services/archive');
const runs = require('../services/gameRuns');
const big = require('../services/bigGames');
const { isAdmin, mustOwnGame, mustEditGame, mustRunGame, isEditor, isRunner, requireAdmin } = require('../middleware/auth');

const router = express.Router();
const { GameError } = game;

// עוטף פעולה: מחזיר JSON או שגיאה בעברית
const handle = (fn) => (req, res) => {
  try {
    res.json(fn(req) ?? { ok: true });
  } catch (err) {
    if (!err.status) console.error(err);
    const body = { error: err.status ? err.message : 'שגיאה בשרת' };
    if (err.need_purchase) body.need_purchase = true;
    if (err.unfinished) body.unfinished = err.unfinished;
    res.status(err.status || 500).json(body);
  }
};

const gameId = (req) => Number(req.params.id);
// locked: הלובי נעול עד תשלום / קופון (purchases.gameLocked), ואז גם קוד ההצטרפות לא נחשף.
// המנהלת יכולה לפתוח כל לובי – אצלה אף משחק אינו נעול
const lockedFor = (req, g) => !isAdmin(req) && purchases.gameLocked(g);
// פרטי החבילה ומפתח המסך – רק לבעל המשחק / למנהלת (לא במסך ההקרנה הציבורי)
const ownerFields = (req, id) => {
  const g = game.getGame(id);
  if (g && byRunner(req, g)) return { screen_key: g.screen_key, locked: false, can_edit: isEditor(req.account.id, id) };
  return g ? { screen_key: g.screen_key, max_players: game.limitOf(g) || null, plan: g.plan, owner_id: g.owner_id, locked: lockedFor(req, g) } : {};
};
const hostSnapshot = (req) => {
  game.wakeDraft(gameId(req)); // פתיחת הלובי של טיוטה = פעילות (ראו game.isDormant)
  const extra = ownerFields(req, gameId(req));
  const snap = game.snapshot(gameId(req), { host: true });
  return { ...(extra.locked ? purchases.hideJoinCode(snap) : snap), ...extra, waiting: snap.squads ? squads.waiting(gameId(req)) : roster.waiting(gameId(req)) };
};
const detail = (req, id) => {
  // המוסד: בלי קוד ההצטרפות, מפתח המסך ופרטי החבילה
  if (byEditor(req, id)) return { ...game.gameDetail(id), join_code: null, big: true, editor: true };
  const extra = ownerFields(req, id);
  const d = { ...game.gameDetail(id), ...extra };
  if (big.isBig(id)) d.big = true;
  return extra.locked ? { ...d, join_code: null } : d;
};

// מוסד שקיבל הרשאת הפעלה (big_games.self_run)
const byRunner = (req, g) => !isAdmin(req) && g.owner_id !== req.account.id && isRunner(req.account.id, g.id);

// כל נתיב עם :id – רק לבעל המשחק או למנהלת (אחרת 404). המוסד – קריאה ושמירה של המשחק עצמו, ועם הרשאת הפעלה גם לוח ההפעלה (RUN)
const byEditor = (req, id) => !isAdmin(req) && isEditor(req.account.id, id) && game.mustGame(id).owner_id !== req.account.id;
router.param('id', (req, res, next, id) => {
  try {
    const sub = req.path.slice(id.length + 2);   // 'host', 'start'… ; ריק – המשחק עצמו
    const guard = !sub && ['GET', 'PUT'].includes(req.method) ? mustEditGame : RUN.has(`${req.method} ${sub}`) ? mustRunGame : mustOwnGame;
    guard(req, id);
    next();
  } catch (err) {
    res.status(err.status || 500).json({ error: err.status ? err.message : 'שגיאה בשרת' });
  }
});

// רשימת המשחקים של החשבון. מנהלת: ?owner=all (כולם) או ?owner=<מזהה חשבון>
router.get('/', handle((req) => {
  const withLock = (list) => list.map((g) => (lockedFor(req, g) ? { ...g, locked: true, join_code: null } : { ...g, locked: false }));
  if (!isAdmin(req)) return withLock(game.listGames(req.account.id));
  const o = String(req.query.owner || '');
  // המשחקים המורחבים – בדף משלהם (routes/bigGames.js)
  const list = game.listGames(o === 'all' ? null : /^\d+$/.test(o) ? Number(o) : req.account.id).filter((g) => !big.isBig(g.id));
  const emails = new Map(db.prepare('SELECT id, email FROM accounts').all().map((a) => [a.id, a.email]));
  return withLock(list).map((g) => ({ ...g, owner_email: emails.get(g.owner_id) || '' }));
}));

// קבצי יומן ימות (לכל המשחקים): רשימה ומחיקת ימים ישנים – למנהלת בלבד
router.get('/logs/files', requireAdmin, handle(() => require('./yemot').logFileInfo()));
router.delete('/logs/files', requireAdmin, handle((req) => {
  const before = String(req.query.before || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(before)) throw new GameError('תאריך לא תקין');
  return { removed: require('./yemot').deleteLogsBefore(before) };
}));

router.post('/', handle((req) => detail(req, game.saveGame(null, req.body || {}, { ownerId: req.account.id, checkOwner: !isAdmin(req) }))));

// העלאת לוגו אישי למשחק (multipart: logo) – PNG / JPG / GIF עד 3MB. מחזיר { file }, שנשמר בהגדרות המשחק (settings.logo).
// הסוג נקבע לפי תוכן הקובץ; השם = התוכן, ולכן העלאה חוזרת של אותו לוגו לא תופסת מקום נוסף
const logoUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 3 * 1024 * 1024, files: 1 } }).single('logo');
router.post('/logo', (req, res) => {
  if (!rl.hit('game-logo', req.account.id, 30, 60 * 60 * 1000)) return res.status(429).json({ error: 'הועלו יותר מדי קבצים. נסו שוב מאוחר יותר' });
  logoUpload(req, res, (err) => {
    const no = (error) => res.status(400).json({ error });
    if (err) return no(err.code === 'LIMIT_FILE_SIZE' ? 'התמונה גדולה מדי (עד 3MB)' : 'העלאת התמונה נכשלה');
    if (!req.file) return no('בחרו קובץ תמונה');
    const info = imageInfo(req.file.buffer);
    if (!info) return no('הלוגו צריך להיות תמונת PNG, JPG או GIF');
    if (info.width < 40 || info.height < 40 || info.width > 5000 || info.height > 5000) return no('מידות הלוגו אינן מתאימות (בין 40 ל-5000 פיקסלים)');
    const file = `game-logo-${crypto.createHash('sha256').update(req.file.buffer).digest('hex').slice(0, 24)}${info.ext}`;
    try {
      fs.writeFileSync(path.join(BRAND_DIR, file), req.file.buffer);
    } catch (e) {
      console.error('game logo', e);
      return res.status(500).json({ error: 'שמירת הלוגו נכשלה' });
    }
    return res.status(201).json({ file });
  });
});

router.get('/:id', handle((req) => detail(req, gameId(req))));

// להתחיל בלי השאלות שמחכות לתשובה: הן יוצאות מהמשחק ונשארות במאגר
router.post('/:id/drop-unfinished', handle((req) => ({ removed: game.dropUnfinished(gameId(req)) })));
router.put('/:id', handle((req) => {
  const editor = byEditor(req, gameId(req));
  if (editor && game.mustGame(gameId(req)).status !== 'draft') throw new GameError('המשחק כבר התחיל, ולכן אי אפשר לערוך אותו');
  // הרשאת עריכה: אפשר להוסיף רק שאלות מהמאגר של מי שעורך. מה שכבר במשחק נשאר
  return detail(req, game.saveGame(gameId(req), req.body || {}, { checkOwner: !isAdmin(req), bankId: editor ? req.account.id : null }));
}));

// מחיקה = העברה לארכיון של המנהלת, עם הפרקים, המשתתפים והתשובות (services/archive.js). משם אפשר לשחזר או למחוק לצמיתות
router.delete('/:id', handle((req) => {
  const g = game.mustGame(gameId(req));
  if (g.status === 'live') throw new GameError('אי אפשר למחוק משחק פעיל. יש לסיים אותו קודם');
  const mine = g.owner_id === req.account.id;
  archive.move('game', g.id, { reason: isAdmin(req) && !mine ? 'admin' : 'customer', by: req.account, owner: mine ? req.account : null });
  game.forget(g.id);
}));

// ---------- לוח המנחה ----------
router.get('/:id/host', handle(hostSnapshot));

const ACTIONS = {
  start: 'start', chapter: 'openChapter', next: 'next', close: 'close', open_estimate: 'openEstimate',
  reveal: 'reveal', end: 'end', reset: 'reset', restart: 'restart', back: 'back', pause: 'pause', resume: 'resume', replay_options: 'replayOptions',
};
// מה שמסך ההפעלה של משחק מורחב צריך (client/src/big/BigHost.jsx)
const RUN = new Set(['GET host', 'GET wait', ...[...Object.keys(ACTIONS), 'leaderboard', 'jump', 'auto', 'wait'].map((x) => `POST ${x}`)]);
// אבטחה: בדיקת זכאות אחת לכל פעולה שמשנה את מצב המשחק (לא רק ב-start).
// משחק נעול (טיוטה שבעליו בלי מנוי / כרטיס / קופון / ניסיון) – כל פעולה כזו מחזירה 402 והמשחק נשאר טיוטה נעולה.
// reset בטוח (מחזיר לטיוטה) ולכן מותר. start מטפל בזכאות בעצמו (צורך את הכרטיס בתוך הטרנזקציה)
const ENTITLEMENT_FREE = new Set(['reset']);
function requireEntitlement(req, route) {
  if (isAdmin(req) || ENTITLEMENT_FREE.has(route)) return;
  const g = game.mustGame(gameId(req));
  // restart מחזיר משחק שהסתיים לפעילות – רק כשעדיין יש זכאות (כרטיס בתוקף / מנוי / ניסיון)
  const ownerCantRun = route === 'restart' && !purchases.canStart(accounts.byId(g.owner_id), g);
  if (purchases.gameLocked(g) || ownerCantRun) {
    throw new purchases.BillingError(purchases.NEED_PURCHASE, 402, { need_purchase: true });
  }
}

// הפעלה של טיוטה, או התחלה מחדש. הזכאות (מנוי / כרטיס אירוע / ניסיון) ומגבלת השחקנים נקבעות יחד עם ההפעלה:
// אם ההפעלה נכשלת הכרטיס לא נצרך. גם התחלה מחדש נבדקת מההתחלה – אחרת משחק ישן היה ממשיך עם החבילה שפגה
function startGame(req, route) {
  game.tx(() => {
    const g = game.mustGame(gameId(req));
    const again = route === 'restart' && g.status !== 'draft';
    if (!again && g.status !== 'draft') throw new GameError('המשחק כבר התחיל');
    if (!again && !game.items(g.id).length) throw new GameError('אין שאלות במשחק. אפשר להוסיף שאלות בעריכת המשחק');
    if (isAdmin(req) || byRunner(req, g)) purchases.prepareAdminStart(g);   // משחק של מוסד: בלי חבילה, לפי המספר שהמנהלת קבעה
    else purchases.prepareStart(g, req.account);
    // הריצה הקודמת נשמרת ב"ריצות קודמות" – ונרשם מי התחיל מחדש
    if (again) game.restart(g.id, req.account);
    else game.start(g.id);
  });
}

for (const [route, fn] of Object.entries(ACTIONS)) {
  router.post(`/:id/${route}`, handle((req) => {
    if (route !== 'start') requireEntitlement(req, route);
    if (route === 'start' || route === 'restart') startGame(req, route);
    // איפוס: הריצה נשמרת ב"ריצות קודמות" – ונרשם מי איפס
    else game[fn](gameId(req), ...(route === 'reset' ? [req.account] : []));
    return hostSnapshot(req);
  }));
}

router.post('/:id/leaderboard', handle((req) => {
  requireEntitlement(req, 'leaderboard');
  game.toggleLeaderboard(gameId(req), req.body && req.body.show);
  return hostSnapshot(req);
}));

// לעריכת דף ההמתנה: הנוסח הכללי, והרקעים שהועלו ואפשר לבחור במשחק הזה
router.get('/:id/wait', handle((req) => ({ base: waitPages.base(), uploads: waitPages.uploads(gameId(req)) })));

// דף ההמתנה במסך ההקרנה: { show?: true/false, page?: { before, break, end: { title, text, backdrop }, join, site } }.
// site (כתובת האתר במסך הסיום) – רק המנהלת משנה. בלי בדיקת זכאות: הדף רק מכסה את המסך, וההקפאה שהוא משחרר היא שלו
router.post('/:id/wait', handle((req) => {
  const { show, page } = req.body || {};
  if (page) game.saveWait(gameId(req), page, { admin: isAdmin(req) });
  if (show !== undefined) game.showWait(gameId(req), show);
  return hostSnapshot(req);
}));

// מסך בחירת האייקונים: { show: true/false }
router.post('/:id/avatars', handle((req) => {
  requireEntitlement(req, 'avatars');
  game.toggleAvatarPick(gameId(req), req.body && req.body.show);
  return hostSnapshot(req);
}));

// מעבר ישיר לשאלה: { index } – מספר הפריט במשחק (0..), קדימה או אחורה, גם לפרק אחר
router.post('/:id/jump', handle((req) => {
  requireEntitlement(req, 'jump');
  game.jump(gameId(req), req.body && req.body.index);
  return hostSnapshot(req);
}));

// ריצה אוטומטית: { on: true/false } – עצירה / המשך מלוח המנחה
router.post('/:id/auto', handle((req) => {
  requireEntitlement(req, 'auto');
  game.setAutoRun(gameId(req), req.body && req.body.on);
  return hostSnapshot(req);
}));

// ---------- שאלות קבוצתיות ("אש נגד קרח", docs/SPEC-teams.md B6) – כל פעולה מחזירה את לוח המנחה ----------
// העברה: { player_ids: [], team: 'fire' | 'ice' | null } – גם לרשומים מראש. לא בזמן סבב
router.post('/:id/teams/move', handle((req) => {
  requireEntitlement(req, 'teams');
  game.teamsMove(gameId(req), req.body?.player_ids, req.body?.team === undefined ? undefined : req.body.team);
  return hostSnapshot(req);
}));
// חלוקה מחדש: { how: 'random' (הגרלה שווה) | 'join' (לסירוגין לפי סדר ההצטרפות) }. לא בזמן סבב
router.post('/:id/teams/shuffle', handle((req) => {
  requireEntitlement(req, 'teams');
  game.teamsShuffle(gameId(req), req.body?.how || 'random');
  return hostSnapshot(req);
}));
// מסך הקבוצות במסך ההקרנה: { show: true/false }
router.post('/:id/teams/show', handle((req) => {
  requireEntitlement(req, 'teams');
  game.teamsShow(gameId(req), req.body?.show);
  return hostSnapshot(req);
}));
// אופן החלוקה ומי משחק: { mode?: 'auto' | 'manual' | 'draw', who?: 'all' | 'active' }
router.post('/:id/teams/mode', handle((req) => {
  requireEntitlement(req, 'teams');
  game.teamsMode(gameId(req), { mode: req.body?.mode, who: req.body?.who });
  return hostSnapshot(req);
}));
// הארכת הסבב החי: { sec: 30 } (5–300). סיום הסבב והכרעה – POST /:id/reveal
router.post('/:id/team/extend', handle((req) => {
  requireEntitlement(req, 'team');
  game.teamExtend(gameId(req), req.body?.sec ?? 30);
  return hostSnapshot(req);
}));

// ---------- רישום שחקנים מראש ----------
// הוספה: { players: [{name, phone, team?}], player_ids: [], team? } · הסרה של מי שעוד לא התקשר: { player_ids: [] }
// team (שאלות קבוצתיות): 'fire' | 'ice' | 'auto' – לכל שורה; team ברמת הבקשה – לשחקנים שב-player_ids
router.post('/:id/players', handle((req) => rosterOut(roster.addToGame(game.mustGame(gameId(req)),
  { rows: req.body?.players, ids: req.body?.player_ids, team: req.body?.team }, isAdmin(req) ? null : req.account.id))));
function rosterOut({ ids, ...r }) { return r; }
router.post('/:id/players/remove', handle((req) => roster.removeFromGame(game.mustGame(gameId(req)), req.body?.player_ids)));
// איפוס נקודות במשחק: { player_ids: [] } – השחקנים האלה; בלי player_ids – כל שחקני המשחק
router.post('/:id/players/reset-points', handle((req) => {
  const ids = req.body?.player_ids;
  if (ids !== undefined && !Array.isArray(ids)) throw new GameError('רשימת השחקנים לא תקינה');
  return game.resetPoints(gameId(req), ids ?? null);
}));

// ---------- יומן ותוצאות: כל ההקשות והניקוד של המשחק (קריאה בלבד) ----------
const yemotLog = () => require('./yemot');
// press_log_days – כמה ימים נשמר יומן ההקשות של ימות (לטקסט בלשונית הניקוי)
// שאלת מילה: לכל הקשה גם הניחוש כמילה (game.reportWords); לכל פריט – האופן
router.get('/:id/report', handle((req) => {
  const rep = game.reportWords(runs.report(gameId(req)));
  return { ...(ownerFields(req, gameId(req)).locked ? purchases.hideJoinCode(rep) : rep), press_log_days: yemotLog().KEEP_DAYS };
}));

// ---------- ריצות קודמות: התוצאות שנשמרו באיפוס / בהתחלה מחדש (services/gameRuns.js) ----------
router.get('/:id/runs', handle((req) => { game.mustGame(gameId(req)); return runs.list(gameId(req)); }));
router.get('/:id/runs/:runId', handle((req) => ({ ...game.reportWords(runs.get(gameId(req), req.params.runId)), press_log_days: yemotLog().KEEP_DAYS })));

// מחיקת ריצה – לארכיון (המנהלת יכולה לשחזר או למחוק לצמיתות משם)
router.delete('/:id/runs/:runId', handle((req) => {
  const g = game.mustGame(gameId(req));
  const mine = g.owner_id === req.account.id;
  const owner = mine ? req.account : (g.owner_id ? accounts.byId(g.owner_id) : null);
  return runs.remove(g.id, req.params.runId, { reason: isAdmin(req) && !mine ? 'admin' : 'customer', by: req.account, owner });
}));

// "ניקוי יומן ההקשות" = הסתרה: הקשות מלפני רגע הניקוי לא מוצגות ללקוח. המנהלת רואה הכול (מסומן hidden).
// שום דבר לא נמחק מהקבצים – הם נמחקים רק אוטומטית אחרי 90 יום (routes/yemot.js)
const hiddenBefore = (id) => Number(db.prepare('SELECT before_ms FROM yemot_log_hides WHERE game_id = ?').get(id)?.before_ms) || 0;
function visiblePresses(req, list) {
  const hide = hiddenBefore(gameId(req));
  if (!hide) return list;
  return isAdmin(req) ? list.map((e) => (Number(e.t) < hide ? { ...e, hidden: true } : e)) : list.filter((e) => Number(e.t) >= hide);
}

// ההקשות מימות של המשחק, מכל קבצי היומן (החדש קודם): של הריצה הנוכחית, או ?run=<ריצה קודמת>
router.get('/:id/presses', handle((req) => {
  game.mustGame(gameId(req));
  const { from, to } = runs.pressWindow(gameId(req), req.query.run);
  return visiblePresses(req, yemotLog().readAllFor(gameId(req)).filter((e) => Number(e.t) >= from && Number(e.t) < to)).reverse();
}));
// ניקוי יומן ההקשות של המשחק: מסתיר את מה שנרשם עד עכשיו (הניקוד והתשובות לא משתנים). מחזיר כמה רשומות הוסתרו
router.delete('/:id/presses', handle((req) => {
  const g = game.mustGame(gameId(req));
  const now = Date.now();
  const before = hiddenBefore(g.id);
  const hidden = yemotLog().readAllFor(g.id).filter((e) => Number(e.t) >= before && Number(e.t) < now).length;
  db.prepare(`INSERT INTO yemot_log_hides (game_id, before_ms, by_id) VALUES (?, ?, ?)
    ON CONFLICT(game_id) DO UPDATE SET before_ms = excluded.before_ms, by_id = excluded.by_id, at = il_now()`).run(g.id, now, req.account.id);
  return { hidden, keep_days: yemotLog().KEEP_DAYS };
}));

// יומן ימות המשיח של המשחק (500 הבקשות האחרונות) – לאבחון הקשות שלא נקלטו (גם כאן: מה שנוקה לא מוצג ללקוח)
router.get('/:id/yemot-log', handle((req) => visiblePresses(req, yemotLog().logFor(gameId(req))).slice(-200).reverse()));

module.exports = router;
