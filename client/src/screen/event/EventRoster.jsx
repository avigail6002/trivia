import { useEffect, useMemo, useRef } from 'react';
import { sound } from '../sound.js';
import { SquadLogo } from '../SquadBadge.jsx';

// ---------- לובי / הצגת הקבוצות ----------
// כל השמות של כל הקבוצות יחד: כמה כרטיסים בשורה וכמה טורי שמות בכרטיס, כך שהאותיות הכי גדולות שאפשר
const LINE = 1.3;        // גובה שורה, ביחס לגודל האות
const NAME_W = 6.3;      // רוחב של שם ביחס לגודל האות. שם ארוך מוקטן קצת, ומעבר לזה נחתך
const NAME_LEN = 12;
function rosterLayout(n, per, vp) {
  const AREA = { w: Math.max(80, vp.w / vp.rem - 2), h: Math.max(36, vp.h / vp.rem - 15.4) };   // בין הרצועה העליונה לכפתורים שלמטה
  let best = null;
  const most = n <= 8 && per <= 60 ? 2 : 8;   // עד 60 בקבוצה: תמיד שני טורי שמות, גם במסך נמוך
  // עד 8 קבוצות: טור לכל קבוצה, באותו מקום כמו בכל שאר המסכים
  for (let cols = n <= 8 ? n : 1; cols <= Math.min(n, 10); cols++) {
    const cw = AREA.w / cols;
    const ch = AREA.h / Math.ceil(n / cols);
    const head = Math.min(4.6, Math.max(2.4, ch * 0.2));
    for (let k = 1; k <= most; k++) {
      const rows = Math.ceil(per / k);
      const size = Math.min(2.8, (ch - head - 1.5) / rows / LINE, (cw - 1.4) / k / NAME_W);
      if (!best || size > best.size) best = { size, cols, cw, ch, head, k, rows, line: Math.min(size * 1.7, (ch - head - 1.5) / rows) };
    }
  }
  return best;
}
const byName = (a, b) => a.name.localeCompare(b.name, 'he', { numeric: true });

// כניסת השחקנים: מי שמחובר – השם שלו מואר בצבע הקבוצה, ומי שעוד לא התקשר (או התנתק) – עמום
export default function EventRoster({ state, sq, list, members, vp }) {
  const people = useMemo(() => {
    const m = new Map(list.map((s) => [s.key, (members.get(s.key) || []).map((p) => ({ id: p.id, name: p.name, on: !sq.joining || p.online !== false }))]));
    (sq.waiting || []).forEach((p) => m.get(p.squad)?.push({ ...p, on: false }));
    m.forEach((l) => l.sort(byName));   // לפי א״ב: כל אחד מוצא את עצמו, והשם לא זז כשאחרים נכנסים
    return m;
  }, [list, members, sq.waiting, sq.joining]);
  const g = rosterLayout(list.length, Math.max(1, ...[...people.values()].map((l) => l.length)), vp);
  const joined = state.players.length;
  const last = useRef(joined);
  useEffect(() => {
    if (joined > last.current) sound.play('bubble');
    last.current = joined;
  }, [joined]);
  return (
    <div className={`sq-roster ${sq.joining ? 'is-joining' : ''}`} style={{ '--cols': g.cols, '--cw': `${g.cw}rem`, '--ch': `${g.ch}rem`, '--head': `${g.head}rem`, '--fs': `${g.size}rem`, '--k': g.k, '--rows': g.rows, '--line': `${g.line}rem` }}>
      <div className="sq-roster-grid">
        {list.map((s, i) => {
          const all = people.get(s.key);
          const on = all.filter((p) => p.on).length;
          return (
            <section key={s.key} className="sq-card" style={{ '--sq': s.color, '--d': `${i * 70}ms` }}>
              <header>
                <SquadLogo squad={s} />
                <b className="sq-card-n">{s.name}</b>
                <span className="sq-card-c"><b key={on} className="sx-bump">{on}</b>{on < all.length && g.cw >= 26 && <small>/{all.length}</small>}</span>
              </header>
              <div className="sq-people">
                {all.map((p) => (
                  <span key={p.id} className={p.on ? 'is-on' : ''} title={p.name}>
                    <i style={{ fontSize: `${Math.max(0.8, Math.min(1, NAME_LEN / [...p.name].length))}em` }}>{p.name}</i>
                  </span>
                ))}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
