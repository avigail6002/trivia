import { useState } from 'react';
import noneTall from '../assets/covers-tall/none.webp';
import noneSmall from '../assets/covers-tall/none-small.webp';
import { NO_COVER, isTopic, isUpload, srcOf } from './PackCover.jsx';

// התמונה בפרסומת הצד הגבוהה: אותה תמונה של המשחק, במיקום שנקבע בניהול (manage/CoverField.jsx).
// view – { x, y } הנקודה בתמונה שבמרכז (0 עד 1), z – גובה התמונה ביחס לגובה הפרסומת, r – רוחב חלקי גובה.
// תמונה שקטנה מהפרסומת ממשיכה למעלה ולמטה בצבע של הקצוות שלה; החישוב עצמו ב-landing.css (‎.ad-photo)
const TALL = import.meta.glob('../assets/season/*.webp', { eager: true, query: '?url&no-inline', import: 'default' });
const tallOf = (id) => TALL[`../assets/season/${id.slice(2)}.webp`];   // לחפצים הקלאסיים יש גם צילום גבוה, מוכן לפרסומת
const WIDE = 1080 / 528;
const TALL_R = { 't-chess': 400 / 640 };
export const adSrc = (id) => (id.startsWith('t-') && tallOf(id)) || srcOf(id);
// נקודת הפתיחה: איפה העיקר בתמונה (x), ובחפצים גם הגודל – כך שרואים אותם ולא רק חלק
const FOCUS = {
  shvat: 0.66, roses: 0.13, peony: 0.19, sunflower: 0.28, bouquet: 0.42, whitebloom: 0.38, tulips: 0.42, trees: 0.42, willow: 0.58, dawnlake: 0.3, mist: 0.64, brook: 0.42, israel: 0.42, heather: 0.6, stars: 0.62,
  rings: 0.45, snowdawn: 0.38, numbers: 0.47, hanuka: 0.5, science: 0.28, geo: 0.27, music: 0.42, vacation: 0.34, iq: 0.68, general: 0.36, tanach: 0.4, world: 0.48, yeshiva: 0.36, shabbat: 0.4, duo: 0.52, simcha: 0.38, family: 0.4, purim: 0.5, pesach: 0.32,
};
const ZOOM = { smart: 1, rings: 0.5, trophy: 0.62, phone: 0.4, boom: 0.5 };
const SCENIC = ['shvat', 'animals', 'nature', 'israel', 'trees'];   // בקבוצה "לפי נושא", אבל צילומי טבע
export const autoAdView = (id) => {
  if (id.startsWith('t-') && tallOf(id)) return { x: 0.5, y: 0.5, z: 1, r: TALL_R[id] || 480 / 970 };
  return { x: FOCUS[id] ?? 0.5, y: 0.5, z: ZOOM[id] ?? (isTopic(id) && !SCENIC.includes(id) ? 0.44 : 1), r: WIDE };
};

export default function AdPhoto({ id, view }) {
  const [own, setOwn] = useState(null);   // תמונה שהועלתה: היחס שלה ידוע רק אחרי הטעינה
  if (id === NO_COVER) return <span className="ad-photo is-none"><picture><source media="(max-width: 760px)" srcSet={noneSmall} /><img src={noneTall} alt="" width="440" height="1280" /></picture></span>;
  const v = view || { ...autoAdView(id), ...(own ? { r: own } : {}) };
  const src = adSrc(id);
  return (
    <span className={`ad-photo ${v.z < 1 ? 'is-small' : ''}`} style={{ '--x': v.x, '--y': v.y, '--z': v.z, '--r': v.r }}>
      {v.z < 1 && <><i className="ad-photo-back" style={{ backgroundImage: `url("${src}")` }} /><i className="ad-photo-back is-low" style={{ backgroundImage: `url("${src}")` }} /></>}
      <img key={src} className="ad-photo-main" src={src} alt="" draggable={false}
        onLoad={!view && isUpload(id) ? (e) => setOwn(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight || null) : undefined} />
    </span>
  );
}
