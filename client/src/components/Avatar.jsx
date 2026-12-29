import { playerIcon } from './PlayerIcon.jsx';

// אייקון שחקן משותף לכל המסכים.
// avatar = { url, text, color } כפי שמגיע מהשרת. אם אין תמונה – מוצגים ראשי תיבות של המילה/השם על רקע צבעוני.
// BRAND – הצבע של מי שלא בחרו לו צבע (גם ב-services/players.js וב-shared/icons.json): עיגול עדין מקרח לאש עם טבעת דקה, כמו האייקונים, וכיתוב כהה
const BRAND = '#22365A';
const BRAND_LOOK = 'linear-gradient(135deg, #A9D6F5, #F6EFE2 50%, #FFC58A) padding-box, linear-gradient(135deg, #7FD4FF, #3E8FE0 45%, #FFB03A 60%, #F0520C) border-box';
const BRAND_INK = '#14233F';

// הטקסט שבאייקון: מה שמזהה את השחקן הכי ברור – טקסט קצר במלואו (שם, כינוי, מספר או אימוג'י),
// אחרת המילה הראשונה (השם הפרטי), ורק כשגם היא ארוכה מאוד – ראשי תיבות
const ICON_MAX = 6;
export function initialsOf(text = '') {
  const s = String(text).trim().replace(/\s+/g, ' ');
  const words = s.split(' ').filter(Boolean);
  if (!words.length) return '?';
  if ([...s].length <= ICON_MAX) return s;
  if ([...words[0]].length <= ICON_MAX) return words[0];
  if (words.length === 1) return [...words[0]].slice(0, 2).join('');
  return [...words[0]][0] + [...words[1]][0];
}

// גודל הגופן לפי אורך הטקסט, כדי שגם שם של 5–6 אותיות ייכנס בעיגול
// יחס גודל הגופן לקוטר העיגול לפי אורך הכיתוב – כדי שגם שם של 6 אותיות ייכנס במלואו
// (אימוג'י – גדול יותר, ממלא את העיגול)
const isEmoji = (label) => /^\p{Extended_Pictographic}/u.test(label) && [...label].length <= 3;
function scaleFor(label) {
  if (isEmoji(label)) return 0.58;
  const n = [...label].length;
  return n <= 2 ? 0.38 : n === 3 ? 0.35 : n === 4 ? 0.315 : n === 5 ? 0.285 : 0.255;
}
function fontFor(label, size) {
  return Math.max(9, size * scaleFor(label));
}

// שחקן שבחר אייקון: רקע בהיר בגוון של הצבע שלו (הצבע המלא נשאר כמסגרת דקה), וצל שמפריד גם אייקון לבן מהרקע.
// המסגרת מצוירת ברקע ולא ב-border / box-shadow – אלה שמורים לעיצוב של כל מסך (screen.css, draw-show.css)
const iconLook = (color) => ({
  background: `radial-gradient(closest-side, color-mix(in srgb, ${color} 26%, #fff) calc(100% - max(2.5px, 8%)), ${color} calc(100% - max(1.5px, 7%)))`,
  textShadow: '0 0 .04em rgba(0,0,0,.55), 0 .04em .1em rgba(0,0,0,.35)',
});

export default function Avatar({ avatar = {}, name = '', size = 48, className = '', style, title }) {
  const label = avatar.text || name;
  const bg = avatar.color || BRAND;
  const own = bg.toUpperCase() !== BRAND;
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
  // אייקון מהרשימה – הציור שלנו, בעיגול הצבעוני שלו
  const icon = avatar.text && playerIcon(avatar.text);
  if (icon) {
    return (
      <span className={`avatar avatar-icon avatar-brand ${className}`} style={base} title={title ?? name}>
        <img src={icon} alt="" style={{ width: '100%', height: '100%' }} draggable={false} />
      </span>
    );
  }
  const shown = initialsOf(label);
  return (
    <span
      className={`avatar ${own ? '' : 'avatar-brand'} ${className}`} title={title ?? name}
      style={{
        ...base, background: own ? bg : BRAND_LOOK, color: own ? '#fff' : BRAND_INK, ...(!own && { border: 'max(1px, .035em) solid transparent' }), fontWeight: 700,
        fontFamily: "'7boom Icons', 'Assistant', sans-serif", fontSize: fontFor(shown, size), lineHeight: 1, '--avk': scaleFor(shown),
        whiteSpace: 'nowrap', letterSpacing: [...shown].length > 3 ? '-0.02em' : undefined,
        ...(avatar.text && isEmoji(shown) && iconLook(bg)),
      }}
    >
      {shown}
    </span>
  );
}
