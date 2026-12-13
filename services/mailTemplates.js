// הטקסטים של המיילים: ברירות המחדל ב-shared/mail-templates.json, והשינויים של המנהלת במסד (app_settings.mail_templates).
// נשמרים רק ההבדלים מברירת המחדל: { text: { "template.field": "..." } } – כמו בדף הנחיתה
const DEF = require('../shared/mail-templates.json');
const settings = require('./settings');

const KEY = 'mail_templates';
const MAX_TEXT = 3000;

const TEMPLATES = new Map(DEF.templates.map((t) => [t.id, t]));
const FIELDS = new Map(DEF.templates.flatMap((t) => Object.entries(t.fields).map(([f, def]) => [`${t.id}.${f}`, { ...def, template: t }])));

const clean = (v) => String(v).replace(/\r\n/g, '\n').trim().slice(0, MAX_TEXT);

// קלט → רק שדות מוכרים ששונו מברירת המחדל. errors: שדה חובה ריק, או שחסר בו פרט הכרחי (למשל {password})
function normalize(input = {}) {
  const text = {};
  const errors = [];
  for (const [key, value] of Object.entries((input && input.text) || {})) {
    const f = FIELDS.get(key);
    if (!f || typeof value !== 'string') continue;
    const v = clean(value);
    const where = `${f.template.title} – ${f.label}`;
    if (f.required && !v) { errors.push(`"${where}" לא יכול להיות ריק`); continue; }
    const missing = (f.needs || []).filter((n) => !v.includes(`{${n}}`));
    if (missing.length) { errors.push(`ב"${where}" חייב להופיע ${missing.map((n) => `{${n}}`).join(', ')}`); continue; }
    if (v !== f.text) text[key] = v;
  }
  return { value: { text }, errors };
}

// השינויים השמורים (ערכים שכבר לא תקינים – למשל שדה שהוסר – נופלים)
function get() {
  const raw = settings.getJson(KEY, null);
  return raw ? normalize(raw).value : { text: {} };
}

function save(input) {
  const { value, errors } = normalize(input);
  if (errors.length) throw Object.assign(new Error(errors.join(' · ')), { status: 400 });
  settings.setJson(KEY, value);
  return value;
}

// מילוי {פרטים}. פרט שלא מוכר נשאר כמו שהוא; פרט ריק נמחק יחד עם הרווח שלפניו ("שלום {name}," בלי שם → "שלום,")
function fill(text, vars) {
  return String(text).replace(/([ \t]*)\{(\w+)\}/g, (m, space, k) => {
    if (!(k in vars)) return m;
    const v = vars[k] === undefined || vars[k] === null ? '' : String(vars[k]);
    return v ? space + v : '';
  }).trim();
}

// t(field) לתבנית אחת: הטקסט (שמור או ברירת מחדל) עם הפרטים. overrides:
//   { text } – טיוטת נוסח המיילים שעוד לא נשמרה (לתצוגה מקדימה – במקום השמור)
//   { own: { שדה: טקסט } } – נוסח למייל אחד (בקשת משוב שהותאמה ללקוח, ראו ownTexts): גובר על השמור, גם כשהוא זהה לברירת המחדל
function texts(id, vars = {}, overrides = null) {
  const tpl = TEMPLATES.get(id);
  if (!tpl) throw new Error(`unknown mail template: ${id}`);
  const saved = overrides && overrides.text ? normalize(overrides).value.text : get().text;
  const own = (overrides && overrides.own) || {};
  return (field) => {
    const def = tpl.fields[field];
    if (!def) throw new Error(`unknown mail field: ${id}.${field}`);
    return fill(typeof own[field] === 'string' ? own[field] : saved[`${id}.${field}`] ?? def.text, vars);
  };
}

// נוסח שהמנהלת התאימה למייל אחד: { שדה: טקסט } → רק שדות של התבנית. שדה חובה ריק – שגיאה 400
function ownTexts(id, input) {
  const tpl = TEMPLATES.get(id);
  if (!tpl) throw new Error(`unknown mail template: ${id}`);
  const own = {};
  const errors = [];
  for (const [f, def] of Object.entries(tpl.fields)) {
    if (!input || typeof input[f] !== 'string') continue;
    const v = clean(input[f]);
    if (def.required && !v) errors.push(`"${def.label}" לא יכול להיות ריק`);
    else own[f] = v;
  }
  if (errors.length) throw Object.assign(new Error(errors.join(' · ')), { status: 400 });
  return own;
}

// השדות של תבנית אחת (לטופס): [{ id, label, multiline, required }]
const fieldsOf = (id) => Object.entries((TEMPLATES.get(id) || { fields: {} }).fields)
  .map(([f, def]) => ({ id: f, label: def.label, multiline: Boolean(def.multiline), required: Boolean(def.required) }));

const list = () => DEF.templates.map(({ id, title, to, when, vars, fields }) => ({ id, title, to, when, vars, fields }));
const sample = (id) => ({ ...(TEMPLATES.get(id) || {}).sample });
const has = (id) => TEMPLATES.has(id);

// ---------- ראש המייל: הטקסט "7-בום" או תמונת לוגו שהמנהלת העלתה ----------
// { mode: 'text' | 'image', file: שם הקובץ ב-data/brand, width, height: מידות התמונה המקורית, size: הגובה במייל, bg: dark | light }
const HEADER_KEY = 'mail_header';
const HEADER_DEFAULT = { mode: 'text', file: '', width: 0, height: 0, size: 56, bg: 'dark' };
const BG = { dark: '#161B2E', light: '#FFFFFF' };

function header() {
  const h = { ...HEADER_DEFAULT, ...settings.getJson(HEADER_KEY, {}) };
  if (h.mode === 'image' && !h.file) h.mode = 'text';
  return h;
}

// עדכון חלקי: { mode, size, bg } ו/או קובץ חדש { file, width, height }. מחזיר את המצב החדש ואת הקובץ הקודם (למחיקה)
function setHeader(patch = {}) {
  const cur = header();
  const next = { ...cur };
  if (patch.mode !== undefined) {
    if (!['text', 'image'].includes(patch.mode)) throw Object.assign(new Error('סוג הכותרת אינו תקין'), { status: 400 });
    next.mode = patch.mode;
  }
  if (patch.size !== undefined) {
    const n = Number(patch.size);
    if (!Number.isInteger(n) || n < 24 || n > 120) throw Object.assign(new Error('גובה הלוגו חייב להיות בין 24 ל-120 פיקסלים'), { status: 400 });
    next.size = n;
  }
  if (patch.bg !== undefined) {
    if (!BG[patch.bg]) throw Object.assign(new Error('צבע הרקע אינו תקין'), { status: 400 });
    next.bg = patch.bg;
  }
  if (patch.file) Object.assign(next, { file: patch.file, width: patch.width, height: patch.height, mode: 'image' });
  if (next.mode === 'image' && !next.file) throw Object.assign(new Error('קודם מעלים תמונת לוגו'), { status: 400 });
  settings.setJson(HEADER_KEY, next);
  return { header: next, previous: patch.file && cur.file !== patch.file ? cur.file : '' };
}

const headerBg = (h) => BG[h.bg] || BG.dark;

module.exports = { get, save, normalize, texts, ownTexts, fieldsOf, fill, list, sample, has, header, setHeader, headerBg };
