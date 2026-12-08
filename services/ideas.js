// רשימות רעיונות לשאלות: המנהלת מכינה, הלקוחות מעתיקים למאגר שלהם (העתקה – לא שיתוף)
const { db } = require('../db');
const Q = require('./questions');

// type_counts: {choice: 4, boom: 1}; types: הסוגים שיש ברשימה (לתגיות)
function typeCounts(json) {
  if (json == null) return {};
  let counts = {};
  try { counts = JSON.parse(json) || {}; } catch { /* ריק */ }
  return { type_counts: counts, types: Object.keys(counts) };
}

const toPack = (r) => (r ? {
  id: r.id, title: r.title, description: r.description, category: r.category, active: Boolean(r.active), sort: r.sort,
  created_at: r.created_at, question_count: r.question_count ?? undefined, ...typeCounts(r.type_counts),
} : null);

const PACK_SQL = `SELECT p.*, (SELECT COUNT(*) FROM idea_questions q WHERE q.pack_id = p.id) AS question_count,
  (SELECT json_group_object(type, n) FROM (SELECT q.type, COUNT(*) AS n FROM idea_questions q WHERE q.pack_id = p.id GROUP BY q.type)) AS type_counts
  FROM idea_packs p`;

function listPacks({ activeOnly = true, category = '', type = '' } = {}) {
  const where = [];
  const params = [];
  if (activeOnly) where.push('p.active = 1');
  if (category) { where.push('p.category = ?'); params.push(String(category)); }
  if (type) { where.push('EXISTS (SELECT 1 FROM idea_questions q WHERE q.pack_id = p.id AND q.type = ?)'); params.push(String(type)); }
  return db.prepare(`${PACK_SQL} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY p.sort, p.id`).all(...params).map(toPack);
}

const getPack = (id) => toPack(db.prepare(`${PACK_SQL} WHERE p.id = ?`).get(Number(id)));

const toIdea = (r) => (r ? { ...Q.toQuestion(r), pack_id: r.pack_id, sort: r.sort } : null);

function packQuestions(packId, type = '') {
  const rows = type
    ? db.prepare('SELECT * FROM idea_questions WHERE pack_id = ? AND type = ? ORDER BY sort, id').all(Number(packId), String(type))
    : db.prepare('SELECT * FROM idea_questions WHERE pack_id = ? ORDER BY sort, id').all(Number(packId));
  return rows.map(toIdea);
}

const getIdea = (id) => toIdea(db.prepare('SELECT * FROM idea_questions WHERE id = ?').get(Number(id)));

function validatePack(body = {}, current = null) {
  const pick = (k, d) => (body[k] !== undefined ? body[k] : current ? current[k] : d);
  const p = {
    title: String(pick('title', '')).trim(),
    description: String(pick('description', '') ?? '').trim().slice(0, 1000),
    category: String(pick('category', '') ?? '').trim().slice(0, 60),
    active: pick('active', true) ? 1 : 0,
    sort: Number(pick('sort', 0)) || 0,
  };
  return { p, error: !p.title || p.title.length > 120 ? 'חסרה כותרת לרשימה (עד 120 תווים)' : '' };
}

function createPack(p) {
  const r = db.prepare('INSERT INTO idea_packs (title, description, category, active, sort) VALUES (?, ?, ?, ?, ?)')
    .run(p.title, p.description, p.category, p.active, p.sort);
  return getPack(Number(r.lastInsertRowid));
}

function updatePack(id, p) {
  db.prepare('UPDATE idea_packs SET title = ?, description = ?, category = ?, active = ?, sort = ? WHERE id = ?')
    .run(p.title, p.description, p.category, p.active, p.sort, Number(id));
  return getPack(id);
}

function deletePack(id) {
  db.prepare('DELETE FROM idea_questions WHERE pack_id = ?').run(Number(id));
  return db.prepare('DELETE FROM idea_packs WHERE id = ?').run(Number(id)).changes > 0;
}

function nextSort(packId) {
  return (db.prepare('SELECT COALESCE(MAX(sort), 0) AS s FROM idea_questions WHERE pack_id = ?').get(Number(packId)).s || 0) + 1;
}

function insertIdea(packId, q, sort = null) {
  const r = db.prepare(`INSERT INTO idea_questions (pack_id, ${Q.COLUMNS.join(',')}, sort)
    VALUES (?, ${Q.COLUMNS.map(() => '?').join(',')}, ?)`).run(Number(packId), ...Q.values(q), sort ?? nextSort(packId));
  return Number(r.lastInsertRowid);
}

function updateIdea(id, q) {
  return db.prepare(`UPDATE idea_questions SET ${Q.COLUMNS.map((c) => c + ' = ?').join(', ')} WHERE id = ?`)
    .run(...Q.values(q), Number(id)).changes;
}

const deleteIdea = (id) => db.prepare('DELETE FROM idea_questions WHERE id = ?').run(Number(id)).changes > 0;

// העתקה מהמאגר של המנהלת לרשימה
function copyFromBank(packId, questionIds) {
  const ids = [...new Set((questionIds || []).map(Number).filter((n) => Number.isInteger(n) && n > 0))];
  const added = [];
  for (const id of ids) {
    const q = Q.getQuestion(id);
    if (!q) continue;
    const { q: norm, errors } = Q.validate(q);
    if (errors.length) continue;
    added.push(insertIdea(packId, norm));
  }
  return added;
}

// "הוספה למאגר שלי": מעתיק שאלות מרשימות פעילות למאגר של החשבון. שאלה שכבר קיימת אצלו (אותו נוסח) – מדלגים
function copyToBank(questionIds, ownerId) {
  const ids = [...new Set((questionIds || []).map(Number).filter((n) => Number.isInteger(n) && n > 0))];
  const exists = db.prepare('SELECT 1 FROM questions WHERE owner_id = ? AND text = ?');
  const src = db.prepare(`SELECT q.* FROM idea_questions q JOIN idea_packs p ON p.id = q.pack_id WHERE q.id = ? AND p.active = 1`);
  const out = { copied: 0, skipped: 0, ids: [] };
  db.exec('BEGIN');
  try {
    for (const id of ids) {
      const row = src.get(id);
      if (!row) { out.skipped++; continue; }
      const { q, errors } = Q.validate(Q.toQuestion(row));
      if (errors.length || exists.get(ownerId, q.text)) { out.skipped++; continue; }
      out.ids.push(Q.insertQuestion(q, ownerId));
      out.copied++;
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  return out;
}

module.exports = {
  listPacks, getPack, packQuestions, getIdea, validatePack, createPack, updatePack, deletePack, insertIdea, updateIdea,
  deleteIdea, copyFromBank, copyToBank,
};
