// אייקון השחקן: תמונה שהועלתה, או טקסט קצר (ראשי תיבות / מילה שבחר) על רקע צבעוני
// רק צבעי 7-בום, כמו הרקעים של האייקונים (tools/icons/build.mjs)
const PALETTE = ['#2B62AE', '#CC4E12', '#2F8CCB', '#B9770E', '#3D5190', '#1F6FA5', '#D9661A', '#26395A'];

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

module.exports = { PALETTE, avatarOf, avatarUrl, initials, defaultColor, normPhone, iconOf, avatarErrors, AVATAR_TEXT_MAX };
