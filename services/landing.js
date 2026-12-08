// תוכן דף הנחיתה: ברירות המחדל ב-shared/landing-content.json, והשינויים של המנהלת במסד (app_settings.landing).
// נשמרים רק ההבדלים מברירת המחדל: { sections: {id: true/false}, blocks: {key: true/false}, text: {"key.field": "..."} }
// כך שינוי טקסט בקוד (ברירת מחדל חדשה) מגיע לאתר, אלא אם המנהלת כבר שינתה את אותו טקסט
const DEF = require('../shared/landing-content.json');
const settings = require('./settings');

const KEY = 'landing';
const MAX_TEXT = 3000;

const SECTIONS = new Map(DEF.sections.map((s) => [s.id, s]));
const BLOCKS = new Map(DEF.sections.flatMap((s) => s.blocks.map((b) => [b.key, b])));
const FIELDS = new Map([...BLOCKS.values()].flatMap((b) => Object.entries(b.fields).map(([f, def]) => [`${b.key}.${f}`, def])));

const EMPTY = () => ({ sections: {}, blocks: {}, text: {} });

// השינויים השמורים, אחרי ניקוי מפתחות שכבר לא קיימים
function get() {
  const raw = settings.getJson(KEY, null);
  return raw ? normalize(raw) : EMPTY();
}

// קלט מהמנהלת (או מהמסד) → רק מפתחות מוכרים, ורק מה ששונה מברירת המחדל
function normalize(input = {}) {
  const out = EMPTY();
  for (const [id, show] of Object.entries(input.sections || {})) {
    const s = SECTIONS.get(id);
    if (s && s.hideable !== false && !show) out.sections[id] = false;
  }
  for (const [key, show] of Object.entries(input.blocks || {})) {
    const b = BLOCKS.get(key);
    if (!b || b.hideable === false) continue;
    const defaultShow = !b.hidden;
    if (Boolean(show) !== defaultShow) out.blocks[key] = Boolean(show);
  }
  for (const [key, value] of Object.entries(input.text || {})) {
    const f = FIELDS.get(key);
    if (!f || typeof value !== 'string') continue;
    const text = value.replace(/\r\n/g, '\n').trim().slice(0, MAX_TEXT);
    if (text !== f.text) out.text[key] = text;
  }
  return out;
}

function save(input) {
  const clean = normalize(input);
  settings.setJson(KEY, clean);
  return clean;
}

// למבקרים בדף הנחיתה: השינויים + האם יש ניסיון חינם (בלעדיו אזור המחירים לא מוצג)
const publicView = () => ({ content: get(), trial_players: settings.trialPlayers() });

module.exports = { get, save, normalize, publicView };
