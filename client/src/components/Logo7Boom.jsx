import { useId } from 'react';

// לוגו "7-בום": מימין 7 עגול וזורם – משיכת מכחול אחת עבה שמתחממת למעלה (להבות בסגנון המשחק)
// ומתקררת למטה עד טיפת קרח; משמאל, צמוד, "בום" בגופן עגול ושמנמן עם הילה חמה.
// SVG עצמאי. animated – להבות מרצדות, "בום" פועם וניצוצות מנצנצים (מכבד prefers-reduced-motion).

const VB_X = 14, VB_Y = -8, VB_W = 280, VB_H = 158;

// אותה צורת להבה כמו בחשיפה במשחק (parts.jsx) – תיבה 100×160, בסיס למטה
const FLAME_PATH = 'M50 160 C22 160 6 140 8 112 C10 84 30 70 34 44 C36 30 32 18 28 8 C46 18 58 34 60 52 C64 40 70 32 78 26 C78 44 92 64 92 100 C92 136 76 160 50 160 Z';
// להבות על הפס העליון של ה-7: [מרכז x, בסיס y, רוחב, גובה, השהיה]
const FLAMES = [[214, 30, 20, 30, 0], [237, 27, 26, 44, -0.25], [261, 27, 21, 34, -0.12]];

// ניצוצות עגולים: [x, y, r, השהיה]
const SPARKS = [[48, 22, 3.2, 0], [36, 100, 2.4, -0.6], [190, 4, 2.8, -1.1], [286, 8, 2.4, -0.3], [160, 130, 2.2, -0.9]];

export default function Logo7Boom({ height = 64, animated = false, className = '', title = '7-בום' }) {
  const uid = useId().replace(/:/g, '');
  const g = (n) => `l7b${uid}${n}`;
  const url = (n) => `url(#${g(n)})`;
  return (
    <svg
      className={`l7b ${animated ? 'l7b-anim' : ''} ${className}`}
      viewBox={`${VB_X} ${VB_Y} ${VB_W} ${VB_H}`} height={height} width={Math.round((height * VB_W) / VB_H)}
      role="img" aria-label={title} style={{ display: 'inline-block', verticalAlign: 'middle', overflow: 'visible' }}
    >
      <defs>
        {/* ה-7: חם למעלה, קר למטה */}
        <linearGradient id={g('seven')} x1="0" y1="14" x2="0" y2="136" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#FFE680" />
          <stop offset=".22" stopColor="#FF9A00" />
          <stop offset=".42" stopColor="#FF5A0A" />
          <stop offset=".6" stopColor="#FFC93C" />
          <stop offset=".78" stopColor="#5CCBFF" />
          <stop offset="1" stopColor="#1A6BFF" />
        </linearGradient>
        <linearGradient id={g('boom')} x1="0" y1="34" x2="0" y2="118" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#FFF3A6" />
          <stop offset=".38" stopColor="#FFC21A" />
          <stop offset=".7" stopColor="#FF6A00" />
          <stop offset="1" stopColor="#FF1F4B" />
        </linearGradient>
        <linearGradient id={g('fo')} x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#FF4A00" /><stop offset=".55" stopColor="#FF6A00" /><stop offset="1" stopColor="#FF9A1F" stopOpacity=".25" />
        </linearGradient>
        <linearGradient id={g('fm')} x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#FF9A00" /><stop offset=".6" stopColor="#FFC21A" /><stop offset="1" stopColor="#FFE066" stopOpacity=".35" />
        </linearGradient>
        <linearGradient id={g('fc')} x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#FFFFFF" /><stop offset=".5" stopColor="#FFF3B0" /><stop offset="1" stopColor="#FFE066" stopOpacity="0" />
        </linearGradient>
        <radialGradient id={g('halo')} cx=".5" cy=".5" r=".5">
          <stop offset="0" stopColor="#FFB800" stopOpacity=".5" />
          <stop offset=".55" stopColor="#FF5A0A" stopOpacity=".18" />
          <stop offset="1" stopColor="#FF0044" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={g('drop')} cx=".36" cy=".32" r=".75">
          <stop offset="0" stopColor="#FFFFFF" />
          <stop offset=".4" stopColor="#B8F1FF" />
          <stop offset="1" stopColor="#1A6BFF" />
        </radialGradient>
        <filter id={g('soft')} x="-20%" y="-20%" width="140%" height="150%">
          <feDropShadow dx="0" dy="3" stdDeviation="2.4" floodColor="#1A0610" floodOpacity=".55" />
        </filter>
      </defs>
      <style>{`
        .l7b-anim .l7b-fl { transform-box: fill-box; transform-origin: 50% 100%; animation: l7b-flick .32s ease-in-out infinite alternate; }
        .l7b-anim .l7b-fl-m { animation-duration: .26s; animation-direction: alternate-reverse; }
        .l7b-anim .l7b-word { animation: l7b-pump 2.2s ease-in-out infinite; }
        .l7b-anim .l7b-halo { transform-box: fill-box; transform-origin: center; animation: l7b-glow 2.2s ease-in-out infinite; }
        .l7b-anim .l7b-sp { transform-box: fill-box; transform-origin: center; animation: l7b-tw 1.6s ease-in-out infinite; }
        .l7b-anim .l7b-drop { transform-box: fill-box; transform-origin: 50% 0; animation: l7b-drip 2.8s ease-in-out infinite; }
        .l7b-word { transform-box: fill-box; transform-origin: 50% 65%; transform: rotate(-4deg); }
        @keyframes l7b-flick { from { transform: scale(.9, .84) skewX(-4deg); } to { transform: scale(1.05, 1.1) skewX(4deg); } }
        @keyframes l7b-pump { 0%,100% { transform: rotate(-4deg) scale(1); } 50% { transform: rotate(-4deg) scale(1.04); } }
        @keyframes l7b-glow { 0%,100% { opacity: .75; transform: scale(.96); } 50% { opacity: 1; transform: scale(1.06); } }
        @keyframes l7b-tw { 0%,100% { opacity: .3; transform: scale(.6); } 50% { opacity: 1; transform: scale(1.15); } }
        @keyframes l7b-drip { 0%,100% { transform: scale(1); } 50% { transform: scale(1.06, 1.1); } }
        @media (prefers-reduced-motion: reduce) { .l7b-anim * { animation: none !important; } }
      `}</style>

      {/* הילה חמה מאחורי "בום" */}
      <ellipse className="l7b-halo" cx="122" cy="74" rx="96" ry="60" fill={url('halo')} />

      {/* ===== "בום" ===== */}
      <g className="l7b-word">
        <text
          x="122" y="108" textAnchor="middle"
          fontFamily="Fredoka, 'Varela Round', Heebo, Arial, sans-serif" fontWeight="700" fontSize="96"
          fill={url('boom')} stroke="#1A0610" strokeWidth="8" strokeLinejoin="round"
          paintOrder="stroke" filter={url('soft')}
        >בום</text>
      </g>

      {/* ===== ה-7: משיכה אחת עגולה ===== */}
      {/* להבות בסגנון המשחק – מאחורי הפס */}
      {FLAMES.map(([x, b, w, h, d], i) => (
        <g key={i} transform={`translate(${x - w / 2} ${b - h}) scale(${w / 100} ${h / 160})`}>
          <path className="l7b-fl" d={FLAME_PATH} fill={url('fo')} style={{ animationDelay: `${d}s` }} />
          <path className="l7b-fl l7b-fl-m" d={FLAME_PATH} fill={url('fm')} transform="translate(14 44) scale(.72)" style={{ animationDelay: `${d - 0.1}s` }} />
          <path className="l7b-fl" d={FLAME_PATH} fill={url('fc')} transform="translate(29 86) scale(.42 .46)" style={{ animationDelay: `${d - 0.05}s` }} />
        </g>
      ))}
      <path
        d="M198 38 C220 28 248 26 274 32 C252 56 232 82 225 108"
        fill="none" stroke="#1A0610" strokeWidth="32" strokeLinecap="round" strokeLinejoin="round"
      />
      <path
        d="M198 38 C220 28 248 26 274 32 C252 56 232 82 225 108"
        fill="none" stroke={url('seven')} strokeWidth="22" strokeLinecap="round" strokeLinejoin="round"
      />
      {/* ברק אור עדין על הפס */}
      <path d="M206 34 C224 28 244 27 260 29" fill="none" stroke="#FFFFFF" strokeOpacity=".6" strokeWidth="4" strokeLinecap="round" />
      {/* טיפת קרח בקצה */}
      <g className="l7b-drop">
        <path d="M225 122 C215 135 214 143 225 147 C236 143 235 135 225 122 Z" fill={url('drop')} stroke="#1A0610" strokeWidth="3.5" strokeLinejoin="round" />
        <circle cx="221.5" cy="138.5" r="2.2" fill="#FFFFFF" opacity=".9" />
      </g>

      {/* ניצוצות */}
      {SPARKS.map(([x, y, r, d], i) => (
        <circle key={i} className="l7b-sp" cx={x} cy={y} r={r} fill={i % 2 ? '#B8F1FF' : '#FFE680'} style={{ animationDelay: `${d}s` }} />
      ))}
    </svg>
  );
}
