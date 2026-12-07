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

// קבצי יומן ימות (לכל המשחקים): רשימה ומחיקת ימים ישנים
router.get('/logs/files', handle(() => require('./yemot').logFileInfo()));
router.delete('/logs/files', handle((req) => {
  const before = String(req.query.before || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(before)) throw new GameError('תאריך לא תקין');
  return { removed: require('./yemot').deleteLogsBefore(before) };
}));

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
  const players = game.leaderboard(g.id).map((p) => ({
    id: p.id, name: p.name, phone: p.phone, evening_score: p.evening_score, chapter_wins: p.chapter_wins, rank: p.rank,
    avatar: require('../services/players').avatarOf(p),
  }));
  return {
    game: { id: g.id, name: g.name, status: g.status, join_code: g.join_code },
    settings: game.settingsOf(g),
    items: game.items(g.id).map((i) => ({ index: i.index, chapter: i.chapter, question_id: i.question_id, question: i.question })),
    chapters, standings, answers, players,
  };
}));

// כל ההקשות מימות של המשחק, מכל קבצי היומן (החדש קודם)
router.get('/:id/presses', handle((req) => { game.mustGame(gameId(req)); return yemotLog().readAllFor(gameId(req)).reverse(); }));
// ניקוי יומן ההקשות של המשחק (הניקוד והתשובות לא נמחקים)
router.delete('/:id/presses', handle((req) => { game.mustGame(gameId(req)); return { removed: yemotLog().clearLogFor(gameId(req)) }; }));

// יומן ימות המשיח של המשחק (500 הבקשות האחרונות) – לאבחון הקשות שלא נקלטו
router.get('/:id/yemot-log', handle((req) => require('./yemot').logFor(gameId(req)).slice(-200).reverse()));

module.exports = router;
