import { markOf, nameSizes } from './Race.jsx';

// ===== הטורים של משחק מוסד: טור לכל קבוצה, לאורך המסך, ותמיד באותו מקום =====
// הסדר הוא סדר הקבוצות (ולא הדירוג), ולכן כל אחד יודע לאן להסתכל מתחילת הערב ועד סופו.
// יותר מ-16 קבוצות: שתי שורות של טורים, כדי ששם הקבוצה יישאר קריא
export const PER_ROW = 16;
// side – רוחב הלוח שמימין לטורים (הבום), ב-rem
export function colsOf(n, vp, side = 0) {
  const rows = n > PER_ROW ? 2 : 1;
  const per = Math.ceil(n / rows);
  const area = Math.max(80, vp.w / vp.rem - 3.2) - side;
  const gap = per <= 8 ? 0.8 : 0.4;
  return { n, side, rows, per, area, gap, w: (area - gap * (per - 1)) / per };
}

// קוטר העיגול של נציג: נציג אחד ממלא את הטור, ומשניים ומעלה – זה לצד זה
export const faceSize = (w, m, max) => Math.min(max, (w * (w < 12 ? 0.76 : 0.8)) / Math.min(m, 2));

// fill – 0 עד 1, כמה הטור מלא · body – מה שבתוך הטור · foot – השורה שמתחת לשם · cls – מחלקה לטור
export function Columns({ list, g, className = '', fill, tone, body, foot, cls }) {
  const names = nameSizes(list, g.w);
  return (
    <div className={`ev-cols ${g.w >= 12 ? 'is-wide' : 'is-mid'} ${g.rows > 1 ? 'is-two' : ''} ${names.stack ? 'is-stack' : ''} ${className}`} style={{ '--per': g.per, '--gap': `${g.gap}rem`, '--side': `${g.side || 0}rem`, '--cw': `${g.w.toFixed(2)}rem` }}>
      {list.map((s, i) => (
        <section key={s.key} className={`ev-col ${cls?.(s, i) || ''}`} style={{ '--sq': s.color, '--i': i, '--name': names.of(s), '--fill': fill?.(s, i) ?? 0, '--tone': tone?.(s, i) || s.color }}>
          <div className="ev-body">
            <i className="ev-fill" aria-hidden />
            {body?.(s, i)}
          </div>
          <footer className={`ev-foot ${markOf(s) ? '' : 'is-nameonly'}`}>
            {markOf(s)}
            <span className="ev-foot-t"><b>{s.name}</b><small>{foot?.(s, i)}</small></span>
          </footer>
        </section>
      ))}
    </div>
  );
}
