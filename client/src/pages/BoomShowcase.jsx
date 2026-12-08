import { useEffect, useRef, useState } from 'react';
import { bandOfAcc } from '../admin/heat.js';

// הדגמה מונפשת של שאלת בום בדף הנחיתה: שני שחקני גמר מחפשים מספר סודי בן 4 ספרות.
// אחרי כל ניחוש – מדחום (באותה נוסחה ובאותם צבעים של המשחק) ו"התחממת / התקררת"; מי שפוגע ראשון – בום עדין.
// רצה רק כשהיא על המסך. עם prefers-reduced-motion – מוצג המצב הסופי, בלי תנועה

const TARGET = 6417;
// [שחקן, ניחוש] – רצף שמראה התקרבות הדרגתית משני הצדדים
const SCRIPT = [[0, 2500], [1, 8100], [0, 7000], [1, 6200], [0, 6450], [1, 6420], [0, 6430], [1, 6418], [0, 6416], [1, 6417]];
const STEP_MS = 1700;
const HOLD_MS = 4200;      // כמה זמן נשאר הבום על המסך לפני שמתחילים מחדש

// חום לפי מרחק לוגריתמי (docs/SPEC-v3.md סעיף 6)
const heatOf = (g) => 1 - Math.log(1 + Math.abs(g - TARGET)) / Math.log(9000);

// מצב השחקנים אחרי n ניחושים
function stateAt(n) {
  const players = [{ guess: null, heat: 0, prev: null }, { guess: null, heat: 0, prev: null }];
  SCRIPT.slice(0, n).forEach(([p, g]) => {
    players[p] = { guess: g, heat: heatOf(g), prev: players[p].guess == null ? null : players[p].heat };
  });
  const last = n > 0 ? SCRIPT[n - 1] : null;
  const winner = last && last[1] === TARGET ? last[0] : null;
  return { players, active: last ? last[0] : null, winner };
}

const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export default function BoomShowcase({ names = ['משה', 'נועה'], caption = '' }) {
  const ref = useRef(null);
  const [n, setN] = useState(() => (reducedMotion() ? SCRIPT.length : 0));
  const [visible, setVisible] = useState(false);

  // רק כשההדגמה נראית במסך
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') { setVisible(true); return undefined; }
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { threshold: 0.35 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!visible || reducedMotion()) return undefined;
    const done = n >= SCRIPT.length;
    const t = setTimeout(() => setN(done ? 0 : n + 1), done ? HOLD_MS : n === 0 ? 900 : STEP_MS);
    return () => clearTimeout(t);
  }, [n, visible]);

  const { players, active, winner } = stateAt(n);
  const boom = winner != null;

  return (
    <figure className={`ln-boom-demo ${boom ? 'is-boom' : ''}`} ref={ref}>
      <div className="ln-boom-stage" aria-hidden="true">
        <div className="ln-boom-secret">
          <span className="ln-boom-secret-label">המספר הסודי</span>
          <span className="ln-boom-secret-num" key={boom ? 'open' : 'closed'}>{boom ? TARGET : '? ? ? ?'}</span>
        </div>

        <div className="ln-boom-lanes">
          {players.map((p, i) => {
            const band = p.guess == null ? null : bandOfAcc(p.guess === TARGET ? 1 : Math.min(p.heat, 0.99));
            const trend = p.prev == null || p.guess === TARGET ? '' : p.heat > p.prev + 0.005 ? 'התחממת' : p.heat < p.prev - 0.005 ? 'התקררת' : 'אותו דבר';
            const cls = [
              'ln-boom-lane',
              active === i && !boom ? 'is-active' : '',
              boom && winner === i ? 'is-winner' : '',
              boom && winner !== i ? 'is-out' : '',
            ].join(' ');
            return (
              <div key={i} className={cls} style={band ? { '--heat-color': band.color } : undefined}>
                <div className="ln-boom-who">
                  <span className="ln-boom-avatar">{names[i]?.[0] || '?'}</span>
                  <b>{names[i]}</b>
                  {active === i && !boom && <span className="ln-boom-clock" key={n} />}
                </div>
                <div className="ln-boom-guess" key={p.guess ?? 'none'}>{p.guess ?? '– – – –'}</div>
                <div className="ln-boom-meter"><span style={{ width: `${Math.round((p.guess == null ? 0 : Math.max(p.heat, 0.04)) * 100)}%` }} /></div>
                <div className="ln-boom-feedback">
                  {band ? <><b>{p.guess === TARGET ? 'פגיעה!' : band.name}</b>{trend && <span> · {trend}</span>}</> : <span>ממתין לניחוש…</span>}
                </div>
              </div>
            );
          })}
        </div>

        {boom && (
          <div className="ln-boom-burst">
            <span className="ln-boom-ring" />
            <span className="ln-boom-ring ln-boom-ring-2" />
            {Array.from({ length: 10 }, (_, k) => <i key={k} style={{ '--a': `${k * 36}deg` }} />)}
            <span className="ln-boom-word">בום!</span>
          </div>
        )}
      </div>
      {caption && <figcaption>{caption}</figcaption>}
      <p className="ln-sr">
        הדגמה: {names[0]} ו{names[1]} מנחשים מספר סודי בן ארבע ספרות. אחרי כל ניחוש מופיע מדחום – קפוא, קר, פושר, חם או רותח.
        הניחוש {TARGET} של {names[1]} פוגע ראשון במספר – והפרק מוכרע.
      </p>
    </figure>
  );
}
