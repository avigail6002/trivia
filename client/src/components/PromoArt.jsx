import branch from '../assets/season/blossom.webp';

// העיצובים עם חפצים אמיתיים: לכל אחד שורה שקופה לכרטיס (‎<שם>-row.webp), או צילום מלא (‎<שם>-wide.webp), ותמונה גבוהה לפרסומת הצד (‎<שם>.webp). איך הוכנו – tools/covers/README.md
const FILES = import.meta.glob('../assets/season/*.webp', { eager: true, query: '?url&no-inline', import: 'default' });
const file = (name) => FILES[`../assets/season/${name}.webp`];

// הרקע של כרטיס פרסום, לפי העיצוב שנבחר בניהול (services/ideas.js – PROMO_THEMES). קישוט בלבד – aria-hidden
const FAMILIES = [
  { label: 'בום ונצנצים', themes: [['spark', 'אש ובום'], ['boom', 'בום של אש וקרח'], ['sparkle', 'נצנצי זהב'], ['frost', 'נצנצי קרח'], ['stars', 'שמי כוכבים'], ['candles', 'נרות']] },
  { label: 'לשניים', themes: [['rings', 'אש וקרח לשניים'], ['gold', 'טבעות זהב']] },
  { label: 'פרחים וטבע', themes: [['blossom', 'שקדייה פורחת'], ['tulips', 'צבעונים'], ['sea', 'זריחה בים'], ['brook', 'מפל ונחל'], ['autumn', 'סתיו'], ['snow', 'חורף לבן']] },
  { label: 'חפצים קלאסיים', themes: [['chess', 'שחמט וחשיבה'], ['books', 'ספרים לאור הנר'], ['clocks', 'נגד השעון'], ['science', 'מדע וגילויים'], ['mystery', 'תיבת החידות'], ['voyage', 'יוצאים לטיול'], ['table', 'שולחן חג'], ['party', 'שמחה ומסיבה'], ['toys', 'משחקי ילדים'], ['harvest', 'סלסלת פירות']] },
];
export const THEMES = FAMILIES.flatMap((f) => f.themes.map(([id, label]) => ({ id, label })));
// התמונה הגבוהה של העיצוב, לפרסומת הצד. לאש ובום אין
export const THEME_PHOTO = { blossom: file('almond'), rings: file('couple'), candles: file('candles'), ...Object.fromEntries(THEMES.filter((t) => file(`${t.id}-row`) || file(`${t.id}-wide`)).map((t) => [t.id, file(t.id)])) };

export default function PromoArt({ theme }) {
  const Art = { blossom: Blossom, rings: Rings, candles: Candles }[theme] || Spark;
  const row = file(`${theme}-row`);
  const wide = file(`${theme}-wide`);
  if (wide) return <div className={`pr-art pr-art-${theme} is-photo`} aria-hidden="true"><img src={wide} alt="" width="1100" height="560" loading="lazy" draggable={false} /><i className="pr-twinkle" /></div>;
  return <div className={`pr-art pr-art-${theme} ${row ? 'is-still' : ''}`} aria-hidden="true">{row ? <Still src={row} /> : <Art />}</div>;
}

// בחירת עיצוב בניהול: כל עיצוב כמו שהוא נראה בכרטיס, בקטן
export function ThemePicker({ name, value, onChange }) {
  return (
    <fieldset className="promo-themes">
      <legend>עיצוב</legend>
      {FAMILIES.map((f) => (
        <div key={f.label} className="theme-family">
          <b>{f.label}</b>
          {f.themes.map(([id, label]) => (
            <label key={id} className={value === id ? 'is-on' : ''}>
              <input type="radio" name={name} value={id} checked={value === id} onChange={onChange} />
              <span className="theme-mini" aria-hidden="true"><span className={`pr-card pr-${id}`}><PromoArt theme={id} /></span></span>
              <span>{label}</span>
            </label>
          ))}
        </div>
      ))}
    </fieldset>
  );
}

// ---------- שקדייה: ענף פורח ועלי כותרת שנושרים לאט ----------
const Blossom = () => (
  <>
    <img src={branch} alt="" width="1200" height="560" draggable={false} />
    {[0, 1, 2, 3, 4, 5].map((i) => <i key={i} className="pr-petal" style={{ '--i': i }} />)}
  </>
);

// ---------- לשניים: טבעת אש וטבעת קרח שלובות ----------
const Rings = () => <><b className="pr-ring is-fire" /><b className="pr-ring is-ice" /><b className="pr-ring is-fire is-over" /></>;

// ---------- נרות ----------
const Candles = () => <>{[0, 1, 2, 3, 4].map((i) => <span key={i} className="pr-candle" style={{ '--i': i }}><i /></span>)}</>;

// ---------- חפצים אמיתיים: אור שעובר עליהם לאט, על משטח שנעלם לתוך הכהה (בשחמט – לוח) ----------
const Still = ({ src }) => <><i className="pr-floor" /><img src={src} alt="" width="1200" height="560" draggable={false} /><i className="pr-gleam" style={{ '--row': `url(${src})` }} /></>;

// ---------- אש ובום ----------
const Spark = () => <><b className="pr-burst" />{[0, 1, 2, 3, 4, 5, 6].map((i) => <i key={i} className="pr-ember" style={{ '--i': i }} />)}</>;
