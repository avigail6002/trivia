import branch from '../assets/season/blossom.webp';
import chessRow from '../assets/season/chess-row.webp';

// הרקע של כרטיס פרסום, לפי העיצוב שנבחר בניהול (services/ideas.js – PROMO_THEMES). קישוט בלבד – aria-hidden
export const THEMES = [
  { id: 'spark', label: 'אש ובום' },
  { id: 'blossom', label: 'שקדייה פורחת' },
  { id: 'rings', label: 'אש וקרח לשניים' },
  { id: 'candles', label: 'נרות' },
  { id: 'chess', label: 'שחמט וחשיבה' },
];

export default function PromoArt({ theme }) {
  const Art = { blossom: Blossom, rings: Rings, candles: Candles, chess: Chess }[theme] || Spark;
  return <div className={`pr-art pr-art-${theme}`} aria-hidden="true"><Art /></div>;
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

// ---------- שחמט: כלים אמיתיים, אור שעובר עליהם לאט ולוח שנעלם לתוך הכהה ----------
const Chess = () => <><i className="pr-board" /><img src={chessRow} alt="" width="1200" height="560" draggable={false} /><i className="pr-gleam" style={{ '--chess': `url(${chessRow})` }} /></>;

// ---------- אש ובום ----------
const Spark = () => <><b className="pr-burst" />{[0, 1, 2, 3, 4, 5, 6].map((i) => <i key={i} className="pr-ember" style={{ '--i': i }} />)}</>;
