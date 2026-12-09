// מסמכים משפטיים (תנאי שימוש, פרטיות, נגישות): ברירות המחדל ב-shared/legal-content.json,
// והשינויים של המנהלת במסד (app_settings.legal):
//   { vars: {operator: '...'}, docs: {terms: {title, intro, sections}}, updated: {terms: 'YYYY-MM-DD'}, draft: true|false }
// מסמך שלא נערך נשאר ברירת המחדל (ומתעדכן עם הקוד). תאריך העדכון נקבע אוטומטית כשמסמך משתנה
const DEF = require('../shared/legal-content.json');
const settings = require('./settings');
const { localDate } = require('../tz');

const KEY = 'legal';
const DOCS = DEF.order;
const MAX = { title: 120, intro: 3000, heading: 200, para: 3000, sections: 60, paras: 40, vars: 300 };

const today = () => localDate();
const clean = (v, max) => (typeof v === 'string' ? v.replace(/\r\n/g, '\n').trim().slice(0, max) : '');
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function stored() {
  const raw = settings.getJson(KEY, null) || {};
  return {
    vars: raw.vars && typeof raw.vars === 'object' ? raw.vars : {},
    docs: raw.docs && typeof raw.docs === 'object' ? raw.docs : {},
    updated: raw.updated && typeof raw.updated === 'object' ? raw.updated : {},
    draft: raw.draft !== false,
  };
}

// מסמך מהמנהלת → מבנה תקין; מחזיר null אם אין בו כלום
function normalizeDoc(input) {
  if (!input || typeof input !== 'object') return null;
  const sections = (Array.isArray(input.sections) ? input.sections : []).slice(0, MAX.sections).map((s) => ({
    h: clean(s?.h, MAX.heading),
    p: (Array.isArray(s?.p) ? s.p : String(s?.p || '').split('\n')).map((t) => clean(t, MAX.para)).filter(Boolean).slice(0, MAX.paras),
  })).filter((s) => s.h || s.p.length);
  const doc = { title: clean(input.title, MAX.title), intro: clean(input.intro, MAX.intro), sections };
  return doc.title || doc.intro || sections.length ? doc : null;
}

const varsOf = (s) => Object.fromEntries(Object.entries(DEF.vars).map(([k, v]) => [k, s.vars[k] ?? v.text]));
const docOf = (s, id) => s.docs[id] || DEF.docs[id];

// לעריכה בניהול: הכל, כולל ברירות המחדל לצורך השוואה ו"איפוס"
function get() {
  const s = stored();
  return {
    draft: s.draft,
    vars: varsOf(s),
    var_defs: DEF.vars,
    order: DOCS,
    docs: Object.fromEntries(DOCS.map((id) => [id, { ...docOf(s, id), custom: Boolean(s.docs[id]), updated: s.updated[id] || null }])),
    defaults: DEF.docs,
  };
}

// שמירה: { draft, vars, docs: {id: doc | null(=איפוס)} } – שדות שלא נשלחו לא משתנים
function save(input = {}) {
  const s = stored();
  const before = { vars: varsOf(s), docs: Object.fromEntries(DOCS.map((id) => [id, docOf(s, id)])) };
  if (typeof input.draft === 'boolean') s.draft = input.draft;

  if (input.vars && typeof input.vars === 'object') {
    for (const [k, def] of Object.entries(DEF.vars)) {
      if (!(k in input.vars)) continue;
      const v = clean(input.vars[k], MAX.vars);
      if (!v || v === def.text) delete s.vars[k]; else s.vars[k] = v;
    }
  }
  if (input.docs && typeof input.docs === 'object') {
    for (const id of DOCS) {
      if (!(id in input.docs)) continue;
      const doc = normalizeDoc(input.docs[id]);
      if (!doc || same(doc, normalizeDoc(DEF.docs[id]))) delete s.docs[id]; else s.docs[id] = doc;
    }
  }

  // תאריך עדכון: למסמך שהתוכן שלו השתנה, וכשפרטי העסק משתנים – לכולם
  const varsChanged = !same(before.vars, varsOf(s));
  for (const id of DOCS) {
    if (varsChanged || !same(before.docs[id], docOf(s, id))) s.updated[id] = today();
  }
  settings.setJson(KEY, s);
  return get();
}

// לדף הציבורי: מסמך אחד אחרי מילוי המשתנים
function publicDoc(id) {
  if (!DOCS.includes(id)) return null;
  const s = stored();
  const vars = { ...varsOf(s), updated: s.updated[id] ? s.updated[id].split('-').reverse().join('/') : '[תאריך עדכון]' };
  const fill = (t) => t.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));
  const d = docOf(s, id);
  return {
    id,
    draft: s.draft,
    updated: vars.updated,
    title: fill(d.title),
    intro: fill(d.intro),
    sections: d.sections.map((x) => ({ h: fill(x.h), p: x.p.map(fill) })),
    nav: DOCS.map((k) => ({ id: k, title: docOf(s, k).title })),
  };
}

module.exports = { get, save, publicDoc, DOCS };
