import { useId } from 'react';

// הרקע המצויר של כרטיס פרסום, לפי העיצוב שנבחר בניהול (services/ideas.js – PROMO_THEMES). קישוט בלבד – aria-hidden
export const THEMES = [
  { id: 'spark', label: 'אש ובום' },
  { id: 'blossom', label: 'שקדייה פורחת' },
  { id: 'rings', label: 'אש וקרח לשניים' },
  { id: 'candles', label: 'נרות' },
];

export default function PromoArt({ theme }) {
  const Art = { blossom: Blossom, rings: Rings, candles: Candles }[theme] || Spark;
  return <div className={`pr-art pr-art-${theme}`} aria-hidden="true"><Art /></div>;
}

// ---------- שקדייה: ענפים, פרחים ועלי כותרת שנושרים לאט ----------
const TWIGS = [
  ['M-20 34 C70 40 120 76 196 88 S330 74 414 122', 9], ['M118 72 C150 44 176 34 214 14', 5], ['M196 88 C232 118 250 146 262 186', 4.5],
  ['M300 86 C330 60 352 52 392 44', 3.6], ['M60 48 C76 76 78 98 74 128', 3.6],
];
// [x, y, גודל, סיבוב]
const FLOWERS = [
  [28, 38, 1, 10], [74, 126, .74, 40], [96, 58, .9, 70], [122, 74, 1.16, 20], [160, 42, .82, 0], [214, 14, .96, 50], [190, 92, 1.3, 35],
  [226, 112, .84, 80], [262, 184, .9, 12], [248, 144, .66, 60], [292, 84, 1.06, 5], [344, 58, .8, 33], [392, 44, .96, 66], [366, 100, 1.04, 48], [414, 122, .76, 15],
];
const BUDS = [[52, 82], [142, 26], [180, 30], [240, 92], [322, 70], [336, 88], [258, 164], [404, 108]];

function Blossom() {
  const id = useId().replace(/[^a-z0-9]/gi, '');
  return (
    <>
      <svg viewBox="0 0 440 210" preserveAspectRatio="xMinYMin meet">
        <defs>
          <radialGradient id={`${id}p`} cx="50%" cy="100%" r="100%"><stop offset="0" stopColor="#CF4F82" /><stop offset=".24" stopColor="#F9CFDD" /><stop offset=".6" stopColor="#FFF7F9" /><stop offset="1" stopColor="#FFFFFF" /></radialGradient>
          <linearGradient id={`${id}b`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#8C6A56" /><stop offset="1" stopColor="#35231C" /></linearGradient>
          <g id={`${id}f`}>
            {[0, 72, 144, 216, 288].map((a) => (
              <path key={a} transform={`rotate(${a})`} d="M0 -1 C-10 -6 -12 -17 -4.5 -21 C-2.5 -22 -1 -20.5 0 -18.5 C1 -20.5 2.5 -22 4.5 -21 C12 -17 10 -6 0 -1Z" fill={`url(#${id}p)`} stroke="#E3B4C6" strokeWidth=".35" />
            ))}
            {[12, 50, 95, 130, 170, 215, 250, 290, 330].map((a) => (
              <g key={a} transform={`rotate(${a})`}><path d="M0 0V-8" stroke="#C2406F" strokeWidth=".5" /><circle cy="-8.5" r="1.05" fill="#FFC34D" /></g>
            ))}
            <circle r="2.2" fill="#B83262" />
          </g>
        </defs>
        <g fill="none" strokeLinecap="round" stroke={`url(#${id}b)`}>{TWIGS.map(([d, w]) => <path key={d} d={d} strokeWidth={w} />)}</g>
        {BUDS.map(([x, y]) => <ellipse key={x} cx={x} cy={y} rx="4" ry="5.5" fill="#F29BBB" stroke="#A63A64" strokeWidth=".6" transform={`rotate(${x % 60} ${x} ${y})`} />)}
        {FLOWERS.map(([x, y, s, r]) => <use key={x} href={`#${id}f`} transform={`translate(${x} ${y}) rotate(${r}) scale(${s})`} />)}
      </svg>
      {[0, 1, 2, 3, 4, 5].map((i) => <i key={i} className="pr-petal" style={{ '--i': i }} />)}
    </>
  );
}

// ---------- לשניים: טבעת אש וטבעת קרח שלובות ----------
const Rings = () => <><b className="pr-ring is-fire" /><b className="pr-ring is-ice" /><b className="pr-ring is-fire is-over" /></>;

// ---------- נרות ----------
const Candles = () => <>{[0, 1, 2, 3, 4].map((i) => <span key={i} className="pr-candle" style={{ '--i': i }}><i /></span>)}</>;

// ---------- אש ובום ----------
const Spark = () => <><b className="pr-burst" />{[0, 1, 2, 3, 4, 5, 6].map((i) => <i key={i} className="pr-ember" style={{ '--i': i }} />)}</>;
