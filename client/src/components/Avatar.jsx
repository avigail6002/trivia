// אייקון שחקן משותף לכל המסכים.
// avatar = { url, text, color } כפי שמגיע מהשרת. אם אין תמונה – מוצגים ראשי תיבות של המילה/השם על רקע צבעוני.
const PALETTE = ['#C0392B', '#D35400', '#B8955A', '#27AE60', '#16A085', '#2980B9', '#8E44AD', '#2C3E50', '#7A1F2B', '#3D6B4F'];

export function colorFor(seed = '') {
  let h = 0;
  for (const ch of String(seed)) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length];
}

export function initialsOf(text = '') {
  const words = String(text).trim().split(/\s+/).filter(Boolean);
  if (!words.length) return '?';
  if (words.length === 1) return [...words[0]].slice(0, 2).join('');
  return [...words[0]][0] + [...words[1]][0];
}

export default function Avatar({ avatar = {}, name = '', size = 48, className = '', style, title }) {
  const label = avatar.text || name;
  const bg = avatar.color || colorFor(name || label);
  const base = {
    width: size, height: size, borderRadius: '50%', flex: 'none',
    display: 'inline-grid', placeItems: 'center', overflow: 'hidden',
    ...style,
  };
  if (avatar.url) {
    return (
      <span className={`avatar ${className}`} style={base} title={title ?? name}>
        <img src={avatar.url} alt={name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} draggable={false} />
      </span>
    );
  }
  return (
    <span
      className={`avatar ${className}`} title={title ?? name}
      style={{
        ...base, background: bg, color: '#fff', fontWeight: 700,
        fontFamily: "'Assistant', sans-serif", fontSize: size * 0.38, lineHeight: 1,
      }}
    >
      {initialsOf(label)}
    </span>
  );
}
