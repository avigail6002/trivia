// אייקון השחקן: תמונה שהועלתה, או טקסט קצר (ראשי תיבות / מילה שבחר) על רקע צבעוני
const PALETTE = [
  '#E4572E', '#3A86FF', '#2A9D8F', '#F3A712', '#8E5572',
  '#6D597A', '#E76F51', '#4361EE', '#06A77D', '#B5179E',
];

const avatarUrl = (file) => (file ? '/avatars/' + file : null);

function initials(name) {
  const s = String(name || '').trim();
  const auto = s.match(/^שחקן\s+(\d+)$/);   // שם אוטומטי "שחקן 1234"
  if (auto) return auto[1];
  const words = s.split(/\s+/).filter(Boolean);
  if (!words.length) return '?';
  if (words.length === 1) return Array.from(words[0]).slice(0, 2).join('');
  return Array.from(words[0])[0] + Array.from(words[1])[0];
}

const defaultColor = (id) => PALETTE[Math.abs(Number(id) || 0) % PALETTE.length];

function avatarOf(p) {
  return {
    url: avatarUrl(p.avatar_file),
    text: (p.avatar_text && String(p.avatar_text).trim()) || initials(p.name),
    color: p.avatar_color || defaultColor(p.id),
  };
}

module.exports = { PALETTE, avatarOf, avatarUrl, initials, defaultColor };
