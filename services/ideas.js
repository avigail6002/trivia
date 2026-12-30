// רשימות רעיונות לשאלות: המנהלת מכינה, הלקוחות מעתיקים למאגר שלהם (העתקה – לא שיתוף).
// kind = 'game' – משחק מוכן: רצף שלם (פרקים, בומים, הגדרות). הלקוח מקבל בלחיצה אחת משחק חדש משלו
// (השאלות מועתקות למאגר שלו), ואז יכול לערוך אותו כמו כל משחק.
// שאלת מספר / מילה במשחק מוכן – עם האופן שלה במשחק (idea_questions.mode, כמו game_questions.mode – docs/SPEC-modes.md).
// סוג קבוצתי ישן (team_number / team_word) – מומר ל-number / word באופן team (db.js – migrateModes; בקלט – Q.legacyType)
const multi = require('./multi');
const { db } = require('../db');
const Q = require('./questions');
const dups = require('./duplicates');
const packTags = require('./packTags');
const { localDate } = require('../tz');

const KINDS = ['list', 'game'];
const parseObj = (text) => {
  try { const v = JSON.parse(text || '{}'); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch { return {}; }
};

// type_counts: {choice: 4, boom: 1}; types: הסוגים שיש ברשימה (לתגיות)
function typeCounts(json) {
  if (json == null) return {};
  let counts = {};
  try { counts = JSON.parse(json) || {}; } catch { /* ריק */ }
  return { type_counts: counts, types: Object.keys(counts) };
}

const toPack = (r) => (r ? {
  id: r.id, title: r.title, description: r.description, category: r.category, active: Boolean(r.active), sort: r.sort,
  kind: KINDS.includes(r.kind) ? r.kind : 'list', settings: parseObj(r.settings), chapter_titles: parseObj(r.chapter_titles),
  source_game_id: r.source_game_id ?? null,
  boosted: Boolean(r.boosted), boost_until: r.boost_until ?? null, boost_label: r.boost_label || '',
  home: Boolean(r.home), on_home: Boolean(r.on_home), promo: parseObj(r.promo), free_players: r.free_players || 0,
  tags: r.kind === 'game' ? packTags.read(parseObj(r.promo).tags) : null,
  created_at: r.created_at, question_count: r.question_count ?? undefined, ...typeCounts(r.type_counts),
} : null);

// מוקפץ עכשיו: יש הקפצה, והיום האחרון שלה עוד לא עבר (אחריו היא נגמרת לבד, והפריט חוזר למקום הרגיל שלו)
const BOOSTED = '(p.boost_sort IS NOT NULL AND (p.boost_until IS NULL OR p.boost_until >= substr(il_now(), 1, 10)))';

// מפורסם בדף הבית עכשיו (אותו תאריך סיום כמו ההקפצה)
const ON_HOME = `(p.home = 1 AND p.active = 1 AND p.kind = 'game' AND (p.boost_until IS NULL OR p.boost_until >= substr(il_now(), 1, 10)))`;

const PACK_SQL = `SELECT p.*, ${BOOSTED} AS boosted, ${ON_HOME} AS on_home, (SELECT COUNT(*) FROM idea_questions q WHERE q.pack_id = p.id) AS question_count,
  (SELECT json_group_object(type, n) FROM (SELECT q.type, COUNT(*) AS n FROM idea_questions q WHERE q.pack_id = p.id GROUP BY q.type)) AS type_counts
  FROM idea_packs p`;

// סינון לפי סוג שאלה (services/multi.js)
const typeWhere = (type, expr) => multi.where(type, expr, null, (t) => Q.legacyType(t).type);

function listPacks({ activeOnly = true, category = '', type = '', kind = '' } = {}) {
  const where = [];
  const params = [];
  if (activeOnly) where.push('p.active = 1');
  if (kind) { where.push('p.kind = ?'); params.push(String(kind)); }
  const byCat = multi.where(category, 'p.category');
  if (byCat) { where.push(byCat.sql); params.push(...byCat.params); }
  const byType = typeWhere(type, 'q.type');   // רשימה שיש בה לפחות שאלה אחת מהסוגים שנשארו
  if (byType) { where.push(`EXISTS (SELECT 1 FROM idea_questions q WHERE q.pack_id = p.id AND ${byType.sql})`); params.push(...byType.params); }
  return db.prepare(`${PACK_SQL} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY p.active DESC, boosted DESC, CASE WHEN ${BOOSTED} THEN p.boost_sort END, p.sort, p.id`).all(...params).map(toPack);
}

const getPack = (id) => toPack(db.prepare(`${PACK_SQL} WHERE p.id = ?`).get(Number(id)));

// mode: האופן של שאלת מספר / מילה במשחק מוכן (null – ברירת המחדל / סוג אחר)
const toIdea = (r) => {
  if (!r) return null;
  const q = Q.toQuestion(r);
  const mode = r.mode ?? Q.legacyType(r.type).mode;
  return { ...q, pack_id: r.pack_id, sort: r.sort, chapter: r.chapter ?? null, mode: q.type === 'number' || q.type === 'word' ? Q.MODES.includes(mode) ? mode : null : null };
};

function packQuestions(packId, type = '') {
  const byType = typeWhere(type, 'type');
  const rows = db.prepare(`SELECT * FROM idea_questions WHERE pack_id = ?${byType ? ` AND ${byType.sql}` : ''} ORDER BY sort, id`)
    .all(Number(packId), ...(byType ? byType.params : []));
  return rows.map(toIdea);
}

const getIdea = (id) => toIdea(db.prepare('SELECT * FROM idea_questions WHERE id = ?').get(Number(id)));

function validatePack(body = {}, current = null) {
  const pick = (k, d) => (body[k] !== undefined ? body[k] : current ? current[k] : d);
  const p = {
    title: String(pick('title', '')).trim(),
    description: String(pick('description', '') ?? '').trim().slice(0, 1000),
    category: packTags.canon(pick('category', '')).slice(0, 60),
    active: pick('active', true) ? 1 : 0,
    sort: body.sort === undefined && !current ? null : Number(pick('sort', 0)) || 0,   // null – רשימה חדשה: בסוף הסדר
    kind: KINDS.includes(pick('kind', 'list')) ? pick('kind', 'list') : 'list',
    chapter_titles: readTitles(pick('chapter_titles', {})),
  };
  return { p, error: !p.title || p.title.length > 120 ? 'חסרה כותרת לרשימה (עד 120 תווים)' : '' };
}

// כותרות פרקים: {"1": "כותרת"} – רק מספרים חיוביים וכותרות לא ריקות (עד 80 תווים)
function readTitles(v) {
  const src = typeof v === 'string' ? parseObj(v) : v && typeof v === 'object' ? v : {};
  const out = {};
  for (const [k, t] of Object.entries(src)) {
    const n = Number(k);
    const title = String(t ?? '').trim().slice(0, 80);
    if (Number.isInteger(n) && n >= 1 && n <= 999 && title) out[n] = title;
  }
  return out;
}

// ---------- סדר והקפצה ----------
const PROMO_TEXT = { title: 80, text: 200, cta: 40 };
const fail = (message) => Object.assign(new Error(message), { status: 400 });

// הסדר שהמנהלת קבעה: המזהים של כל הפריטים מסוג אחד (list / game), מהראשון לאחרון.
// פריט מוקפץ – הסדר נשמר בין המוקפצים; אחר – בסדר הרגיל (כך שבסוף ההקפצה הוא חוזר למקום שהיה לו)
function setOrder(ids) {
  const list = Array.isArray(ids) ? ids.map(Number) : [];
  const packs = list.map(getPack);
  if (!list.length || new Set(list).size !== list.length || packs.some((p) => !p || p.kind !== packs[0].kind)) throw fail('הסדר לא תקין. רעננו את הדף ונסו שוב');
  const boost = db.prepare('UPDATE idea_packs SET boost_sort = ? WHERE id = ?');
  const sort = db.prepare('UPDATE idea_packs SET sort = ? WHERE id = ?');
  // הסדר הרגיל: המוקפצים (ומה שלא נשלח) נשארים במקום שהיה להם, והאחרים מתחלפים ביניהם
  const regular = packs.filter((p) => !p.boosted).map((p) => p.id);
  const next = regular.values();
  const all = db.prepare('SELECT id FROM idea_packs WHERE kind = ? ORDER BY sort, id').all(packs[0].kind).map((r) => (regular.includes(r.id) ? next.next().value : r.id));
  inTx(() => {
    packs.filter((p) => p.boosted).forEach((p, i) => boost.run(i + 1, p.id));
    all.forEach((id, i) => sort.run(i + 1, id));
  });
  return listPacks({ activeOnly: false });
}

// הקפצה לראש הרשימה אצל הלקוחות: { on, until: 'YYYY-MM-DD' | '', label }. מוקפץ חדש – ראשון; עדכון – נשאר במקומו
// home – פרסום המשחק בדף הבית (גם בלי הקפצה), promo – התוכן של הפרסום, free_players – חינם לעד כמה משתתפים.
// התאריך משותף להקפצה ולפרסום; משחק חינם נשאר חינם גם אחריו
function setBoost(id, { on = true, until = '', label = '', home, promo, free_players: free } = {}) {
  const pack = getPack(id);
  const game = pack.kind === 'game';
  const onHome = game && (home === undefined ? pack.home && on : Boolean(home));
  const next = { ...pack.promo };
  if (game && promo && typeof promo === 'object') {
    for (const [k, max] of Object.entries(PROMO_TEXT)) if (promo[k] !== undefined) next[k] = String(promo[k] ?? '').trim().slice(0, max);
    if (promo.cover !== undefined) Object.assign(next, coverPair(promo.cover, promo.cover_view));
    // השאלה לטעימה: מזהה, 0 – בלי, null – השאלה האמריקאית הראשונה
    if (promo.tease_id !== undefined) next.tease_id = promo.tease_id === null ? null : Number(promo.tease_id) || 0;
  }
  const freeN = free === undefined ? pack.free_players : Number(free);
  if (!Number.isInteger(freeN) || freeN < 0 || freeN > 50) throw fail('מספר המשתתפים בחינם צריך להיות בין 0 ל-50');
  const saveExtra = () => db.prepare('UPDATE idea_packs SET home = ?, promo = ?, free_players = ? WHERE id = ?').run(onHome ? 1 : 0, JSON.stringify(next), game ? freeN : 0, pack.id);
  if (!on && !onHome) {
    db.prepare(`UPDATE idea_packs SET boost_sort = NULL, boost_until = NULL, boost_label = '' WHERE id = ?`).run(pack.id);
    saveExtra();
    return getPack(pack.id);
  }
  const day = String(until || '').trim();
  if (day && (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(Date.parse(day)) || new Date(day).toISOString().slice(0, 10) !== day)) throw fail('התאריך אינו תקין');
  if (day && day < localDate()) throw fail('התאריך כבר עבר');
  const row = db.prepare('SELECT boost_sort FROM idea_packs WHERE id = ?').get(pack.id);
  const first = (db.prepare('SELECT MIN(boost_sort) AS m FROM idea_packs WHERE kind = ?').get(pack.kind).m ?? 1) - 1;
  db.prepare('UPDATE idea_packs SET boost_sort = ?, boost_until = ?, boost_label = ? WHERE id = ?')
    .run(!on ? null : pack.boosted ? row.boost_sort : first, day || null, String(label ?? '').trim().slice(0, 30), pack.id);
  saveExtra();
  return getPack(pack.id);
}

// תמונת השער של משחק מוכן (promo.cover): שם של ציור מהגלריה, ‎/blog-images/pack-… – תמונה שהועלתה, ריק – לפי הנושא (PackCover.jsx)
const COVER = /^(?:[a-z][a-z0-9-]{0,30}|\/blog-images\/pack-[a-f0-9]{20}\.(?:png|jpg|gif))$/;
function coverValue(cover) {
  const value = String(cover ?? '');
  if (value && !COVER.test(value)) throw fail('התמונה לא נמצאה בגלריה');
  return value;
}
// המיקום של התמונה בפרסומת הצד: { x, y } – הנקודה שבמרכז (0 עד 1), z – גודל, r – יחס רוחב לגובה (client: AdPhoto.jsx)
function coverView(v) {
  if (!v || typeof v !== 'object') return null;
  const num = (n, min, max) => {
    const x = Number(n);
    if (!Number.isFinite(x)) throw fail('מיקום התמונה אינו תקין');
    return Math.round(Math.min(max, Math.max(min, x)) * 1e4) / 1e4;
  };
  return { x: num(v.x, 0, 1), y: num(v.y, 0, 1), z: num(v.z, 0.02, 4), r: num(v.r, 0.05, 20) };
}
// תמונה והמיקום שלה תמיד יחד: תמונה אחרת – מיקום חדש. אוטומטי ו"ללא" – בלי מיקום
const coverPair = (cover, view) => {
  const value = coverValue(cover);
  return { cover: value, cover_view: value && value !== 'none' ? coverView(view) : null };
};

function setCover(id, cover, view) {
  const pack = getPack(id);
  if (pack.kind !== 'game') throw fail('תמונה יש רק למשחק מוכן');
  db.prepare('UPDATE idea_packs SET promo = ? WHERE id = ?').run(JSON.stringify({ ...pack.promo, ...coverPair(cover, view) }), pack.id);
  return getPack(pack.id);
}

// התגיות של משחקים מוכנים: [{ id, topic, who }] (services/packTags.js)
function setTags(items) {
  const list = (Array.isArray(items) ? items : []).map((x) => ({ pack: getPack(x?.id), tags: packTags.read(x) }));
  if (!list.length || list.some((x) => x.pack?.kind !== 'game')) throw fail('המשחק לא נמצא. רעננו את הדף ונסו שוב');
  const save = db.prepare('UPDATE idea_packs SET promo = ? WHERE id = ?');
  inTx(() => list.forEach(({ pack, tags }) => save.run(JSON.stringify({ ...pack.promo, tags }), pack.id)));
  return list.length;
}

const lastSort = (kind) => db.prepare('SELECT COALESCE(MAX(sort), 0) AS s FROM idea_packs WHERE kind = ?').get(kind).s;

function createPack(p, { settings = {}, sourceGameId = null } = {}) {
  const r = db.prepare('INSERT INTO idea_packs (title, description, category, active, sort, kind, chapter_titles, settings, source_game_id) '
    + 'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(p.title, p.description, p.category, p.active, p.sort ?? lastSort(p.kind || 'list') + 1, p.kind || 'list', JSON.stringify(p.chapter_titles || {}),
      JSON.stringify(settings || {}), sourceGameId);
  const pack = getPack(Number(r.lastInsertRowid));
  if (pack.kind !== 'game') return pack;
  setTags([{ id: pack.id, ...packTags.suggest(pack) }]);   // משחק חדש מתויג לבד, ומשנים בעריכה שלו
  return getPack(pack.id);
}

function updatePack(id, p) {
  db.prepare('UPDATE idea_packs SET title = ?, description = ?, category = ?, active = ?, sort = ?, kind = ?, chapter_titles = ? WHERE id = ?')
    .run(p.title, p.description, p.category, p.active, p.sort, p.kind || 'list', JSON.stringify(p.chapter_titles || {}), Number(id));
  return getPack(id);
}

// מחיקה = העברה לארכיון, עם כל הפריטים שברשימה (services/archive.js). מחזיר את מזהה הרשומה בארכיון
const deletePack = (id, by = null) => require('./archive').move('idea_pack', Number(id), { reason: 'admin', by });

function nextSort(packId) {
  return (db.prepare('SELECT COALESCE(MAX(sort), 0) AS s FROM idea_questions WHERE pack_id = ?').get(Number(packId)).s || 0) + 1;
}

// mode – רק בשאלת מספר / מילה (boom | individual | team), אחרת NULL
function insertIdea(packId, item, sort = null, chapter = null, mode = null) {
  const q = { ...item, category: packTags.canon(item.category) };
  // שאלה שנוספת לסוף משחק מוכן עם פרקים – בפרק האחרון (פריט בלי פרק היה מבטל את החלוקה)
  if (sort == null && chapter == null) chapter = db.prepare('SELECT chapter FROM idea_questions WHERE pack_id = ? ORDER BY sort DESC, id DESC LIMIT 1').get(Number(packId))?.chapter ?? null;
  const m = (q.type === 'number' || q.type === 'word') && Q.MODES.includes(mode) ? mode : null;
  const r = db.prepare(`INSERT INTO idea_questions (pack_id, ${Q.COLUMNS.join(',')}, sort, chapter, mode)
    VALUES (?, ${Q.COLUMNS.map(() => '?').join(',')}, ?, ?, ?)`).run(Number(packId), ...Q.values(q), sort ?? nextSort(packId), chapter ?? null, m);
  return Number(r.lastInsertRowid);
}

// עדכון הפריט (האופן שלו נשאר; שינוי לסוג שאינו מספר / מילה – האופן נמחק)
function updateIdea(id, item) {
  const q = { ...item, category: packTags.canon(item.category) };
  const changes = db.prepare(`UPDATE idea_questions SET ${Q.COLUMNS.map((c) => c + ' = ?').join(', ')} WHERE id = ?`)
    .run(...Q.valuesFor('idea_questions', id, q), Number(id)).changes;
  if (q.type !== 'number' && q.type !== 'word') db.prepare('UPDATE idea_questions SET mode = NULL WHERE id = ?').run(Number(id));
  return changes;
}

const deleteIdea = (id, by = null) => Boolean(require('./archive').move('idea_question', Number(id), { reason: 'admin', by }));

// העתקה מהמאגר של המנהלת לרשימה
// משחק מוכן: עד MAX_QUESTIONS שאלות, כמו כל משחק (ברשימת שאלות אין תקרה)
const { max_questions: MAX_QUESTIONS } = require('../shared/game-limits.json');
function checkRoom(pack, total) {
  if (pack.kind === 'game' && total > Math.max(MAX_QUESTIONS, pack.question_count || 0)) throw fail(`אפשר עד ${MAX_QUESTIONS} שאלות במשחק אחד`);
}
const roomFor = (packId, more) => { const p = getPack(packId); checkRoom(p, (p.question_count || 0) + more); };

function copyFromBank(packId, questionIds) {
  const ids = [...new Set((questionIds || []).map(Number).filter((n) => Number.isInteger(n) && n > 0))];
  const added = [];
  roomFor(packId, ids.length);
  for (const id of ids) {
    const q = Q.getQuestion(id);
    if (!q) continue;
    const { q: norm, errors } = Q.validate(q);
    if (errors.length) continue;
    added.push(insertIdea(packId, norm));
  }
  return added;
}

// שיוך שאלות מהמאגר הכללי לרשימה או למשחק מוכן: נוסף עותק (הוא נשאר מקושר – עריכה במאגר מעדכנת את כל המקומות).
// שאלה זהה שכבר נמצאת שם – מדלגים
function addToPack(packId, questionIds) {
  const ids = [...new Set((questionIds || []).map(Number).filter((n) => Number.isInteger(n) && n > 0))];
  const have = new Set(db.prepare('SELECT * FROM idea_questions WHERE pack_id = ?').all(Number(packId)).map(sameKey));
  const pack = getPack(packId);
  const out = { added: 0, skipped: 0 };
  inTx(() => {
    for (const id of ids) {
      const row = db.prepare('SELECT * FROM idea_questions WHERE id = ?').get(id);
      const { q, errors } = row ? Q.validate(Q.toQuestion(row)) : { errors: ['x'] };
      if (errors.length || have.has(sameKey(row))) { out.skipped++; continue; }
      have.add(sameKey(row));
      if (!q.category) q.category = getPack(row.pack_id)?.category || '';
      insertIdea(packId, q, null, null, row.mode);
      out.added++;
    }
    if (out.added) checkRoom(pack, (pack.question_count || 0) + out.added);
  });
  return out;
}

// "הוספה למאגר שלי": מעתיק שאלות מרשימות פעילות למאגר של החשבון. שאלה שכבר קיימת אצלו (אותו נוסח באותה קטגוריה) – מדלגים.
// אותו נוסח בקטגוריה אחרת – נוסף (docs/SPEC-duplicates.md)
// any – המנהלת, מתוך הניהול: גם ממשחקים מוכנים וגם ממה שעוד לא פורסם
function copyToBank(questionIds, ownerId, { any = false } = {}) {
  const ids = [...new Set((questionIds || []).map(Number).filter((n) => Number.isInteger(n) && n > 0))];
  const exists = db.prepare(`SELECT category FROM questions WHERE owner_id = ? AND text = ? AND history_of IS NULL`);
  const src = db.prepare(`SELECT q.* FROM idea_questions q JOIN idea_packs p ON p.id = q.pack_id WHERE q.id = ?${any ? '' : ` AND p.active = 1 AND p.kind = 'list'`}`);
  const out = { copied: 0, skipped: 0, ids: [] };
  db.exec('BEGIN');
  try {
    for (const id of ids) {
      const row = src.get(id);
      if (!row) { out.skipped++; continue; }
      const { q, errors } = Q.validate(Q.toQuestion(row));
      if (errors.length || exists.all(ownerId, q.text).some((r) => packTags.canon(r.category) === packTags.canon(q.category))) { out.skipped++; continue; }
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

// כל השאלות מהרשימות שמפורסמות – לחיפוש בכל הרשימות יחד (עמוד "שאלות" ועורך המשחק). משחקים מוכנים ומה שלא פורסם – לא כאן
function readyQuestions() {
  const packs = listPacks({ activeOnly: true, kind: 'list' });
  return { packs, items: packs.flatMap((p) => packQuestions(p.id).map((q) => ({ ...q, pack_id: p.id, pack_title: p.title }))) };
}

// הוספה ישר למשחק, מתוך עורך המשחק: לכל שאלה מוכנה – השאלה המתאימה במאגר של החשבון. שאלה שכבר יש לו (גם אם ערך אותה)
// – בשימוש כמו שהיא, אחרת נוסף עותק. מחזיר לפי הסדר [{ source_id, reused, question }], ו-unavailable: מה שלא מפורסם או לא קיים
function useQuestions(questionIds, ownerId) {
  const ids = [...new Set((questionIds || []).map(Number).filter((n) => Number.isInteger(n) && n > 0))];
  const src = db.prepare(`SELECT q.* FROM idea_questions q JOIN idea_packs p ON p.id = q.pack_id WHERE q.id = ? AND p.active = 1 AND p.kind = 'list'`);
  const out = { items: [], unavailable: [] };
  const used = new Set();
  inTx(() => {
    for (const id of ids) {
      const row = src.get(id);
      const { q, errors } = row ? Q.validate(Q.toQuestion(row)) : { errors: ['x'] };
      if (errors.length) { out.unavailable.push(id); continue; }
      const had = dups.findTwin(q, ownerId, used) ?? dups.findEdited(q, ownerId, used);
      const qid = had ?? Q.insertQuestion(q, ownerId);
      used.add(qid);
      out.items.push({ source_id: id, reused: had != null, question: Q.getQuestion(qid) });
    }
  });
  return out;
}

// טרנזקציה – זו של שירות המשחקים (saveGame נכנס אליה בלי לפתוח טרנזקציה מקוננת)
const inTx = (fn) => require('./game').tx(fn);

// ---------- משחקים מוכנים ----------
// הגדרות שתלויות במזהה של שאלה (עצירות, שחקני בום, הגרלות) – לפי המזהים החדשים. מה שאין לו מזהה חדש נמחק.
// ids: 'idea' – המזהים הם של idea_questions (משחק מוכן ישן נשמר עם מזהים של המשחק המקורי – מתעלמים מהם).
// הגרלה מרשימת שמות שייכת לשחקנים של המשחק המקורי – הופכת להגרלה מכולם
function mapSettings(settings, map) {
  const byId = (o, fix = (v) => v) => Object.fromEntries(Object.entries(o || {}).filter(([k]) => map.has(Number(k))).map(([k, v]) => [map.get(Number(k)), fix(v)]));
  return {
    ...settings, ids: 'idea',
    stops: (settings.stops || []).map(Number).filter((k) => map.has(k)).map((k) => map.get(k)),
    boom_finalists: byId(settings.boom_finalists),
    boom_draw: byId(settings.boom_draw, (d) => (d && d.from === 'list' ? { from: 'all' } : d)),
  };
}

// המשחק המוכן במבנה של gameDetail – לעורך המשחק (client/src/admin/GameEditor.jsx)
function packEditor(id) {
  const game = require('./game');
  const pack = getPack(id);
  const list = packQuestions(pack.id);
  const numbers = game.chapterNumbers(list.map((q) => ({ type: game.effectiveType(q.type, q.mode), chapter: q.chapter })));
  const own = pack.settings.ids === 'idea' ? pack.settings : mapSettings(pack.settings, new Map());
  const s = { ...game.DEFAULT_SETTINGS, ...own };
  const teams = Boolean(s.teams) || list.some((q) => q.mode === 'team');
  return {
    id: pack.id, name: pack.title, status: 'draft', join_code: '', active: pack.active, category: pack.category, tags: pack.tags || packTags.suggest(pack), source_game_id: pack.source_game_id,
    settings: { ...s, teams },
    chapters: [...new Set(numbers)].map((number) => ({ number, title: pack.chapter_titles[number] || '', with_elim: !(s.no_elim || []).includes(number) })),
    items: list.map((q, i) => ({ position: i + 1, question_id: q.id, chapter: numbers[i], type: q.type, mode: q.mode, question: q, played: false })),
  };
}

// שמירה מהעורך: { name, settings, chapters, items: [{question_id, chapter, mode}] }.
// question_id: חיובי – שאלה מוכנה (ממשחק או מרשימה אחרים – נוסף עותק); שלילי – שאלה מהמאגר האישי של המנהלת (נוסף עותק).
// שאלה שהוסרה מהמשחק – לארכיון
function savePackEditor(id, body = {}, account = null) {
  const game = require('./game');
  const pack = getPack(id);
  const title = String(body.name || '').trim();
  if (!title || title.length > 120) throw fail('חסר שם למשחק (עד 120 תווים)');
  const { logo: _l, logo_view: _v, ...settings } = game.readSettings({ settings: body.settings }, null);
  if (!Array.isArray(body.items)) throw fail('חסרות שאלות');
  checkRoom(pack, body.items.length);
  return inTx(() => {
    const map = new Map();
    const place = db.prepare('UPDATE idea_questions SET sort = ?, chapter = ?, mode = ? WHERE id = ?');
    body.items.forEach((it, i) => {
      const raw = Number(it && it.question_id);
      if (map.has(raw)) throw fail('אותה שאלה יכולה להופיע רק פעם אחת במשחק');
      const src = raw > 0 ? getIdea(raw) : account && Q.ownerOf(-raw) === account.id ? Q.getQuestion(-raw) : null;
      if (!src) throw fail(`שאלה ${i + 1} לא נמצאה. רעננו את הדף ונסו שוב`);
      const { q, errors } = Q.validate(src);
      if (errors.length) throw fail(`שאלה ${i + 1}: ${errors.join(' · ')}`);
      const open = q.type === 'number' || q.type === 'word';
      const mode = open ? it.mode || 'individual' : null;
      if (open && !Q.MODES.includes(mode)) throw fail(`שאלה ${i + 1}: האופן לא תקין`);
      if (mode === 'team' && !settings.teams) throw fail(`ניחוש קבוצתי זמין רק במשחק עם קבוצות (שאלה ${i + 1})`);
      if (q.type === 'number' && mode === 'boom' && !(q.needs_edit && q.answer_value === null) && !(Number.isInteger(q.answer_value) && q.answer_value >= 0 && q.answer_value <= 999999999)) {
        throw fail(`בום על שאלת מספר – התשובה חייבת להיות מספר שלם (שאלה ${i + 1})`);
      }
      const chapter = Number.isInteger(Number(it.chapter)) && Number(it.chapter) >= 1 ? Number(it.chapter) : 1;
      const qid = raw > 0 && src.pack_id === pack.id ? raw : insertIdea(pack.id, q, i + 1, chapter, mode);
      place.run(i + 1, chapter, mode, qid);
      map.set(raw, qid);
    });
    const keep = new Set(map.values());
    for (const q of packQuestions(pack.id)) if (!keep.has(q.id)) deleteIdea(q.id, account);
    db.prepare('UPDATE idea_packs SET title = ?, settings = ?, chapter_titles = ? WHERE id = ?')
      .run(title, JSON.stringify(mapSettings(settings, map)), JSON.stringify(readTitles(game.readChapters(body, null))), pack.id);
    if (body.tags) setTags([{ id: pack.id, topic: body.tags.topic, who: body.tags.who }]);
    return packEditor(pack.id);
  });
}

// כל השאלות המוכנות, מכל המשחקים והרשימות – מאגר השאלות המוכנות בניהול
// שאלה שנמצאת בכמה משחקים / רשימות עם אותו תוכן – שאלה אחת עם כמה מקומות (places). עריכה מעדכנת את כולם.
// קטגוריה וקושי לא נחשבים להבדל. versions – כמה גרסאות שונות יש לאותו נוסח (מאותו סוג)
const sameKey = (row) => { const { q } = Q.validate(Q.toQuestion(row)); return dups.keyOf({ ...q, category: '', difficulty: 2 }); };
function library() {
  const packs = new Map(listPacks({ activeOnly: false }).map((p) => [p.id, p]));
  const byKey = new Map();
  const versions = new Map();
  for (const row of db.prepare('SELECT * FROM idea_questions ORDER BY id DESC').all()) {
    const p = packs.get(row.pack_id);
    if (!p) continue;
    const place = { id: row.id, pack_id: p.id, pack_title: p.title, pack_active: p.active };
    const key = sameKey(row);
    const had = byKey.get(key);
    if (had) { had.places.push(place); continue; }
    const q = toIdea(row);
    byKey.set(key, { ...q, category: q.category || p.category, pack_title: p.title, pack_kind: p.kind, pack_active: p.active, places: [place] });
    const t = `${q.type}\u0000${q.text}`;
    versions.set(t, (versions.get(t) || 0) + 1);
  }
  // אותו נוסח בסוג אחר (למשל אמריקאית וגם שאלת מספר) – שאלה אחרת במשחק, אבל נראית כפולה ברשימה: מסומנת (other_types)
  const all = [...byKey.values()];
  const types = new Map();
  for (const q of all) types.set(q.text, (types.get(q.text) || new Set()).add(q.type));
  return all.map((q) => ({ ...q, versions: versions.get(`${q.type}\u0000${q.text}`), other_types: [...types.get(q.text)].filter((t) => t !== q.type) }));
}
// העותקים של שאלה מוכנה בשאר המשחקים והרשימות (אותו תוכן בדיוק)
function twinsOf(id) {
  const row = db.prepare('SELECT * FROM idea_questions WHERE id = ?').get(Number(id));
  if (!row) return [];
  const key = sameKey(row);
  return db.prepare('SELECT * FROM idea_questions WHERE text = ? AND id <> ?').all(row.text, row.id).filter((r) => sameKey(r) === key);
}
// כתיבת התוכן של q לשאלות rows. קטגוריה וקושי של כל אחת נשארים, אלא אם שונו בעריכה (own – השאלה לפני העריכה)
function writeTo(rows, q, own = null) {
  for (const r of rows) {
    const cat = own && q.category !== (own.category || getPack(own.pack_id)?.category || '') && q.category !== (own.category || '');
    const dif = own && q.difficulty !== own.difficulty;
    updateIdea(r.id, { ...q, category: cat ? q.category : r.category || '', difficulty: dif ? q.difficulty : r.difficulty });
  }
}
// עריכת שאלה מוכנה: השינוי נכנס בכל המקומות שהיא נמצאת בהם. מחזיר בכמה מקומות נוספים עודכנה
function updateEverywhere(id, q) {
  return inTx(() => {
    const own = getIdea(id);
    const twins = twinsOf(id);
    updateIdea(id, q);
    writeTo(twins, q, own);
    return twins.length;
  });
}
// מחיקה מכל המקומות (לארכיון)
function removeEverywhere(id, account) {
  return inTx(() => {
    const ids = [Number(id), ...twinsOf(id).map((r) => r.id)];
    for (const x of ids) deleteIdea(x, account);
    return ids.length;
  });
}
// בחירה מרובה: המזהים שסומנו יחד עם העותקים שלהם בשאר המקומות
function withTwins(ids) {
  const own = [...new Set((Array.isArray(ids) ? ids : []).map(Number))].filter((id) => Number.isInteger(id) && id > 0 && getIdea(id));
  return [...new Set(own.flatMap((id) => [id, ...twinsOf(id).map((r) => r.id)]))];
}
// מחיקת כמה שאלות יחד (לארכיון), הכול או כלום. מחזיר כמה נמחקו
function removeMany(ids, account) {
  return inTx(() => { for (const id of ids) deleteIdea(id, account); return ids.length; });
}
// "להשאיר רק את הגרסה הזו": שאר הגרסאות של אותו נוסח (מאותו סוג) מקבלות את התוכן שלה; גרסה שנייה באותו משחק – לארכיון
function unify(id, account) {
  return inTx(() => {
    const own = getIdea(id);
    const { q, errors } = Q.validate(own);
    if (errors.length) throw fail(errors.join(' · '));
    const inPack = new Set([own.pack_id, ...twinsOf(id).map((r) => r.pack_id)]);
    const key = sameKey(db.prepare('SELECT * FROM idea_questions WHERE id = ?').get(own.id));
    const rows = db.prepare('SELECT * FROM idea_questions WHERE text = ? AND type = ? AND id <> ? ORDER BY id').all(own.text, own.type, own.id).filter((r) => sameKey(r) !== key);
    for (const r of rows) {
      if (inPack.has(r.pack_id)) deleteIdea(r.id, account);
      else { writeTo([r], q); inPack.add(r.pack_id); }
    }
    return rows.length;
  });
}

// המנהלת: שמירת משחק קיים כמשחק מוכן. אם כבר נוצר ממנו משחק מוכן – הוא מתעדכן (השאלות, הפרקים וההגדרות),
// והכותרת / התיאור / הקטגוריה / מצב הפעילות שלו נשמרים. משחק מוכן חדש נוצר מושבת, כדי שאפשר יהיה להשלים תיאור לפני הפרסום
// fresh – תמיד משחק מוכן חדש, בלי לדרוס את הקיים (שאולי נערך בינתיים בניהול)
function packFromGame(gameId, { fresh = false } = {}) {
  const game = require('./game');
  const g = game.mustGame(Number(gameId));
  const detail = game.gameDetail(g.id);
  if (!detail.items.length) {
    const err = new Error('אין שאלות במשחק');
    err.status = 400;
    throw err;
  }
  const { logo: _logo, logo_view: _view, ...shared } = detail.settings;   // הלוגו האישי שייך למשחק המקורי – לא עובר ללקוחות
  shared.no_elim = detail.chapters.filter((c) => !c.with_elim).map((c) => c.number);
  const titles = Object.fromEntries(detail.chapters.filter((c) => c.title).map((c) => [c.number, c.title]));
  return inTx(() => {
    const cur = !fresh && db.prepare(`SELECT id FROM idea_packs WHERE kind = 'game' AND source_game_id = ? ORDER BY id DESC LIMIT 1`).get(g.id);
    let id;
    if (cur) {
      id = cur.id;
      db.prepare('UPDATE idea_packs SET settings = ?, chapter_titles = ? WHERE id = ?').run(JSON.stringify(shared), JSON.stringify(titles), id);
      db.prepare('DELETE FROM idea_questions WHERE pack_id = ?').run(id);
    } else {
      id = createPack({ title: g.name.slice(0, 120), description: '', category: '', active: 0, sort: null, kind: 'game', chapter_titles: titles },
        { settings: shared, sourceGameId: g.id }).id;
    }
    // הפריט במשחק: question.type הוא "הסוג בפועל" (למשל boom / team_word – services/game.js), question.base – הסוג במאגר
    const map = new Map();
    detail.items.forEach((it, i) => {
      const lt = Q.legacyType(it.question.base || it.type || it.question.type);
      const { q } = Q.validate({ ...it.question, type: lt.type });
      map.set(it.question_id, insertIdea(id, q, i + 1, it.chapter, it.mode ?? it.question.mode ?? lt.mode));
    });
    db.prepare('UPDATE idea_packs SET settings = ? WHERE id = ?').run(JSON.stringify(mapSettings(shared, map)), id);
    return { pack: getPack(id), updated: Boolean(cur) };
  });
}

// הלקוח: "קבלת המשחק" – משחק חדש בחשבון שלו. שאלה שכבר יש במאגר שלו שאלה זהה לה לגמרי – המשחק משתמש בה;
// אחרת נוסף עותק למאגר (docs/SPEC-duplicates.md). מחזיר { id: המשחק החדש, added, reused }
// once – לחיצה על הפרסום באתר: אם כבר יש ללקוח משחק מהמשחק המוכן הזה שעוד לא התחיל, חוזרים אליו במקום ליצור עוד אחד
// any – המנהלת לוקחת לאזור האישי שלה גם משחק שעוד לא פורסם
function gameFromPack(packId, ownerId, { once = false, any = false } = {}) {
  const pack = getPack(packId);
  if (!pack || (!pack.active && !any) || pack.kind !== 'game') {
    const err = new Error('המשחק המוכן לא נמצא');
    err.status = 404;
    throw err;
  }
  const had = once && db.prepare(`SELECT id FROM games WHERE owner_id = ? AND pack_id = ? AND status = 'draft' ORDER BY id DESC LIMIT 1`).get(ownerId, pack.id);
  if (had) return { id: had.id, added: 0, reused: 0, existing: true };
  const list = packQuestions(pack.id);
  if (!list.length) {
    const err = new Error('אין שאלות במשחק המוכן');
    err.status = 400;
    throw err;
  }
  const game = require('./game');
  return inTx(() => {
    const used = new Set();   // שאלה יכולה להופיע רק פעם אחת במשחק – שתי שאלות זהות במשחק המוכן: השנייה עותק
    let reused = 0;
    const map = new Map();
    const items = list.map((it) => {
      const { q, errors } = Q.validate(it);
      if (errors.length) throw Object.assign(new Error(`שאלה לא תקינה במשחק המוכן: ${it.text}`), { status: 400 });
      const twin = dups.findTwin(q, ownerId, used) ?? dups.findEdited(q, ownerId, used, q.type === 'number' && it.mode === 'boom');
      if (twin) reused++;
      const id = twin ?? Q.insertQuestion(q, ownerId);
      used.add(id);
      map.set(it.id, id);
      return { question_id: id, chapter: it.chapter, mode: it.mode };
    });
    // מספרי הפרקים נשמרים רק אם לכל הפריטים יש פרק (אחרת – לפי הבומים)
    const explicit = items.every((x) => Number.isInteger(x.chapter) && x.chapter >= 1);
    // פריט באופן קבוצתי – המשחק הוא משחק עם קבוצות (settings.teams)
    const mapped = mapSettings(pack.settings, pack.settings.ids === 'idea' ? map : new Map());
    const settings = items.some((x) => x.mode === 'team') ? { ...mapped, teams: true } : mapped;
    const id = game.saveGame(null, {
      name: pack.title,
      settings,
      chapters: Object.entries(pack.chapter_titles).map(([number, title]) => ({ number: Number(number), title })),
      items: items.map((x) => ({ question_id: x.question_id, chapter: explicit ? x.chapter : null, mode: x.mode ?? null })),
    }, { ownerId, checkOwner: true });
    db.prepare('UPDATE games SET pack_id = ?, free_players = ? WHERE id = ?').run(pack.id, pack.free_players, id);
    return { id, added: items.length - reused, reused };
  });
}

module.exports = {
  updateEverywhere, withTwins, removeMany, removeEverywhere, unify,
  packFromGame, gameFromPack, packEditor, savePackEditor, library, setOrder, setBoost, setCover, coverPair, setTags,
  listPacks, getPack, packQuestions, getIdea, validatePack, createPack, updatePack, deletePack, insertIdea, updateIdea,
  roomFor, deleteIdea, copyFromBank, addToPack, copyToBank, readyQuestions, useQuestions,
};
