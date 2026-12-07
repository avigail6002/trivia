import { useId } from 'react';

// לוגו "7-בום": ה-7 הוא מדחום – קרח למעלה, אש למטה – ופתיל בוער בקצהו.
// לידו בועת פיצוץ עם המילה "בום". SVG עצמאי (בלי תלות ב-CSS חיצוני).
// animated – ניצוץ מהבהב ובועה פועמת (מכבד prefers-reduced-motion).

const BURST = (() => {
  const cx = 78, cy = 52, n = 14, pts = [];
  for (let i = 0; i < n * 2; i++) {
    const r = i % 2 ? 33 : 47 + ((i * 7) % 4) * 1.5;
    const a = (Math.PI * i) / n - Math.PI / 2;
    pts.push(`${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a) * 0.92).toFixed(1)}`);
  }
  return pts.join(' ');
})();

export default function Logo7Boom({ height = 64, animated = false, className = '', title = '7-בום' }) {
  const uid = useId().replace(/:/g, '');
  const g = (n) => `l7b${uid}${n}`;
  return (
    <svg
      className={`l7b ${animated ? 'l7b-anim' : ''} ${className}`}
      viewBox="0 -27 252 131" height={height} width={Math.round((height * 252) / 131)}
      role="img" aria-label={title} style={{ display: 'inline-block', verticalAlign: 'middle' }}
    >
      <defs>
        <linearGradient id={g('seven')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#E6FAFF" />
          <stop offset=".28" stopColor="#3EC5FF" />
          <stop offset=".5" stopColor="#FFD23F" />
          <stop offset=".78" stopColor="#FF7A00" />
          <stop offset="1" stopColor="#FF2E00" />
        </linearGradient>
        <radialGradient id={g('burst')} cx=".5" cy=".55" r=".6">
          <stop offset="0" stopColor="#FFF6C2" />
          <stop offset=".45" stopColor="#FFC21A" />
          <stop offset="1" stopColor="#FF4D00" />
        </radialGradient>
        <filter id={g('glow')} x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="3" result="b" />
          <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
        </filter>
      </defs>
      <style>{`
        .l7b-anim .l7b-burst { transform-box: fill-box; transform-origin: center; animation: l7b-pulse 1.6s ease-in-out infinite; }
        .l7b-anim .l7b-spark { transform-box: fill-box; transform-origin: center; animation: l7b-spark .35s steps(2) infinite alternate; }
        .l7b-anim .l7b-fuse { stroke-dasharray: 4 3; animation: l7b-fuse 1s linear infinite; }
        @keyframes l7b-pulse { 0%,100% { transform: scale(1) rotate(0deg); } 50% { transform: scale(1.06) rotate(4deg); } }
        @keyframes l7b-spark { from { transform: scale(.75) rotate(0deg); opacity: .8; } to { transform: scale(1.2) rotate(25deg); opacity: 1; } }
        @keyframes l7b-fuse { to { stroke-dashoffset: -14; } }
        @media (prefers-reduced-motion: reduce) { .l7b * { animation: none !important; } }
      `}</style>

      {/* בועת הפיצוץ + "בום" */}
      <g className="l7b-burst">
        <polygon points={BURST} fill={`url(#${g('burst')})`} stroke="#FFF3B0" strokeWidth="2" strokeLinejoin="round" filter={`url(#${g('glow')})`} />
        <text x="78" y="66" textAnchor="middle" fontFamily="Heebo, Assistant, Arial, sans-serif" fontWeight="900" fontSize="38" fill="#2A0E00" style={{ letterSpacing: '-1px' }}>בום</text>
      </g>

      {/* מקף */}
      <rect x="133" y="47" width="14" height="8" rx="4" fill="#FFD23F" />

      {/* ה-7 כמדחום */}
      <path
        d="M160 14 H234 Q240 14 237 20 L199 94 Q197 98 192 98 H180 Q175 98 177 93 L210 32 H160 Q154 32 154 26 V20 Q154 14 160 14 Z"
        fill={`url(#${g('seven')})`} stroke="#0E1120" strokeOpacity=".35" strokeWidth="1.5" filter={`url(#${g('glow')})`}
      />
      {/* קווי שנתות קטנים על ה-7 */}
      <g stroke="#0E1120" strokeOpacity=".35" strokeWidth="2" strokeLinecap="round">
        <path d="M172 20 V26 M184 20 V26 M196 20 V26 M208 20 V26" />
      </g>

      {/* פתיל וניצוץ */}
      <path className="l7b-fuse" d="M234 14 Q240 4 232 -2 Q226 -7 232 -12" fill="none" stroke="#D9C39A" strokeWidth="3" strokeLinecap="round" />
      <g className="l7b-spark">
        <path d="M232 -24 L235 -15 L244 -12 L235 -9 L232 0 L229 -9 L220 -12 L229 -15 Z" fill="#FFF3B0" />
        <circle cx="232" cy="-12" r="3.5" fill="#FF7A00" />
      </g>
    </svg>
  );
}
