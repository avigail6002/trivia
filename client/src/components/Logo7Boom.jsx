import { useId } from 'react';
import { ICON, ICON_SMALL, LOGO, LOGO_SMALL } from './logoArt.js';

// לוגו "7-בום": ה-7 מקרח נסדק, הניצוץ מתפוצץ, ו"בום" באותיות אש מצוירות ביד (בלי גופן).
// SVG עצמאי. animated – הניצוץ פועם, הזוהר נושם ורסיסי הקרח מנצנצים (מכבד prefers-reduced-motion).
//
// ★ זה המקום היחיד שבו מוגדר הלוגו (Logo7Boom) והסמל הקטן (LogoIcon); הציור עצמו ב-logoArt.js. כל האתר משתמש
//   ברכיבים האלה, ו-npm run brand (רץ גם בכל npm run build) מייצר מהם את קבצי התמונה: אייקוני הלשונית (favicon),
//   סמל האפליקציה ותמונת השיתוף – scripts/brand.mjs. אחרי שינוי כאן מריצים npm run build וזהו.
//   (הלוגו שבראש המיילים נבחר בניהול – ניהול מערכת ← מיילים – בלי גרסה חדשה)

const CSS = `
  .l7b-anim .l7b-burst, .l7b-anim .l7b-glow, .l7b-anim .l7b-bits path { transform-box: fill-box; transform-origin: center; }
  .l7b-anim .l7b-burst { animation: l7b-pop 2.2s ease-in-out infinite; }
  .l7b-anim .l7b-glow { animation: l7b-glow 2.2s ease-in-out infinite; }
  .l7b-anim .l7b-bits { animation: l7b-tw 2.8s ease-in-out infinite; }
  @keyframes l7b-pop { 0%,100% { transform: scale(1); } 50% { transform: scale(1.09); } }
  @keyframes l7b-glow { 0%,100% { opacity: .75; transform: scale(.94); } 50% { opacity: 1; transform: scale(1.12); } }
  @keyframes l7b-tw { 0%,100% { opacity: 1; } 50% { opacity: .55; } }
  @media (prefers-reduced-motion: reduce) { .l7b-anim * { animation: none !important; } }
`;

// מזהים ייחודיים לכל לוגו בדף, ובטוחים גם בקובץ SVG עצמאי
const useArt = (art) => {
  const uid = useId().replace(/[^\w-]/g, '');
  return { __html: art.replaceAll('~', `l7b${uid}`) };
};

// height – גובה בפיקסלים. עד 60 (כותרת האתר) – ציור פשוט יותר עם קו מתאר עבה, שנשאר קריא בקטן
export default function Logo7Boom({ height = 64, animated = false, className = '', title = '7-בום' }) {
  const { box, art } = height < 60 ? LOGO_SMALL : LOGO;
  const inner = useArt(animated ? `<style>${CSS}</style>${art}` : art);
  return (
    <svg
      className={`l7b ${animated ? 'l7b-anim' : ''} ${className}`}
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
