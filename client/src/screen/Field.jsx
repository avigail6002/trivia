import Avatar from '../components/Avatar.jsx';
import FitText from '../components/FitText.jsx';
import { hash01, nameVariants } from './heat.js';
import { TeamBadge } from './teamBadge.jsx';
import { Face, FullName, nameInside } from './SquadBadge.jsx';

// שכבת השחקנים המרחפים. כל שחקן הוא אלמנט קבוע (לפי id) שמיקומו נקבע ב-transform,
// ולכן כל שינוי מיקום (מגש -> ניקוד בשאלה -> קו הקרח -> יציע) הוא מעבר CSS חלק על ה-GPU.
// items: [{ p, x, y (מרכז האווטאר בפיקסלים), av (rem), k (קנה מידה), cls, delay (ms), dur (ms), z,
//           badge, tag, extra, name, nw (רוחב התא ב-rem: השם לא עובר אותו) }]
export default function Field({ items, children, className = '' }) {
  return (
    <div className={`sx-field ${className}`} aria-hidden>
      {children}
      {/* סדר קבוע לפי id – כדי ש-React לא יזיז צמתים ב-DOM (הזזה מבטלת את מעברי ה-CSS) */}
      {[...items].sort((a, b) => String(a.p.id).localeCompare(String(b.p.id))).map((it) => <Floater key={it.p.id} {...it} />)}
    </div>
  );
}

function Floater({ p, x, y, av = 5, k = 1, cls = '', delay = 0, dur, z, badge, tag, extra, name = true, under, nw }) {
  const h = hash01(p.id);
  const style = {
    transform: `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`,
    transitionDelay: `${delay}ms`,
    zIndex: z,
    '--av': `${av}rem`,
    '--bd': `${(-h * 7).toFixed(2)}s`,
    '--bt': `${(4.6 + h * 2.4).toFixed(2)}s`,
    '--fx': `${((h - 0.5) * 16).toFixed(1)}rem`,
    '--fr': `${((h - 0.5) * 70).toFixed(0)}deg`,
  };
  const inside = av >= 7 && name;   // משחק קבוצות: השם בתוך העיגול (אלוף שמוצג בגדול – השם מתחתיו)
  if (dur) style.transitionDuration = `${dur}ms`;
  if (nw) style['--nw'] = `${nw.toFixed(2)}rem`;
  return (
    <div className={`sx-ft ${cls}`} style={style}>
      {under}
      <div className="sx-ft-act" style={{ scale: String(k), transitionDelay: `${delay}ms` }}>
        <div className="sx-ft-bob">
          <span className="sx-tok-av">
            {p.squad ? <Face p={p} inside={inside} mini /> : <Avatar avatar={p.avatar || {}} name={p.name} className="sx-av" size={48} />}
            {badge}
            <TeamBadge team={p.team} mini />
            {extra}
          </span>
          {name && p.squad ? !(inside && nameInside(p)) && <FullName className="sx-ft-name" name={p.name} /> : name && <FitText className="sx-ft-name" min={0.6} variants={nameVariants(p.name)} fitKey={nw} />}
          {tag}
        </div>
      </div>
    </div>
  );
}

// ✓ / ✗ לפי התשובה בשאלה הנוכחית
export function Mark({ ok, delay = 0 }) {
  return <span className={`sx-mark3 ${ok ? 'is-ok' : 'is-no'}`} style={{ '--d': `${delay}ms` }}>{ok ? '✓' : '✗'}</span>;
}
