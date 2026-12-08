// הגדרות כלליות שנערכות מאזור הניהול (טבלת app_settings)
const { db } = require('../db');

const DEFAULTS = { trial_players: 5 };
const NUMERIC = new Set(['trial_players']);

function get(key) {
  const r = db.prepare('SELECT value FROM app_settings WHERE key = ?').get(key);
  const v = r ? r.value : DEFAULTS[key];
  return NUMERIC.has(key) ? Number(v) : v;
}

function set(key, value) {
  db.prepare(`INSERT INTO app_settings (key, value) VALUES (?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value`).run(key, String(value));
}

function all() {
  const out = {};
  for (const k of Object.keys(DEFAULTS)) out[k] = get(k);
  return out;
}

module.exports = { get, set, all, DEFAULTS };
