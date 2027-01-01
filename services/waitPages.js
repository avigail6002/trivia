// דף ההמתנה ומסך הסיום (client/src/screen/WaitPage.jsx): הנוסח הכללי לכל המשחקים, שעורכת המנהלת (app_settings.wait_page).
// במשחק (settings.wait) נשמר רק מה ששונה מהכללי: כותרת וטקסט ריקים / join, site = null – לפי הכללי.
// לכן שינוי בכללי מגיע לכל משחק שלא כתבו לו נוסח משלו
const { db } = require('../db');
const settings = require('./settings');
const WAIT_PAGE = require('../shared/wait-page.json');
const BACKDROPS = require('../shared/backdrops.json');

const KEY = 'wait_page';
const KINDS = ['before', 'break', 'end'];
// backdrop: '' = הרקע של כל משחק, fire-ice = אש וקרח, או אחד מ-shared/backdrops.json
const DEFAULTS = Object.freeze({ ...Object.fromEntries(KINDS.map((k) => [k, WAIT_PAGE[k]])), join: true, site: true, backdrop: '' });
const BACK_KEYS = new Set(['', 'fire-ice', ...BACKDROPS.map((b) => b.k)]);

const line = (v, max) => String(v ?? '').replace(/\r\n/g, '\n').trim().slice(0, max);
const part = (p) => ({ title: line(p?.title, WAIT_PAGE.title_max), text: line(p?.text, WAIT_PAGE.text_max) });
const same = (a, b) => a.title === b.title && a.text === b.text;
const flag = (v) => (v == null ? null : v !== false);

let cache = null;
function base() {
  if (!cache) cache = { ...DEFAULTS, ...settings.getJson(KEY, {}) };
  return cache;
}

// מה שנשמר במשחק: רק מה ששונה מהכללי
function own(v, from = base()) {
  const out = {};
  for (const k of KINDS) {
    const p = part(v?.[k]);
    out[k] = same(p, from[k]) ? { title: '', text: '' } : p;
  }
  for (const k of ['join', 'site']) out[k] = flag(v?.[k]) === from[k] ? null : flag(v?.[k]);
  return out;
}

// מה שמוצג במשחק: הנוסח שלו, ומה שחסר – מהכללי
function resolve(v) {
  const b = base();
  const out = { backdrop: b.backdrop };
  for (const k of KINDS) out[k] = v?.[k]?.title || v?.[k]?.text ? { title: v[k].title || b[k].title, text: v[k].text } : b[k];
  for (const k of ['join', 'site']) out[k] = v?.[k] ?? b[k];
  return out;
}

// שמירה מאזור הניהול. משחק שהנוסח שלו היה זהה לכללי הקודם ממשיך ללכת אחרי הכללי
function save(input) {
  const before = base();
  const next = { join: input?.join !== false, site: input?.site !== false, backdrop: BACK_KEYS.has(input?.backdrop) ? input.backdrop : '' };
  for (const k of KINDS) {
    const p = part(input?.[k]);
    next[k] = { title: p.title || DEFAULTS[k].title, text: p.text };
  }
  const put = db.prepare("UPDATE games SET settings = json_set(settings, '$.wait', json(?)) WHERE id = ?");
  for (const g of db.prepare("SELECT id, json_extract(settings, '$.wait') AS wait FROM games WHERE json_extract(settings, '$.wait') IS NOT NULL").all()) {
    const wait = JSON.stringify(own(JSON.parse(g.wait), before));
    if (wait !== g.wait) put.run(wait, g.id);
  }
  settings.setJson(KEY, next);
  cache = null;
  return base();
}

module.exports = { DEFAULTS, base, own, resolve, save };
