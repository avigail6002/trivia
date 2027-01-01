// דף ההמתנה ומסך הסיום (client/src/screen/WaitPage.jsx): הנוסח הכללי לכל המשחקים, שעורכת המנהלת (app_settings.wait_page).
// במשחק (settings.wait) נשמר רק מה ששונה מהכללי: כותרת וטקסט ריקים / backdrop, join, site = null – לפי הכללי.
// לכן שינוי בכללי מגיע לכל משחק שלא כתבו לו נוסח משלו
const { db } = require('../db');
const settings = require('./settings');
const WAIT_PAGE = require('../shared/wait-page.json');
const BACKDROPS = require('../shared/backdrops.json');

const KEY = 'wait_page';
const KINDS = ['before', 'break', 'end'];
// backdrop של כל דף: '' = הרקע של המשחק, fire-ice = אש וקרח, אחד מ-shared/backdrops.json, או קובץ שהועלה למוסדות (big_backdrops)
const DEFAULTS = Object.freeze({ ...Object.fromEntries(KINDS.map((k) => [k, { ...WAIT_PAGE[k], backdrop: '' }])), join: true, site: true });
const FIXED = new Set(['', 'fire-ice', ...BACKDROPS.map((b) => b.k)]);

// הרקעים שהועלו ואפשר לבחור: בכללי – המשותפים לכל המוסדות; במשחק של מוסד – גם שלו; במשחק רגיל אין
function uploads(gameId = null) {
  if (!gameId) return db.prepare('SELECT file FROM big_backdrops WHERE institution_id IS NULL GROUP BY file ORDER BY MIN(id)').all().map((r) => r.file);
  return db.prepare(`SELECT b.file FROM big_backdrops b JOIN big_games g ON g.game_id = ?
    WHERE b.institution_id IS NULL OR b.institution_id = g.institution_id GROUP BY b.file ORDER BY MIN(b.id)`).all(gameId).map((r) => r.file);
}
// רקע לא מוכר = null. keep – מה שכבר נבחר: רקע שהוסר מהרשימה נשאר במי שבחר בו
const backOf = (v, gameId, keep) => (v != null && (FIXED.has(v) || v === keep || uploads(gameId).includes(v)) ? v : null);

const line = (v, max) => String(v ?? '').replace(/\r\n/g, '\n').trim().slice(0, max);
const part = (p) => ({ title: line(p?.title, WAIT_PAGE.title_max), text: line(p?.text, WAIT_PAGE.text_max) });
const flag = (v) => (v == null ? null : v !== false);

let cache = null;
function base() {
  if (!cache) cache = { ...DEFAULTS, ...settings.getJson(KEY, {}) };
  return cache;
}

// מה שנשמר במשחק: רק מה ששונה מהכללי. before – מה ששמור בו עכשיו
function own(v, { gameId = null, before = null, from = base() } = {}) {
  const out = {};
  for (const k of KINDS) {
    const p = part(v?.[k]);
    const back = backOf(v?.[k]?.backdrop, gameId, before?.[k]?.backdrop ?? from[k].backdrop);
    out[k] = { ...(p.title === from[k].title && p.text === from[k].text ? { title: '', text: '' } : p), backdrop: back === from[k].backdrop ? null : back };
  }
  for (const k of ['join', 'site']) out[k] = flag(v?.[k]) === from[k] ? null : flag(v?.[k]);
  return out;
}

// מה שמוצג במשחק: הנוסח שלו, ומה שחסר – מהכללי
function resolve(v) {
  const b = base();
  const out = {};
  for (const k of KINDS) {
    const p = v?.[k];
    out[k] = { ...(p?.title || p?.text ? { title: p.title || b[k].title, text: p.text } : { title: b[k].title, text: b[k].text }), backdrop: p?.backdrop ?? b[k].backdrop };
  }
  for (const k of ['join', 'site']) out[k] = v?.[k] ?? b[k];
  return out;
}

// שמירה מאזור הניהול. משחק שהנוסח שלו היה זהה לכללי הקודם ממשיך ללכת אחרי הכללי
function save(input) {
  const before = base();
  const next = { join: input?.join !== false, site: input?.site !== false };
  for (const k of KINDS) {
    const p = part(input?.[k]);
    next[k] = { title: p.title || DEFAULTS[k].title, text: p.text, backdrop: backOf(input?.[k]?.backdrop, null, before[k].backdrop) ?? '' };
  }
  const put = db.prepare("UPDATE games SET settings = json_set(settings, '$.wait', json(?)) WHERE id = ?");
  for (const g of db.prepare("SELECT id, json_extract(settings, '$.wait') AS wait FROM games WHERE json_extract(settings, '$.wait') IS NOT NULL").all()) {
    const was = JSON.parse(g.wait);
    const wait = JSON.stringify(own(was, { gameId: g.id, before: was, from: before }));
    if (wait !== g.wait) put.run(wait, g.id);
  }
  settings.setJson(KEY, next);
  cache = null;
  return base();
}

module.exports = { DEFAULTS, uploads, base, own, resolve, save };
