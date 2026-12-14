// ניהול משחקים (פריטים, פרקים, הגדרות) ושליטה במהלך המשחק (לוח המנחה) – SPEC-v3 סעיף 14.2
const express = require('express');
const { db } = require('../db');
const game = require('../services/game');
const purchases = require('../services/purchases');
const accounts = require('../services/accounts');
const roster = require('../services/roster');
const { isAdmin, mustOwnGame, requireAdmin } = require('../middleware/auth');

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
  return g ? { screen_key: g.screen_key, max_players: g.max_players, plan: g.plan, owner_id: g.owner_id, locked: lockedFor(req, g) } : {};
};
const hostSnapshot = (req) => {
  game.wakeDraft(gameId(req)); // פתיחת הלובי של טיוטה = פעילות (ראו game.isDormant)
  const extra = ownerFields(req, gameId(req));
  const snap = game.snapshot(gameId(req), { host: true });
  return { ...(extra.locked ? purchases.hideJoinCode(snap) : snap), ...extra, waiting: roster.waiting(gameId(req)) };
};
const detail = (req, id) => {
  const extra = ownerFields(req, id);
  const d = { ...game.gameDetail(id), ...extra };
  return extra.locked ? { ...d, join_code: null } : d;
};

// כל נתיב עם :id – רק לבעל המשחק או למנהלת (אחרת 404)
router.param('id', (req, res, next, id) => {
  try {
    mustOwnGame(req, id);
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
  const list = game.listGames(o === 'all' ? null : /^\d+$/.test(o) ? Number(o) : req.account.id);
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

router.get('/:id', handle((req) => detail(req, gameId(req))));

router.put('/:id', handle((req) => detail(req, game.saveGame(gameId(req), req.body || {}, { checkOwner: !isAdmin(req) }))));

router.delete('/:id', handle((req) => {
  const g = game.mustGame(gameId(req));
  if (g.status === 'live') throw new GameError('אי אפשר למחוק משחק פעיל. יש לסיים אותו קודם');
  game.reset(g.id);
  db.prepare('DELETE FROM games WHERE id = ?').run(g.id);
}));

// ---------- לוח המנחה ----------
router.get('/:id/host', handle(hostSnapshot));

const ACTIONS = {
  start: 'start', chapter: 'openChapter', next: 'next', close: 'close', open_estimate: 'openEstimate',
  reveal: 'reveal', end: 'end', reset: 'reset', restart: 'restart', back: 'back', pause: 'pause', resume: 'resume',
};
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

// הפעלה של טיוטה (לא מנהלת): זכאות נקבעת יחד עם ההפעלה – אם ההפעלה נכשלת הכרטיס לא נצרך
function startWithEntitlement(req) {
  game.tx(() => {
    const g = game.mustGame(gameId(req));
    if (g.status !== 'draft') throw new GameError('המשחק כבר התחיל');
    if (!game.items(g.id).length) throw new GameError('אין שאלות במשחק. הוסיפי שאלות במסך המשחקים');
    purchases.prepareStart(g, req.account);
    game.start(g.id);
  });
}

for (const [route, fn] of Object.entries(ACTIONS)) {
  router.post(`/:id/${route}`, handle((req) => {
    if (route !== 'start') requireEntitlement(req, route);
    // restart של טיוטה = הפעלה: חייב לעבור באותה בדיקת זכאות כמו start (אחרת עוקף את התשלום)
    if (route === 'restart' && !isAdmin(req) && game.mustGame(gameId(req)).status === 'draft') {
      startWithEntitlement(req);
    } else if (route === 'start' && !isAdmin(req)) {
      // זכאות (מנוי / כרטיס אירוע / ניסיון) נקבעת יחד עם ההפעלה: אם ההפעלה נכשלת – הכרטיס לא נצרך
      startWithEntitlement(req);
    } else {
      game[fn](gameId(req));
    }
    return hostSnapshot(req);
  }));
}

router.post('/:id/leaderboard', handle((req) => {
  requireEntitlement(req, 'leaderboard');
  game.toggleLeaderboard(gameId(req), req.body && req.body.show);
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
router.post('/:id/players', handle((req) => roster.addToGame(game.mustGame(gameId(req)),
  { rows: req.body?.players, ids: req.body?.player_ids, team: req.body?.team }, isAdmin(req) ? null : req.account.id)));
router.post('/:id/players/remove', handle((req) => roster.removeFromGame(game.mustGame(gameId(req)), req.body?.player_ids)));
// איפוס נקודות במשחק: { player_ids: [] } – השחקנים האלה; בלי player_ids – כל שחקני המשחק
router.post('/:id/players/reset-points', handle((req) => {
  const ids = req.body?.player_ids;
  if (ids !== undefined && !Array.isArray(ids)) throw new GameError('רשימת השחקנים לא תקינה');
  return game.resetPoints(gameId(req), ids ?? null);
}));

// ---------- יומן ותוצאות: כל ההקשות והניקוד של המשחק (קריאה בלבד) ----------
const yemotLog = () => require('./yemot');
router.get('/:id/report', handle((req) => {
  const g = game.mustGame(gameId(req));
  const detail = game.gameDetail(g.id);
  const titles = new Map((detail.chapters || []).map((c) => [Number(c.number), c.title || '']));
  const chapters = db.prepare(`SELECT id, number, status, started_at, ended_at, winner_id, winner_bonus, boom_target
    FROM chapters WHERE game_id = ? ORDER BY number`).all(g.id).map((c) => ({ ...c, title: titles.get(c.number) || '' }));
  const standings = db.prepare(`SELECT c.number AS chapter, cp.player_id, cp.status, cp.eliminated_at, cp.eliminated_reason, cp.final_rank
    FROM chapter_players cp JOIN chapters c ON c.id = cp.chapter_id WHERE c.game_id = ?`).all(g.id);
  const answers = db.prepare(`SELECT id, question_id, player_id, kind, seq, digit, value, accuracy, points, correct, ms, created_at
    FROM answers WHERE game_id = ? ORDER BY id`).all(g.id);
  // שאלות קבוצתיות: תוצאת כל סבב, והקבוצה והנקודות הקבוצתיות של כל שחקן
  const tr = game.teamReport(g.id);
  const players = game.leaderboard(g.id).map((p) => ({
    id: p.id, name: p.name, phone: p.phone, evening_score: p.evening_score, chapter_wins: p.chapter_wins, rank: p.rank,
    avatar: require('../services/players').avatarOf(p),
    team: tr.teams[p.id] || null, team_points: tr.team_points[p.id] || 0,
  }));
  return {
    game: { id: g.id, name: g.name, status: g.status, join_code: g.join_code },
    settings: game.settingsOf(g),
    items: game.items(g.id).map((i) => ({ index: i.index, chapter: i.chapter, question_id: i.question_id, question: i.question })),
    chapters, standings, answers, players,
    team_rounds: tr.team_rounds, team_score: tr.team_score,
  };
}));

// כל ההקשות מימות של המשחק, מכל קבצי היומן (החדש קודם)
router.get('/:id/presses', handle((req) => { game.mustGame(gameId(req)); return yemotLog().readAllFor(gameId(req)).reverse(); }));
// ניקוי יומן ההקשות של המשחק (הניקוד והתשובות לא נמחקים)
router.delete('/:id/presses', handle((req) => { game.mustGame(gameId(req)); return { removed: yemotLog().clearLogFor(gameId(req)) }; }));

// יומן ימות המשיח של המשחק (500 הבקשות האחרונות) – לאבחון הקשות שלא נקלטו
router.get('/:id/yemot-log', handle((req) => require('./yemot').logFor(gameId(req)).slice(-200).reverse()));

module.exports = router;
