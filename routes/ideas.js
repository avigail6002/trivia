// רשימות רעיונות ללקוחות: עיון והעתקה למאגר האישי
const express = require('express');
const ideas = require('../services/ideas');
const { mustOwnGame } = require('../middleware/auth');
const { max_questions: MAX } = require('../shared/game-limits.json');

const router = express.Router();

router.get('/', (req, res) => {
  res.json(ideas.listPacks({ activeOnly: true, kind: 'list', category: req.query.category || '', type: req.query.type || '' }));
});

// משחקים מוכנים: הרשימה, עם רצף הפריטים (סוג ופרק בלבד – לתצוגת הרצף בכרטיס)
router.get('/games', (req, res) => {
  res.json(ideas.listPacks({ activeOnly: true, kind: 'game' }).map((p) => ({
    ...p,
    group: p.promo.group ? require('../services/packGroups').get(p.promo.group) : null,   // כותרת משותפת לכמה משחקים
    cover: p.promo.cover || '',
    settings: undefined, promo: undefined, home: undefined, on_home: undefined,
    flow: ideas.packQuestions(p.id).map((q, i) => ({ position: i + 1, chapter: q.chapter, question: { type: q.type, text: q.text } })),
  })));
});

// "קבלת המשחק": משחק חדש בחשבון. שאלה זהה לגמרי שכבר במאגר – בשימוש; אחרת – עותק. { id, added, reused }
router.post('/games/:id/take', (req, res) => {
  try {
    res.status(201).json(ideas.gameFromPack(req.params.id, req.account.id, { once: Boolean(req.body && req.body.once) }));
  } catch (err) {
    if (!err.status) console.error(err);
    res.status(err.status || 500).json({ error: err.status ? err.message : 'שגיאה בשרת' });
  }
});

// כל השאלות המוכנות, עם הרשימה של כל אחת: { packs, items }
router.get('/questions', (req, res) => { res.json(ideas.readyQuestions()); });

// שאלות מוכנות ישר למשחק: { question_ids, game_id? } → השאלות במאגר של בעל המשחק (מנהלת שעורכת משחק של לקוח – במאגר שלו)
router.post('/use', (req, res) => {
  const ids = Array.isArray(req.body && req.body.question_ids) ? req.body.question_ids : [];
  if (!ids.length) return res.status(400).json({ error: 'לא נבחרו שאלות' });
  if (ids.length > MAX) return res.status(400).json({ error: `אפשר להוסיף עד ${MAX} שאלות בבת אחת` });
  try {
    const owner = req.body.game_id ? mustOwnGame(req, req.body.game_id).owner_id : req.account.id;
    res.json(ideas.useQuestions(ids, owner));
  } catch (err) {
    if (!err.status) console.error(err);
    res.status(err.status || 500).json({ error: err.status ? err.message : 'שגיאה בשרת' });
  }
});

router.get('/:id', (req, res) => {
  const pack = ideas.getPack(req.params.id);
  if (!pack || !pack.active || pack.kind !== 'list') return res.status(404).json({ error: 'הרשימה לא נמצאה' });
  res.json({ ...pack, questions: ideas.packQuestions(pack.id, req.query.type || '') });
});

router.post('/copy', (req, res) => {
  const ids = Array.isArray(req.body && req.body.question_ids) ? req.body.question_ids : [];
  if (!ids.length) return res.status(400).json({ error: 'לא נבחרו שאלות' });
  if (ids.length > 500) return res.status(400).json({ error: 'אפשר להעתיק עד 500 שאלות בבת אחת' });
  res.json(ideas.copyToBank(ids, req.account.id));
});

module.exports = router;
