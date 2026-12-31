// הקלטות קצרות שמשתלבות בצלילים המסונתזים (sound.js). הקבצים ב-./audio כבר מכוונים לאותם סולמות:
// חשיבה, "הזמן נגמר" ומתח – על סול; החשיפה והתרועה – דו; מנגינת הבום – רה. כך כל צליל מוביל לבא אחריו.
// נטענות רק אחרי שהצלילים נפתחו (כל אחת בקובץ JS נפרד). עד שנטענו, או אם הטעינה נכשלה – מתנגן הצליל המסונתז.
const FILES = {
  clock: () => import('./audio/clock.mp3?inline'),
  think: () => import('./audio/think.mp3?inline'),
  thinkFast: () => import('./audio/think-fast.mp3?inline'),
  boomLoop: () => import('./audio/boom-loop.mp3?inline'),
  timeup: () => import('./audio/timeup.mp3?inline'),
  suspense: () => import('./audio/suspense.mp3?inline'),
  fall: () => import('./audio/fall.mp3?inline'),
  fanfare: () => import('./audio/fanfare.mp3?inline'),
};
// לולאות: הקובץ כולל 0.1 שנ' לפני הלולאה ו-0.3 אחריה, כדי שהחיבור לא יישמע
export const LOOPS = { think: 16, thinkFast: 8, boomLoop: 8 };
export const LOOP_AT = 0.1;

const buffers = {};
let started = false;

export const clip = (name) => buffers[name] || null;

export async function loadClips(ctx, onLoad) {
  if (started) return;
  started = true;
  await Promise.all(Object.entries(FILES).map(async ([name, load]) => {
    try {
      const url = (await load()).default;
      const bytes = Uint8Array.from(atob(url.slice(url.indexOf(',') + 1)), (c) => c.charCodeAt(0));
      buffers[name] = await ctx.decodeAudioData(bytes.buffer);
    } catch { /* נשאר הצליל המסונתז */ }
  }));
  onLoad();
}
