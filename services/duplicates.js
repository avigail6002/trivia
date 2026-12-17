// כפילויות במאגר השאלות (docs/SPEC-duplicates.md): מה נחשב "זהה לגמרי", הספירה לטבלת המאגר,
// השאלה הזהה שכבר במאגר (בקבלת משחק מוכן), ואיחוד עותקים זהים.
// הכול בתוך המאגר של חשבון אחד, ובלי העתקים השמורים של שאלות ששוחקו (history_of – services/questions.js, keepPlayed)
const { db } = require('../db');
const Q = require('./questions');

// טביעת התוכן: כל מה שנשמר בשאלה, אחרי הנרמול של השמירה – בלי מזהה, בעלים, זמן יצירה ומשחקים.
// שתי שאלות עם אותה טביעה – זהות לגמרי (נוסח, סוג, תשובות, קטגוריה, קושי, זמנים, מדיה והגדרות)
const keyOf = (q) => JSON.stringify(Q.values(q));
const keyOfRow = (row) => keyOf(Q.validate(Q.toQuestion(row)).q);

// שאלה במאגר של החשבון שזהה לגמרי ל-q (המזהה – הוותיקה מביניהן), או null. skip – מזהים שלא לבחור
function findTwin(q, ownerId, skip = new Set()) {
  const key = keyOf(q);
  const hit = db.prepare('SELECT * FROM questions WHERE history_of IS NULL AND owner_id IS ? AND text = ? ORDER BY id')
    .all(ownerId ?? null, q.text).find((r) => !skip.has(r.id) && keyOfRow(r) === key);
  return hit ? hit.id : null;
}

// השאלות שהנוסח שלהן חוזר במאגר (ownerId null = כל המאגרים, כל חשבון בנפרד), מקובצות:
// [{ owner_id, text, rows, twins: [[שורות זהות לגמרי, הוותיקה ראשונה], ...] }]
function groups(ownerId = null) {
  const own = ownerId != null ? 'AND owner_id = ?' : '';
  const rows = db.prepare(`SELECT q.* FROM questions q
    JOIN (SELECT owner_id, text FROM questions WHERE history_of IS NULL ${own} GROUP BY owner_id, text HAVING COUNT(*) > 1) d
      ON d.text = q.text AND d.owner_id IS q.owner_id
    WHERE q.history_of IS NULL ORDER BY q.id`).all(...(ownerId != null ? [ownerId] : []));
  const byText = new Map();
  for (const r of rows) {
    const k = `${r.owner_id}\u0000${r.text}`;
    if (!byText.has(k)) byText.set(k, { owner_id: r.owner_id, text: r.text, rows: [] });
    byText.get(k).rows.push(r);
  }
  return [...byText.values()].map((g) => {
    const byKey = new Map();
    for (const r of g.rows) {
      const k = keyOfRow(r);
      if (!byKey.has(k)) byKey.set(k, []);
      byKey.get(k).push(r);
    }
    return { ...g, twins: [...byKey.values()].filter((l) => l.length > 1) };
  });
}

// לטבלת המאגר: לכל שאלה שהנוסח שלה חוזר – { same: כמה שאלות בנוסח הזה, twins: כמה זהות לה לגמרי (בלעדיה),
// twin_of: בעותק מיותר – המזהה של השאלה שתישאר באיחוד (הוותיקה); בשאר – null },
// וסיכום: texts = כמה נוסחים חוזרים, extra = כמה עותקים זהים מיותרים (מה שהאיחוד יעביר לארכיון)
function info(ownerId = null) {
  const byId = new Map();
  let extra = 0;
  const list = groups(ownerId);
  for (const g of list) {
    for (const r of g.rows) byId.set(r.id, { same: g.rows.length, twins: 0, twin_of: null });
    for (const t of g.twins) {
      extra += t.length - 1;
      t.forEach((r, i) => Object.assign(byId.get(r.id), { twins: t.length - 1, twin_of: i ? t[0].id : null }));
    }
  }
  return { byId, texts: list.length, extra };
}

// איחוד עותקים זהים לגמרי. מכל קבוצה נשארת הוותיקה; התשובות, הפריטים במשחקים והמצב השמור של הסבבים עוברים אליה
// (התוכן זהה – שום דוח לא משתנה), וגם העתקים שמורים שהצביעו על העותק. העותק עובר לארכיון (אפשר לשחזר).
// ids – רק השאלות האלה (null = כל המאגר של ownerId). לא מאוחד – ומוחזר ב-busy עם הסיבה:
// עותק שמוצג ברגע זה במשחק פעיל, או משחק שיש בו גם העותק וגם השאלה שנשארת.
// מחזיר { merged, busy: [{ id, text, reason }] }
function merge({ ownerId, ids = null, by = null, reason = 'customer' }) {
  const archive = require('./archive');
  const only = ids ? new Set(ids.map(Number)) : null;
  const shared = db.prepare(`SELECT 1 FROM
      (SELECT game_id FROM game_questions WHERE question_id = ? UNION SELECT game_id FROM answers WHERE question_id = ?) a
    JOIN (SELECT game_id FROM game_questions WHERE question_id = ? UNION SELECT game_id FROM answers WHERE question_id = ?) b
      ON a.game_id = b.game_id LIMIT 1`);
  const out = { merged: 0, busy: [] };
  archive.tx(() => {
    for (const g of groups(ownerId)) {
      for (const twins of g.twins) {
        const list = only ? twins.filter((r) => only.has(r.id)) : twins;
        if (list.length < 2) continue;
        const [keep, ...rest] = list;
        for (const dup of rest) {
          const live = Q.liveNow(dup.id);
          if (live) { out.busy.push({ id: dup.id, text: dup.text, reason: `מוצגת עכשיו במשחק "${live.name}"` }); continue; }
          if (shared.get(dup.id, dup.id, keep.id, keep.id)) { out.busy.push({ id: dup.id, text: dup.text, reason: 'שני העותקים נמצאים באותו משחק' }); continue; }
          Q.moveRefs(dup.id, keep.id);
          db.prepare('UPDATE questions SET history_of = ? WHERE history_of = ?').run(keep.id, dup.id);
          archive.move('question', dup.id, { reason, by });
          out.merged++;
        }
      }
    }
  });
  return out;
}

module.exports = { keyOf, keyOfRow, findTwin, info, merge };
