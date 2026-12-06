import ICONS from '../../../shared/icons.json';

// סדר ערבוב קבוע (seed קבוע) – כך שהמנהל ומסך ההקרנה רואים את אותם אייקונים,
// וכששחקנים מצטרפים רק מתווספים אייקונים בסוף, בלי שהקיימים יזוזו.
const SHUFFLED = (() => {
  const arr = [...ICONS];
  let seed = 2166136261 >>> 0;
  for (let i = arr.length - 1; i > 0; i--) {
    seed ^= seed << 13; seed >>>= 0;
    seed ^= seed >>> 17;
    seed ^= seed << 5; seed >>>= 0;
    const j = seed % (i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
})();

export const ICON_RATIO = 2.5;

// האייקונים שיוצגו: פי 2.5 ממספר השחקנים (+ אייקונים שכבר נבחרו ונמצאים מחוץ לטווח),
// ממוינים לפי המספר שלהם.
export function visibleIconsFor(players) {
  const count = Math.min(ICONS.length, Math.ceil(players.length * ICON_RATIO));
  const set = new Set(SHUFFLED.slice(0, count));
  const taken = new Set(players.filter((p) => p.avatar?.text && !p.avatar?.url).map((p) => p.avatar.text));
  for (const ic of ICONS) if (taken.has(ic.e)) set.add(ic);
  return ICONS.filter((ic) => set.has(ic));
}
