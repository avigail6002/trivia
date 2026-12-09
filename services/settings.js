// הגדרות כלליות שנערכות מאזור הניהול (טבלת app_settings, ערכים כטקסט)
const { db } = require('../db');

// trial_enabled – האם יש משחק ניסיון חינם. trial_players – כמה משתתפים בו (כשהוא מופעל)
// transfer_details – פרטי החשבון להעברה בנקאית (נכנסים למענה בבקשת רכישה בלחיצה)
const DEFAULTS = { trial_enabled: false, trial_players: 5, transfer_details: '' };
const NUMERIC = new Set(['trial_players']);
const BOOLEAN = new Set(['trial_enabled']);

function get(key) {
  const r = db.prepare('SELECT value FROM app_settings WHERE key = ?').get(key);
  if (!r) return DEFAULTS[key];
  if (NUMERIC.has(key)) return Number(r.value);
  if (BOOLEAN.has(key)) return r.value === '1' || r.value === 'true';
  return r.value;
}

function set(key, value) {
  const v = BOOLEAN.has(key) ? (value ? '1' : '0') : String(value);
  db.prepare(`INSERT INTO app_settings (key, value) VALUES (?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value`).run(key, v);
}

function all() {
  const out = {};
  for (const k of Object.keys(DEFAULTS)) out[k] = get(k);
  return out;
}

// מספר המשתתפים במשחק ניסיון, או 0 כשאין ניסיון
function trialPlayers() {
  const n = get('trial_players');
  return get('trial_enabled') && Number.isInteger(n) && n > 0 ? n : 0;
}

// ערך JSON (למשל תוכן דף הנחיתה). מחזיר fallback אם אין ערך או שהוא פגום
function getJson(key, fallback) {
  const r = db.prepare('SELECT value FROM app_settings WHERE key = ?').get(key);
  if (!r) return fallback;
  try { return JSON.parse(r.value); } catch { return fallback; }
}

const setJson = (key, value) => set(key, JSON.stringify(value));

module.exports = { get, set, all, trialPlayers, getJson, setJson, DEFAULTS };
