import { useMemo } from 'react';

// סמן ההדחה במראה הערפילי: אשכול של פלטות זכוכית חלבית חתוכות באלכסון, בגבהים וברוחבים שונים ולא סימטרי, שעולות זו אחר זו.
// הגבוהות עוברות מאחורי השחקנים, והלוח הקדמי – שהקצה החתוך שלו על קו ההדחה – מכסה את המודחים ומטשטש אותם.
// [מרכז (0–1), חצי רוחב, גובה, כתף ימין, כתף שמאל (rem מעל הקו), מיקום הפסגה ‎-1..1, השהיה, עוצמה]
const SHARDS = [
  [0.900, 4.6, 5.6, 3.4, 1.2, 0.55, 0.30, 0.55], [0.645, 4.4, 7.4, 2.6, 5.4, -0.45, 0.22, 0.6], [0.105, 5.2, 6.6, 1.4, 4.8, -0.35, 0.36, 0.6],
  [0.770, 5.8, 13.0, 7.2, 9.6, -0.30, 0.10, 1], [0.250, 3.6, 3.6, 0.6, 2.6, -0.5, 0.44, 0.5], [0.030, 4.0, 3.8, 2.2, 3.2, -0.2, 0.50, 0.65],
  [0.838, 3.4, 9.0, 4.2, 7.4, -0.55, 0.0, 0.85], [0.705, 3.0, 9.8, 8.4, 5.0, 0.5, 0.16, 0.9], [0.565, 3.8, 4.2, 3.6, 1.0, 0.4, 0.34, 0.6],
  [0.175, 3.2, 8.2, 3.8, 6.4, -0.4, 0.28, 0.8], [0.440, 4.2, 2.2, 0.4, 1.6, -0.6, 0.5, 0.45], [0.955, 3.0, 3.0, 0.6, 2.0, -0.3, 0.4, 0.6],
];
// הקצה החתוך של הלוח הקדמי: [x, גובה ב-rem]. כל זוג שכן הוא פלטה, והקפיצות ביניהן הן החיתוך
const EDGE = [[0, -0.5], [0.085, 0.4], [0.087, -0.9], [0.205, -0.1], [0.33, -1.3], [0.332, 0.1], [0.47, -0.9], [0.56, -0.4], [0.562, 0.5], [0.69, -1.2], [0.692, 0.3], [0.735, 0.5], [0.86, -1.0], [0.862, -0.2], [0.955, 0.3], [0.985, -1.6]];
const HEAD = 15;   // rem מעל קו ההדחה שהציור תופס

const P = (list) => list.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join(' L');

function Shard({ s: [c, hw, top, r, l, tip, t, a], w, h, rem, up }) {
  const x = c * w, d = hw * rem, y = (v) => (HEAD - v) * rem;
  const apex = [x + tip * d, y(top)], R = [x + d * 0.94, y(r)], L = [x - d * 0.94, y(l)];
  const foot = [x + tip * d * 0.2, h];
  // האור מגיע מלמעלה מימין: הפאה הימנית בהירה והשמאלית בצל
  return (
    <g className={`ms-shard ${up ? 'is-up' : ''}`} style={{ '--t': `${t}s`, opacity: a }}>
      <path d={`M${P([apex, R, [x + d, h], foot])} Z`} fill="url(#ms-lit)" />
      <path d={`M${P([apex, L, [x - d, h], foot])} Z`} fill="url(#ms-shade)" />
      <path d={`M${P([apex, foot])}`} stroke="url(#ms-seam)" strokeWidth={rem * 0.09} />
      <path d={`M${P([L, apex, R])}`} stroke="url(#ms-rim)" strokeWidth={rem * 0.17} fill="none" strokeLinejoin="round" strokeLinecap="round" />
    </g>
  );
}

// part: 'back' – הפלטות שמאחורי השחקנים, 'front' – הלוח שמכסה את המודחים
export default function GlassBlades({ part, up, left, top, width: w, height, rem }) {
  const y0 = top - HEAD * rem, h = height - y0;
  const front = part === 'front';
  const e = useMemo(() => {
    if (!front) return null;
    const pts = EDGE.map(([x, v]) => [x * w, (HEAD - v) * rem]);
    return { clip: `path("M${P([[0, h], ...pts, [w, h]])} Z")`, rim: `M${P([...pts, [w, h]])}`, pts };
  }, [front, w, h, rem]);
  if (w < 50 || h < 50) return null;
  return (
    <div className={`ms-blades is-${part}`} style={{ left, top: y0, width: w, height: h }}>
      {front && (
        <div className={`ms-front ${up ? 'is-up' : ''}`}>
          <div className="ms-front-glass" style={{ clipPath: e.clip }} />
          <svg width={w} height={h} fill="none">
            <defs>
              <linearGradient id="ms-edge" x1="0" x2={w} y1="0" y2="0" gradientUnits="userSpaceOnUse">
                <stop offset="0" stopColor="#E4F2FF" stopOpacity=".55" /><stop offset=".3" stopColor="#fff" stopOpacity=".95" /><stop offset=".5" stopColor="#E4F2FF" stopOpacity=".6" /><stop offset=".78" stopColor="#fff" /><stop offset="1" stopColor="#E4F2FF" stopOpacity=".3" />
              </linearGradient>
              <linearGradient id="ms-facet" x1="0" x2="0" y1={HEAD * rem} y2={(HEAD + 15) * rem} gradientUnits="userSpaceOnUse"><stop offset="0" stopColor="#fff" stopOpacity=".17" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></linearGradient>
            </defs>
            {/* הפאות: משולשי אור עדינים שיורדים מכל חיתוך אל תוך הזכוכית */}
            {e.pts.slice(0, -1).map((p, i) => {
              const q = e.pts[i + 1];
              if (q[0] - p[0] < rem) return null;
              const lean = (i % 3 - 1) * 3.4 * rem;
              return <path key={i} d={`M${P([p, q, [p[0] + (q[0] - p[0]) * (i % 2 ? 0.28 : 0.72) + lean, (HEAD + 9 + (i * 5) % 7) * rem]])} Z`} fill="url(#ms-facet)" opacity={i % 2 ? 0.55 : 1} />;
            })}
            <path d={e.rim} stroke="url(#ms-edge)" strokeWidth={rem * 0.2} strokeLinejoin="round" />
          </svg>
        </div>
      )}
      {!front && (
        <svg width={w} height={h} fill="none">
          <defs>
            <linearGradient id="ms-lit" x1="0" x2="0" y1="0" y2={(HEAD + 6) * rem} gradientUnits="userSpaceOnUse"><stop offset="0" stopColor="#FFF1E2" stopOpacity=".52" /><stop offset=".5" stopColor="#E6F3FF" stopOpacity=".34" /><stop offset="1" stopColor="#BFE0FF" stopOpacity=".05" /></linearGradient>
            <linearGradient id="ms-shade" x1="0" x2="0" y1="0" y2={(HEAD + 6) * rem} gradientUnits="userSpaceOnUse"><stop offset="0" stopColor="#CFE4FA" stopOpacity=".30" /><stop offset=".55" stopColor="#8FBCEB" stopOpacity=".20" /><stop offset="1" stopColor="#6FA6E0" stopOpacity=".04" /></linearGradient>
            <linearGradient id="ms-rim" x1="0" x2="0" y1="0" y2={(HEAD + 1) * rem} gradientUnits="userSpaceOnUse"><stop offset="0" stopColor="#FFE9D2" /><stop offset=".6" stopColor="#fff" stopOpacity=".9" /><stop offset="1" stopColor="#DCEEFF" stopOpacity=".5" /></linearGradient>
            <linearGradient id="ms-seam" x1="0" x2="0" y1="0" y2={(HEAD + 4) * rem} gradientUnits="userSpaceOnUse"><stop offset="0" stopColor="#fff" stopOpacity=".7" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></linearGradient>
          </defs>
          {SHARDS.map((s) => <Shard key={s[0]} s={s} w={w} h={h} rem={rem} up={up} />)}
        </svg>
      )}
    </div>
  );
}
