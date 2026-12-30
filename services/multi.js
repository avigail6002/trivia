// ערך של מסנן בבחירה מרובה, כמו שהאתר שולח (multiParam ב-components/MultiSelect.jsx):
//   '' – הכול,  'a,b' – רק אלה,  '!a,b' – הכול חוץ מאלה,  ',' – לא נבחר כלום. כל ערך מקודד (encodeURIComponent), וערך יחיד עובד כרגיל
const decode = (s) => { try { return decodeURIComponent(s); } catch { return s; } };

// null – בלי סינון. valid – אילו ערכים מוכרים; כשאין אף ערך מוכר – בלי סינון
function parse(raw, valid = null) {
  const text = String(raw ?? '');
  if (!text) return null;
  const not = text.startsWith('!');
  const given = (not ? text.slice(1) : text).split(',').filter(Boolean).map(decode);
  const list = valid ? given.filter(valid) : given;
  return !list.length && (not || given.length) ? null : { not, list };
}

// תנאי SQL על ביטוי אחד: { sql, params }, או null. map – הערך כמו שהוא שמור במסד
function where(raw, expr, valid = null, map = (x) => x) {
  const m = parse(raw, valid);
  if (!m) return null;
  if (!m.list.length) return { sql: '0', params: [] };
  const marks = m.list.map(() => '?').join(',');
  return { sql: m.not ? `(${expr} IS NULL OR ${expr} NOT IN (${marks}))` : `${expr} IN (${marks})`, params: m.list.map(map) };
}

// כשלכל ערך יש תנאי SQL משלו: conds = { ערך: תנאי }
function whereAny(raw, conds) {
  const m = parse(raw, (x) => Object.hasOwn(conds, x));
  if (!m) return null;
  if (!m.list.length) return '0';
  const any = m.list.map((x) => `COALESCE((${conds[x]}), 0)`).join(' OR ');
  return m.not ? `NOT (${any})` : `(${any})`;
}

module.exports = { parse, where, whereAny };
