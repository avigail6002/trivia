import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { ICON, ICON_SMALL, LOGO, LOGO_SMALL } from './logoArt.js';

// לוגו "7-בום": ה-7 מקרח נסדק, הניצוץ מתפוצץ, ו"בום" באותיות אש מצוירות ביד (בלי גופן).
// SVG עצמאי. animated – קרן אור עוברת על הלוגו, הניצוץ מתלקח והרסיסים נהדפים (מכבד prefers-reduced-motion):
//   "once"  – מופע אחד כשהדף עולה, ושוב במעבר עכבר או בנגיעה (הלוגו הגדול בדפי הכניסה)
//   "hover" – עומד, ומופע אחד במעבר עכבר (התפריט העליון)
//   "loop"  – חוזר עם הפסקה: rest, ברירת המחדל 8 שניות (מסך המשחק כשמחכים, ודף הבית), ושוב במעבר עכבר
//
// ★ זה המקום היחיד שבו מוגדר הלוגו (Logo7Boom) והסמל הקטן (LogoIcon); הציור עצמו ב-logoArt.js. כל האתר משתמש
//   ברכיבים האלה, ו-npm run brand (רץ גם בכל npm run build) מייצר מהם את קבצי התמונה: אייקוני הלשונית (favicon),
//   סמל האפליקציה ותמונת השיתוף – scripts/brand.mjs. אחרי שינוי כאן מריצים npm run build וזהו.
//   (הלוגו שבראש המיילים נבחר בניהול – ניהול מערכת ← מיילים – בלי גרסה חדשה)

// מופע אחד של 4 שניות: קרן אור עוברת מימין לשמאל, וכשהיא מגיעה לניצוץ הוא מתלקח והרסיסים נהדפים וחוזרים
const CSS = `
  .l7b-play .l7b-burst, .l7b-play .l7b-glow, .l7b-play .l7b-bit { transform-box: fill-box; transform-origin: center; }
  .l7b-play .l7b-burst { animation: l7b-burst 4s ease-in-out; }
  .l7b-play .l7b-glow { animation: l7b-glow 4s ease-in-out; }
  .l7b-play .l7b-bit { animation: l7b-bit 4s ease-in-out; }
  .l7b-sheen { transform: translateX(980px) skewX(-18deg); }
  .l7b-play .l7b-sheen { animation: l7b-sheen 4s cubic-bezier(.45, .05, .4, 1); }
  @keyframes l7b-burst { 0%, 25%, 54%, 100% { transform: scale(1); } 12% { transform: scale(1.1) rotate(2deg); }
    33% { transform: scale(1.3) rotate(-6deg); } 44% { transform: scale(.97) rotate(1deg); } 66% { transform: scale(1.1) rotate(-2deg); } 78% { transform: scale(1); } 90% { transform: scale(1.09) rotate(1.5deg); } }
  @keyframes l7b-glow { 0%, 25%, 100% { opacity: 1; transform: scale(1); } 34% { opacity: 1; transform: scale(1.4); } 60% { opacity: .8; transform: scale(1); } 80% { opacity: 1; transform: scale(1.1); } }
  @keyframes l7b-bit { 0%, 27%, 100% { transform: none; } 40% { transform: translate(var(--x), var(--y)) rotate(var(--r)); }
    62% { transform: translate(calc(var(--x) * .7), calc(var(--y) * .7)) rotate(calc(var(--r) * .5)); } }
  @keyframes l7b-sheen { 0%, 18% { transform: translateX(980px) skewX(-18deg); } 58%, 100% { transform: translateX(-330px) skewX(-18deg); } }
  @media (prefers-reduced-motion: reduce) { .l7b-play * { animation: none !important; } }
`;
// קרן האור: פס בהיר שנראה רק על ה-7 ועל האותיות (מסכה מהציור עצמו), מתחת לרסיסים
const SHEEN = '<defs><linearGradient id="~g"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fffbe6" stop-opacity=".85"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>'
  + '<mask id="~m" maskUnits="userSpaceOnUse" x="-80" y="30" width="940" height="400" style="mask-type:alpha"><use href="#~s"/><use href="#~w"/></mask></defs>'
  + '<g mask="url(#~m)"><rect class="l7b-sheen" x="0" y="42" width="170" height="376" fill="url(#~g)"/></g>';

// מזהים ייחודיים לכל לוגו בדף, ובטוחים גם בקובץ SVG עצמאי
const useArt = (art) => {
  const uid = useId().replace(/[^\w-]/g, '');
  return useMemo(() => ({ __html: art.replaceAll('~', `l7b${uid}`) }), [art, uid]);
};

const REST_MS = 8000;

// מתי הלוגו זז: playing נדלק להתחלת מופע וכבה כשקרן האור סיימה
function usePlay(mode, rest) {
  const [playing, setPlaying] = useState(mode === 'once' || mode === 'loop');
  const timer = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);
  const play = useCallback(() => setPlaying(true), []);
  const ended = useCallback((e) => {
    if (e.animationName !== 'l7b-sheen') return;
    setPlaying(false);
    clearTimeout(timer.current);
    if (mode === 'loop') timer.current = setTimeout(play, rest);
  }, [mode, play, rest]);
  return [playing, mode ? { onAnimationEnd: ended, onPointerEnter: play } : {}];
}

// height – גובה בפיקסלים. עד 60 (כותרת האתר) – ציור פשוט יותר עם קו מתאר עבה, שנשאר קריא בקטן
export default function Logo7Boom({ height = 64, animated = '', rest = REST_MS, className = '', title = '7-בום' }) {
  const { box, art } = height < 60 ? LOGO_SMALL : LOGO;
  const inner = useArt(animated ? `<style>${CSS}</style>${art.replace('<g class="l7b-bits">', `${SHEEN}<g class="l7b-bits">`)}` : art);
  const [playing, events] = usePlay(animated, rest);
  return (
    <svg
      {...events}
      className={`l7b ${playing ? 'l7b-play' : ''} ${className}`}
      viewBox={box.join(' ')} height={height} width={Math.round((height * box[2]) / box[3])}
      role="img" aria-label={title} style={{ display: 'inline-block', verticalAlign: 'middle', overflow: 'visible', maxWidth: '100%' }}
      dangerouslySetInnerHTML={inner}
    />
  );
}

// הסמל הקטן: ה-7 והניצוץ על רקע אש וקרח (אייקון הלשונית בדפדפן, סמל האפליקציה בטלפון, תמונת השיתוף).
// size – גודל בפיקסלים (ריבוע). עד 64 – ציור פשוט יותר
export function LogoIcon({ size = 64, title = '7-בום' }) {
  const { box, art } = size <= 64 ? ICON_SMALL : ICON;
  return <svg viewBox={box.join(' ')} width={size} height={size} role="img" aria-label={title} dangerouslySetInnerHTML={useArt(art)} />;
}
