import Avatar from '../../components/Avatar.jsx';
import { playerIcon } from '../../components/PlayerIcon.jsx';
import { SquadBadge } from '../SquadBadge.jsx';
import { squadImg } from '../squads.js';

// שם מלא בשתי שורות – השם הפרטי, ומתחתיו שם המשפחה – כדי שיהיה גדול וקריא מסוף האולם. שם ארוך מדי נחתך
export function FullName({ name = '', className = '' }) {
  const [first, ...rest] = String(name).trim().split(/\s+/);
  return <span className={`${className} sq-full`} title={name}><i>{first}</i>{rest.length > 0 && <i>{rest.join(' ')}</i>}</span>;
}

// ===== העיגול של שחקן במשחק קבוצות: השם המלא בתוכו, בשתי שורות – ולא שוב מתחתיו =====
// מי שבחר תמונה או אייקון – התמונה נשארת בעיגול, והשם מתחתיו
const PICTURE = /^\p{Extended_Pictographic}/u;
export const nameInside = (p) => !!p?.squad && !p.avatar?.url && !(p.avatar?.text && (playerIcon(p.avatar.text) || PICTURE.test(p.avatar.text)));

const LINE_MAX = 9;   // מעבר לזה השורה נחתכת – כדי שהאותיות יישארו גדולות
const cut = (t) => ([...t].length > LINE_MAX + 1 ? `${[...t].slice(0, LINE_MAX - 1).join('').trim()}…` : t);
// החלוקה לשתי שורות שבה השורה הארוכה הכי קצרה ("ישראל מאיר / שפירא", "נפתלי / בן שמעון")
export function nameLines(name = '') {
  const w = String(name).trim().split(/\s+/);
  if (w.length < 2) return [cut(w[0])];
  let best = null;
  for (let i = 1; i < w.length; i++) {
    const l = [w.slice(0, i).join(' '), w.slice(i).join(' ')];
    const max = Math.max(...l.map((t) => [...t].length));
    if (!best || max < best.max) best = { l, max };
  }
  return best.l.map(cut);
}
const lineSize = (t) => Math.min(0.27, 1.6 / Math.max(1, [...t].length));   // חלק מקוטר העיגול

// inside=false – עיגול קטן מדי לשם (או כשהשם כבר כתוב לידו): הסימן של הקבוצה במקום השם
export function Face({ p, inside = true, mini = false, size = 64 }) {
  if (!nameInside(p)) return <><Avatar avatar={p?.avatar || {}} name={p?.name || ''} className="sx-av" size={size} /><SquadBadge squad={p?.squad} mini={mini} /></>;
  if (!inside) return <span className="sx-av avatar sq-face is-mark" style={{ '--sq': p.squad.color }} title={p.name}>{p.squad.file ? <img className="sq-img" src={squadImg(p.squad)} alt="" /> : <b className="sq-num">{p.squad.logo}</b>}</span>;
  return (
    <>
      <span className="sx-av avatar avatar-brand sq-face" style={{ '--sq': p.squad.color }} title={p.name}>
        {nameLines(p.name).map((t, i) => <i key={i} style={{ fontSize: `calc(var(--av) * ${lineSize(t).toFixed(3)})` }}>{t}</i>)}
      </span>
      <SquadBadge squad={p.squad} mini={mini} />
    </>
  );
}
