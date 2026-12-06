// ניהול משחקים (פריטים, פרקים, הגדרות) ושליטה במהלך המשחק (לוח המנחה) – SPEC-v3 סעיף 14.2
const express = require('express');
const { db } = require('../db');
const game = require('../services/game');

const router = express.Router();
const { GameError } = game;

// עוטף פעולה: מחזיר JSON או שגיאה בעברית
const handle = (fn) => (req, res) => {
  try {
    res.json(fn(req) ?? { ok: true });
  } catch (err) {
    if (!err.status) console.error(err);
    res.status(err.status || 500).json({ error: err.status ? err.message : 'שגיאה בשרת' });
  }
};

const gameId = (req) => Number(req.params.id);
const hostSnapshot = (req) => game.snapshot(gameId(req), { host: true });

router.get('/', handle(() => game.listGames()));

router.post('/', handle((req) => game.gameDetail(game.saveGame(null, req.body || {}))));

router.get('/:id', handle((req) => game.gameDetail(gameId(req))));

router.put('/:id', handle((req) => game.gameDetail(game.saveGame(gameId(req), req.body || {}))));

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
for (const [route, fn] of Object.entries(ACTIONS)) {
  router.post(`/:id/${route}`, handle((req) => {
    game[fn](gameId(req));
    return hostSnapshot(req);
  }));
}

router.post('/:id/leaderboard', handle((req) => {
  game.toggleLeaderboard(gameId(req), req.body && req.body.show);
  return hostSnapshot(req);
}));

// מסך בחירת האייקונים: { show: true/false }
router.post('/:id/avatars', handle((req) => {
  game.toggleAvatarPick(gameId(req), req.body && req.body.show);
  return hostSnapshot(req);
}));

// ריצה אוטומטית: { on: true/false } – עצירה / המשך מלוח המנחה
router.post('/:id/auto', handle((req) => {
  game.setAutoRun(gameId(req), req.body && req.body.on);
  return hostSnapshot(req);
}));

// יומן ימות המשיח של המשחק (500 הבקשות האחרונות) – לאבחון הקשות שלא נקלטו
router.get('/:id/yemot-log', handle((req) => require('./yemot').logFor(gameId(req)).slice(-200).reverse()));

module.exports = router;
