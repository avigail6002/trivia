// אייקון השחקן: תמונה שהועלתה, או טקסט קצר (ראשי תיבות / מילה שבחר) על רקע צבעוני
// שחקן בלי אייקון ובלי צבע שבחרו לו: העיגול של 7-בום, כמו האייקונים (הטבעת מצוירת ב-Avatar.jsx)
const PALETTE = ['#22365A'];

const { db } = require('../db');
const ICONS = require('../shared/icons.json');

const avatarUrl = (file) => (file ? '/avatars/' + file : null);

// הטקסט שבאייקון כשאין תמונה ולא נבחרה מילה: מה שמזהה את השחקן הכי ברור –
// שם קצר במלואו, אחרת השם הפרטי, ורק בשם פרטי ארוך מאוד – ראשי תיבות. "שחקן 1234" (רישום אוטומטי) → 1234
const ICON_MAX = 6;
function initials(name) {
  const s = String(name || '').trim().replace(/\s+/g, ' ');
  const auto = s.match(/^שחקן (\d+)$/);
  if (auto) return auto[1];
  const words = s.split(' ').filter(Boolean);
  if (!words.length) return '?';
  if (Array.from(s).length <= ICON_MAX) return s;
  if (Array.from(words[0]).length <= ICON_MAX) return words[0];
  return words.length > 1 ? Array.from(words[0])[0] + Array.from(words[1])[0] : Array.from(words[0]).slice(0, 2).join('');
}

const defaultColor = (id) => PALETTE[Math.abs(Number(id) || 0) % PALETTE.length];

function avatarOf(p) {
  return {
    url: avatarUrl(p.avatar_file),
    text: (p.avatar_text && String(p.avatar_text).trim()) || initials(p.name),
    color: p.avatar_color || defaultColor(p.id),
  };
}

// האייקון מהרשימה (shared/icons.json) שהטקסט הוא האימוג'י שלו, או null
const plain = (s) => String(s ?? '').replace(/\ufe0f/g, '').trim();
const ICON_BY_EMOJI = new Map(ICONS.map((i) => [plain(i.e), i]));
const iconOf = (text) => ICON_BY_EMOJI.get(plain(text)) || null;

// בדיקת המילה והצבע של האייקון. מחזיר רשימת שגיאות
const AVATAR_TEXT_MAX = 12;
function avatarErrors(text, color) {
  const errors = [];
  if (Array.from(text).length > AVATAR_TEXT_MAX) errors.push(`הטקסט באייקון ארוך מדי (עד ${AVATAR_TEXT_MAX} תווים)`);
  if (color && !/^#[0-9a-fA-F]{6}$/.test(color)) errors.push('צבע האייקון חייב להיות בפורמט ‎#RRGGBB');
  return errors;
}

// מספר טלפון אחיד: 972501234567 / +972-50-... / 0501234567 → 0501234567
function normPhone(raw) {
  let d = String(raw || '').replace(/\D/g, '');
  if (d.startsWith('972')) d = '0' + d.slice(3);
  if (d.length === 9 && !d.startsWith('0')) d = '0' + d;
  return d;
}

// ---------- שם ואייקון לפי חשבון (טבלת player_names) ----------
// השחקן (שורה מטבלת players) כמו שהחשבון owner רואה אותו. בלי שורה משלו – הפרטים הכלליים.
// התמונה הכללית לא מוצגת לו: היא הועלתה אצל חשבון אחר
const ownName = (owner, id) => (owner == null ? null
  : db.prepare('SELECT name, avatar_text, avatar_color FROM player_names WHERE owner_id = ? AND player_id = ?').get(owner, id) || null);
function seenBy(owner, p) {
  const own = p && ownName(owner, p.id);
  return own ? { ...p, ...own, avatar_file: null, own_name: true } : p;
}
function setOwnName(owner, id, { name, avatar_text = '', avatar_color = '' }) {
  db.prepare(`INSERT INTO player_names (owner_id, player_id, name, avatar_text, avatar_color) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT (owner_id, player_id) DO UPDATE SET name = excluded.name, avatar_text = excluded.avatar_text, avatar_color = excluded.avatar_color`)
    .run(owner, id, name, avatar_text, avatar_color);
}
const byName = (a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);

module.exports = { ownName, seenBy, setOwnName, byName, PALETTE, avatarOf, avatarUrl, initials, defaultColor, normPhone, iconOf, avatarErrors, AVATAR_TEXT_MAX };
