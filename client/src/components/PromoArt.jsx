import { NO_COVER, isTopic, srcOf } from './PackCover.jsx';

// התמונה בראש כרטיס הפרסום: אותה תמונה של המשחק (PackCover.jsx). קישוט בלבד – aria-hidden.
// לחפצים הקלאסיים יש גם שורה שקופה (season/‎<שם>-row.webp), שעומדת על הרקע של הכרטיס. איך הוכנו – tools/covers/README.md
const ROWS = import.meta.glob('../assets/season/*-row.webp', { eager: true, query: '?url&no-inline', import: 'default' });
const TWINKLE = ['stars', 'sparkle', 'icespark', 'rosegold', 't-boom'];
const PETALS = ['shvat', 'magnolia', 'magnolias', 'pinkbloom', 'whitebloom'];

export default function PromoArt({ id }) {
  const row = id.startsWith('t-') && ROWS[`../assets/season/${id.slice(2)}-row.webp`];
  if (row) {
    return (
      <div className={`pr-art pr-art-${id} is-still`} aria-hidden="true">
        <i className="pr-floor" /><img src={row} alt="" width="1200" height="560" draggable={false} /><i className="pr-gleam" style={{ '--row': `url(${row})` }} />
      </div>
    );
  }
  return (
    <div className={`pr-art is-photo ${isTopic(id) || id === NO_COVER ? 'is-objects' : ''}`} aria-hidden="true">
      <img src={srcOf(id)} alt="" width="1080" height="528" loading="lazy" draggable={false} />
      {TWINKLE.includes(id) && <i className="pr-twinkle" />}
      {PETALS.includes(id) && [0, 1, 2, 3, 4, 5].map((i) => <i key={i} className="pr-petal" style={{ '--i': i }} />)}
    </div>
  );
}
