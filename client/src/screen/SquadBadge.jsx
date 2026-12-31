import Avatar from '../components/Avatar.jsx';
import { playerIcon } from '../components/PlayerIcon.jsx';
import { bandOf, heatColor } from './heat.js';
import '../styles/squads.css';

// ===== סימן הקבוצה (משחק קבוצות) על אייקון של שחקן: טבעת בצבע הקבוצה + הלוגו בפינה =====
// squad = { key, name, logo, color } (players[i].squad). מוצג רק כשיש. mini – לאייקונים קטנים
// קבוצה של מוסד: התמונה שהעלו, ובלי תמונה – המספר שלה
const Mark = ({ squad }) => (squad.file ? <img className="sq-img" src={`/brand-assets/${encodeURIComponent(squad.file)}`} alt="" /> : squad.own ? <b className="sq-num">{squad.logo}</b> : squad.logo);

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
  if (!inside) return <span className="sx-av avatar sq-face is-mark" style={{ '--sq': p.squad.color }} title={p.name}><Mark squad={p.squad} /></span>;
  return (
    <>
      <span className="sx-av avatar avatar-brand sq-face" title={p.name}>
        {nameLines(p.name).map((t, i) => <i key={i} style={{ fontSize: `calc(var(--av) * ${lineSize(t).toFixed(3)})` }}>{t}</i>)}
      </span>
      <SquadBadge squad={p.squad} mini={mini} />
    </>
  );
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
              {r.players?.length === 1 ? <span className={`sq-bb-name ${r.out?.has(r.players[0].id) ? 'is-out' : ''}`}>{r.players[0].name}</span> : (
                <span className="sq-bb-avs">
                  {(r.players || []).slice(0, 4).map((p) => (
                    <span key={p.id} className={r.out?.has(p.id) ? 'is-out' : ''}>
                      <Avatar avatar={p.avatar || {}} name={p.name} className="sx-av" size={30} />
                    </span>
                  ))}
                </span>
              )}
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
