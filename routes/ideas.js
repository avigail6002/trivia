// רשימות רעיונות ללקוחות: עיון והעתקה למאגר האישי
const express = require('express');
const ideas = require('../services/ideas');

const router = express.Router();

router.get('/', (req, res) => {
  res.json(ideas.listPacks({ activeOnly: true, category: req.query.category || '', type: req.query.type || '' }));
});

router.get('/:id', (req, res) => {
  const pack = ideas.getPack(req.params.id);
  if (!pack || !pack.active) return res.status(404).json({ error: 'הרשימה לא נמצאה' });
  res.json({ ...pack, questions: ideas.packQuestions(pack.id, req.query.type || '') });
});

router.post('/copy', (req, res) => {
  const ids = Array.isArray(req.body && req.body.question_ids) ? req.body.question_ids : [];
  if (!ids.length) return res.status(400).json({ error: 'לא נבחרו שאלות' });
  if (ids.length > 500) return res.status(400).json({ error: 'אפשר להעתיק עד 500 שאלות בבת אחת' });
  res.json(ideas.copyToBank(ids, req.account.id));
});

module.exports = router;
