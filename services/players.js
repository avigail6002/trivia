// אייקון השחקן: תמונה שהועלתה, או טקסט קצר (ראשי תיבות / מילה שבחר) על רקע צבעוני
const PALETTE = [
  '#E4572E', '#3A86FF', '#2A9D8F', '#F3A712', '#8E5572',
  '#6D597A', '#E76F51', '#4361EE', '#06A77D', '#B5179E',
];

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

// מספר טלפון אחיד: 972501234567 / +972-50-... / 0501234567 → 0501234567
function normPhone(raw) {
  let d = String(raw || '').replace(/\D/g, '');
  if (d.startsWith('972')) d = '0' + d.slice(3);
  if (d.length === 9 && !d.startsWith('0')) d = '0' + d;
  return d;
}

module.exports = { PALETTE, avatarOf, avatarUrl, initials, defaultColor, normPhone };
