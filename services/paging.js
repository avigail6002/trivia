// עמודים לרשימות הארוכות באזור הניהול (טעינה בגלילה): limit ו-offset מהבקשה.
// בלי limit – null: הרשימה כולה, כמו קודם (למקומות שצריכים את כולה, למשל בחירת לקוח בטופס)
const DEFAULT = 50;
const MAX = 500;

function page(limit, offset) {
  if (limit === undefined || limit === null || limit === '') return null;
  return {
    limit: Math.min(Math.max(Math.trunc(Number(limit)) || DEFAULT, 1), MAX),
    offset: Math.max(Math.trunc(Number(offset)) || 0, 0),
  };
}

// שורה אחת יותר מהעמוד – כך יודעים אם יש עוד, בלי ספירה נוספת. fallback – המגבלה כשאין עמודים
const sql = (p, fallback = 0) => (p ? ` LIMIT ${p.limit + 1} OFFSET ${p.offset}` : fallback ? ` LIMIT ${fallback}` : '');

const result = (rows, p) => (p ? { items: rows.slice(0, p.limit), more: rows.length > p.limit } : { items: rows, more: false });

module.exports = { page, sql, result, DEFAULT, MAX };
