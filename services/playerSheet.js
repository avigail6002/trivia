// שחקנים מאקסל: תבנית להורדה, וקריאה של קובץ שחקנים (בלי לשמור דבר – השמירה ב-roster.addToGame)
const ICONS = require('../shared/icons.json');
const { readRows, writeXlsx, SheetError } = require('./sheet');
const { normPhone, iconOf, AVATAR_TEXT_MAX } = require('./players');

const MAX_PLAYERS = 500;
const COLUMNS = ['שם', 'טלפון', 'מספר אייקון', 'מילה לאייקון', 'צבע רקע'];

// צבעי הרקע לפי שם. הראשון בכל צבע – השם שמוצע בתבנית
const COLORS = [
  ['#C0392B', 'אדום'], ['#7A1F2B', 'בורדו', 'יין'], ['#D6498F', 'ורוד'], ['#E67E22', 'כתום'], ['#D35400', 'כתום כהה'],
  ['#F3A712', 'צהוב'], ['#B8955A', 'זהב', 'זהוב'], ['#8A6A2E', 'חום'], ['#27AE60', 'ירוק'], ['#3D6B4F', 'ירוק כהה'],
  ['#16A085', 'טורקיז', 'טורקיס'], ['#4FB3E8', 'תכלת', 'תכול'], ['#2980B9', 'כחול'], ['#1B2A41', 'כחול כהה'], ['#8E44AD', 'סגול'],
  ['#6E675B', 'אפור'], ['#2C3E50', 'אפור כהה'], ['#1F1F1F', 'שחור'],
];
const squash = (s) => String(s).replace(/[^\p{L}\p{N}]+/gu, '').toLowerCase();
const COLOR_BY_NAME = new Map(COLORS.flatMap(([hex, ...names]) => names.map((n) => [squash(n), hex])));

// הגיליון הראשון הוא של השחקנים (ממנו קוראים). בלי שורות דוגמה, כדי שלא ייקלטו כשחקנים
let cached = null;
function template() {
  cached ||= writeXlsx({ sheets: [
    { name: 'שחקנים', rows: [COLUMNS], widths: [26, 18, 16, 18, 16], textCols: [1], validations: [
      { col: 2, whole: [1, ICONS.length], title: 'מספר אייקון (לא חובה)', prompt: `מספר מ-1 עד ${ICONS.length}, לפי הגיליון "אייקונים"` },
      { col: 3, title: 'מילה לאייקון (לא חובה)', prompt: `עד ${AVATAR_TEXT_MAX} תווים. מופיעה בעיגול במקום השם, כשלא נבחר מספר אייקון` },
      { col: 4, list: COLORS.map((c) => c[1]), title: 'צבע רקע (לא חובה)', prompt: 'בחרו צבע מהרשימה. כל הצבעים בגיליון "צבעים"' },
    ] },
    { name: 'אייקונים', rows: [['מספר', 'אייקון', 'קבוצה'], ...ICONS.map((i) => [i.n, { v: i.e, fill: i.c }, i.g])], widths: [10, 12, 22] },
    { name: 'צבעים', rows: [['צבע', 'דוגמה'], ...COLORS.map(([fill, name]) => [name, { v: 'אבג', fill }])], widths: [16, 14] },
  ] });
  return cached;
}

// קובץ למשחק מורחב: שם, טלפון וקבוצה (רשימה נפתחת של הקבוצות). players – הרשימה הקיימת, לתיקון ולהעלאה מחדש
const groupTemplate = (groups, players = []) => writeXlsx({ sheets: [
  { name: 'שחקנים', rows: [['שם', 'טלפון', 'קבוצה'], ...players.map((p) => [p.name, p.phone, p.group])], widths: [28, 18, 24], textCols: [1], validations: [
    ...(groups.length ? [{ col: 2, ref: `'קבוצות'!$A$2:$A$${groups.length + 1}`, title: 'הקבוצה', prompt: 'בחרו מהרשימה, או כתבו שם של קבוצה חדשה' }] : []),
  ] },
  { name: 'קבוצות', rows: [['הקבוצות במשחק'], ...groups.map((n) => [n])], widths: [28] },
] });

// לאיזו עמודה כל כותרת שייכת. כותרות שלא מזוהות – לפי הסדר שבתבנית
function columnsOf(header) {
  const col = {};
  const phones = [];
  header.forEach((raw, i) => {
    const h = squash(raw);
    const family = h.includes('משפחה');
    const key = /טלפון|נייד|סלולרי|פלאפון|פלפון|phone|mobile/.test(h) ? 'phone'
      : /קבוצה|קבוצת|צוות|שולחן|group|team/.test(h) ? 'group'
      : /מילה|כינוי/.test(h) ? 'word'
      : /אייקון|איקון|icon/.test(h) ? 'icon'
      : /צבע|colou?r/.test(h) ? 'color'
      : family && /פרטי|ושם/.test(h) ? 'name'
      : family || /^lastname/.test(h) ? 'last'
      : /פרטי|^firstname/.test(h) ? 'first'
      : /^שם|name/.test(h) ? 'name' : '';
    if (key === 'phone') phones.push(i);
    else if (key && col[key] === undefined) col[key] = i;
  });
  // "שם" לצד "שם משפחה" הוא השם הפרטי
  if (col.name !== undefined && col.last !== undefined && squash(header[col.name]) === 'שם') { col.first ??= col.name; col.name = undefined; }
  const known = phones.length > 0 && (col.name ?? col.first ?? col.last) !== undefined;
  return known ? { ...col, phones, known } : { name: 0, phones: [1], icon: 2, word: 3, color: 4, known };
}

const validPhone = (v) => /^0\d{8,9}$/.test(normPhone(v));

// קובץ השחקנים → [{ line, name, phone, avatar_text, avatar_color, error, notes }] (ראו POST /api/players/parse-file).
// שורה 1 בקובץ היא תמיד הכותרות
function parsePlayers(buffer, { max = MAX_PLAYERS } = {}) {
  const all = readRows(buffer).map((r) => ({
    line: r.line,
    cells: r.cells.map((c) => c.replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim()),
  }));
  if (!all.length) throw new SheetError('הקובץ ריק');
  // שורת כותרת גדולה מעל הטבלה ("רשימת משתתפים"): הכותרות של העמודות הן בשורה אחרת בראש הקובץ
  if (!columnsOf(all[0].cells).known && !all[0].cells.some(validPhone)) {
    const at = all.slice(0, 6).findIndex((r) => columnsOf(r.cells).known);
    if (at > 0) all.splice(0, at);
  }
  const col = columnsOf(all[0].cells);
  const hasHeader = all[0].line === 1 || col.known;
  const data = hasHeader ? all.slice(1) : all;

  const rows = [];
  const phoneLine = new Map();
  const iconLine = new Map();
  for (const { line, cells } of data) {
    const cell = (i) => (i === undefined ? '' : cells[i] || '');
    const name = cell(col.name) || [cell(col.first), cell(col.last)].filter(Boolean).join(' ');
    const given = col.phones.map(cell).filter(Boolean);
    const raw = given.find(validPhone) || given[0] || '';
    if (!name && !raw) continue;
    if (rows.length >= max) throw new SheetError(`אפשר להעלות עד ${max} שחקנים בקובץ אחד`);

    const phone = validPhone(raw) ? normPhone(raw) : raw;
    const errors = [];
    if (!name) errors.push('חסר שם');
    else if (name.length > 40) errors.push('השם ארוך מדי');
    if (!raw) errors.push('חסר טלפון');
    else if (!validPhone(raw)) errors.push('מספר הטלפון לא תקין');
    else if (phoneLine.has(phone)) errors.push(`הטלפון כבר מופיע בשורה ${phoneLine.get(phone)}`);
    else phoneLine.set(phone, line);

    const error = errors.join(' · ');
    rows.push({ line, name, phone, group: cell(col.group), ...readAvatar(cell(col.icon), cell(col.word), cell(col.color), error ? null : iconLine, line), error });
  }
  // אין כותרות בקובץ: לא מאבדים בשקט את השחקן שבשורה הראשונה
  if (hasHeader && !col.known && all[0].cells.some(validPhone)) {
    rows.unshift({ line: all[0].line, name: all[0].cells[0] || '', phone: all[0].cells.find(validPhone), avatar_text: '', avatar_color: '', notes: [],
      error: 'השורה הראשונה מיועדת לכותרות ולכן השחקן לא נקלט. העבירו אותו לשורה 2' });
  }
  return rows;
}

// האייקון של שורה אחת: מספר / אימוג'י מהרשימה, ואם אין – מילה. iconLine – באיזו שורה כבר נבחר כל אייקון (null = לא לספור)
function readAvatar(iconCell, wordCell, colorCell, iconLine, line) {
  const notes = [];
  let color = '';
  if (colorCell) {
    const hex = /^#?([0-9a-f]{6})$/i.exec(colorCell);
    color = COLOR_BY_NAME.get(squash(colorCell)) || (hex ? '#' + hex[1].toUpperCase() : '');
    if (!color) notes.push(`צבע לא מוכר: ${colorCell}`);
  }
  const number = /^(\d+)(?:\.0+)?(?:\s|$)/.exec(iconCell);
  let icon = iconCell ? iconOf(iconCell) || (number && ICONS.find((i) => i.n === Number(number[1]))) || null : null;
  if (iconCell && !icon) notes.push(`אין אייקון ${iconCell}`);
  icon ||= iconOf(wordCell);
  if (icon && iconLine) {
    if (iconLine.has(icon.e)) { notes.push(`האייקון ${icon.e} כבר נבחר בשורה ${iconLine.get(icon.e)}`); icon = null; }
    else iconLine.set(icon.e, line);
  }
  if (icon) return { avatar_text: icon.e, avatar_color: color || icon.c, notes };
  let word = iconOf(wordCell) ? '' : wordCell;
  if (Array.from(word).length > AVATAR_TEXT_MAX) {
    notes.push(`המילה לאייקון ארוכה מדי (עד ${AVATAR_TEXT_MAX} תווים)`);
    word = '';
  }
  return { avatar_text: word, avatar_color: color, notes };
}

module.exports = { groupTemplate, template, parsePlayers };
