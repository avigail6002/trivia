import Avatar from '../components/Avatar.jsx';
import { bandOf, heatColor } from './heat.js';
import { squadImg } from './squads.js';
import '../styles/squads.css';

// ===== סימן הקבוצה (משחק קבוצות) על אייקון של שחקן: טבעת בצבע הקבוצה + הלוגו בפינה =====
// squad = { key, name, logo, color } (players[i].squad). מוצג רק כשיש. mini – לאייקונים קטנים
// קבוצה של מוסד: התמונה שהעלו, ובלי תמונה – המספר שלה
const Mark = ({ squad }) => (squad.file ? <img className="sq-img" src={squadImg(squad)} alt="" /> : squad.own ? <b className="sq-num">{squad.logo}</b> : squad.logo);

export function SquadBadge({ squad, mini = false }) {
  if (!squad) return null;
  return (
    <>
      <span className="sq-ring" style={{ '--sq': squad.color }} aria-hidden />
      <span className={`sq-badge${mini ? ' is-mini' : ''}`} style={{ '--sq': squad.color }} aria-hidden><Mark squad={squad} /></span>
    </>
  );
}

// הלוגו של קבוצה בעיגול בצבע שלה (כרטיסים, טבלאות, מסלולים)
export function SquadLogo({ squad, className = '', style }) {
  if (!squad) return null;
  return <span className={`sq-logo ${className}`} style={{ '--sq': squad.color, ...style }} aria-hidden><Mark squad={squad} /></span>;
}

const ARROW = { warmer: '▲', colder: '▼', same: '●' };

// לוח "הקבוצות בגמר" (בצד מסך הבום): שורה לכל קבוצה, ממוינת כל הזמן – כך רואים מי מתחממת ומי מתקררת.
// rows: [{ squad, value: 0–1, label, trend, players: [p], out: Set(ids), win }] · kind: heat (חום) | alive (שורדים במוקשים)
export function SquadBoomBoard({ rows, title = 'הקבוצות בגמר', kind = 'heat' }) {
  if (!rows?.length) return null;
  const order = [...rows].sort((a, b) => (b.win ? 1 : 0) - (a.win ? 1 : 0) || (b.value ?? -1) - (a.value ?? -1) || a.i - b.i);
  const pos = new Map(order.map((r, i) => [r.squad.key, i]));
  const n = rows.length;
  // השורות ממלאות את המקום שנשאר בלוח (container query) – עד גובה מרבי לשורה
  const rh = n <= 3 ? 5.6 : n <= 5 ? 4.8 : 4.2;
  return (
    <div className={`sq-bb ${n > 6 ? 'is-dense' : ''}`} style={{ '--n': n }}>
      <div className="sq-bb-h">{title}</div>
      <div className="sq-bb-list" style={{ maxHeight: `${n * rh}rem` }}>
        {rows.map((r) => {
          const i = pos.get(r.squad.key);
          const v = Math.max(0, Math.min(1, r.value ?? 0));
          const c = kind === 'heat' ? heatColor(v * 100) : r.squad.color;
          return (
            <div
              key={r.squad.key}
              className={`sq-bb-row ${r.win ? 'is-win' : ''} ${r.value == null ? 'is-wait' : ''} ${r.dead ? 'is-dead' : ''}`}
              style={{ '--i': i, '--sq': r.squad.color, '--c': c }}
            >
              <span className="sq-bb-rank">{i + 1}</span>
              <SquadLogo squad={r.squad} />
              <span className="sq-bb-avs">
                {(r.players || []).slice(0, 4).map((p) => (
                  <span key={p.id} className={r.out?.has(p.id) ? 'is-out' : ''}>
                    <Avatar avatar={p.avatar || {}} name={p.name} className="sx-av" size={30} />
                  </span>
                ))}
              </span>
              <span className="sq-bb-bar"><i style={{ width: `${v * 100}%` }} /></span>
              <b className="sq-bb-val">{r.label}</b>
              {r.trend && <span className={`sq-bb-tr is-${r.trend}`}>{ARROW[r.trend]}</span>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// שורות הלוח מתוך ניחושי הבום (מספר / מילה): החום של כל קבוצה = הניחוש האחרון הכי חם מבין שחקני הגמר שלה
export function boomBoardRows(state, guesses, finalists, winnerId) {
  const list = state.squads?.list || [];
  const pmap = new Map(state.players.map((p) => [p.id, p]));
  const last = new Map();
  [...guesses].sort((a, b) => (a.at ?? 0) - (b.at ?? 0)).forEach((g) => { last.set(g.player_id, g); });
  const rows = [];
  list.forEach((s, i) => {
    const players = finalists.map((id) => pmap.get(id)).filter((p) => p && p.squad?.key === s.key);
    if (!players.length) return;
    const lasts = players.map((p) => last.get(p.id)).filter(Boolean);
    const top = lasts.reduce((b, g) => (!b || g.heat > b.heat ? g : b), null);
    const newest = lasts.reduce((b, g) => (!b || (g.at ?? 0) > (b.at ?? 0) ? g : b), null);
    const win = winnerId != null && players.some((p) => p.id === winnerId);
    rows.push({
      squad: s, i, players, win,
      value: win ? 1 : top ? top.heat : null,
      label: win ? 'פגיעה!' : top ? bandOf(top.heat * 100)?.name || '' : 'ממתינים',
      trend: win ? null : newest?.trend || null,
      out: new Set(),
    });
  });
  return rows;
}
