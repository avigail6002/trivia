import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { usePublicData } from '../boot.js';
import PromoArt from '../components/PromoArt.jsx';
import branch from '../assets/season/blossom.webp';
import { coverSrc } from '../components/PackCover.jsx';
import { BOOST_DEFAULT } from '../components/BoostTag.jsx';

// פרסום של משחקים מוכנים למבקרים: הדף ‎/ready-games (PromoPage), המשחק של העונה בפתיחת דף הבית (PromoHero), השורה שמתחתיה (PromoBand), הכרטיס (PromoCard – גם בתוך מאמר בבלוג ובתצוגה המקדימה בניהול),
// והדף ‎/take/<מספר> שמוסיף את המשחק לאזור האישי. מה מוצג – ניהול ← רשימות רעיונות ← "הקפצה ופרסום"

const freeText = (n) => (n === 1 ? 'חינם למשתתף אחד' : n === 2 ? 'חינם לשניים' : `חינם עד ${n} משתתפים`);

// שאלה אחת לטעימה, כמו במשחק עצמו (שדה מוקשים, styles/mines.css): מספרי זהב, התשובה שנלחצה רועדת, ואז בוערת או קופאת.
// onAnswer(ok) – המסגרת של הכרטיס מתחממת או מתקררת; questions – כמה שאלות יש במשחק
const PRESS_MS = 900;
function Tease({ tease, questions = 0, onAnswer }) {
  const [pick, setPick] = useState(null);
  const [done, setDone] = useState(false);
  const ok = pick === tease.right;
  useEffect(() => {
    if (pick === null) return undefined;
    const t = setTimeout(() => { setDone(true); onAnswer?.(pick === tease.right); }, PRESS_MS);
    return () => clearTimeout(t);
  }, [pick]);   // eslint-disable-line react-hooks/exhaustive-deps
  const cls = (i) => (pick === null ? '' : !done ? (i === pick ? 'is-picking' : '') : i === tease.right ? 'is-fire' : i === pick ? 'is-ice' : 'is-off');
  return (
    <div className={`pr-tease ${done && !ok ? 'is-miss' : ''}`}>
      <p className="pr-q">{tease.text}</p>
      <div className="pr-opts" role="group" aria-label="תשובות">
        {tease.options.map((o, i) => (
          <button key={i} type="button" disabled={pick !== null} className={cls(i)} onClick={() => setPick(i)}>
            <i className="pr-key" aria-hidden="true">{i + 1}</i><span>{o}</span>
            {done && ok && i === pick && <em className="pr-blast" aria-hidden="true"><b /><i /><i /><i /><i /><i /><i /></em>}
            {done && !ok && i === pick && <em className="pr-shards" aria-hidden="true">{Array.from({ length: 12 }, (_, k) => <i key={k} style={{ '--a': `${k * 30 + 8}deg` }} />)}</em>}
          </button>
        ))}
      </div>
      <div className="pr-result" role="status">
        {done && (
          <p className={ok ? 'is-fire' : 'is-ice'}>
            <b>{ok ? '🔥 בוער! תשובה נכונה' : `❄ קפא! התשובה: ${tease.options[tease.right]}`}</b>
            {questions > 1 && <small>{ok ? `עוד ${questions - 1} שאלות מחכות לכם` : `יש עוד ${questions - 1} שאלות להתחמם`}</small>}
          </p>
        )}
      </div>
    </div>
  );
}
export function PromoCard({ promo: p, cta, as: H = 'h3', inert = false }) {
  const [hot, setHot] = useState(null);
  const free = p.free_players > 0;
  const button = p.cta || cta || (free ? 'לשחק בחינם' : 'אני רוצה את המשחק');
  return (
    <article className={`pr-card pr-${p.theme} ${hot === null ? '' : `is-answered ${hot ? 'is-hot' : 'is-cold'}`}`}>
      <PromoArt theme={p.theme} />
      <div className="pr-body">
        <span className="pr-tag">{p.label || (free ? freeText(p.free_players) : BOOST_DEFAULT)}</span>
        <H className="pr-title">{p.title}</H>
        {p.text && <p className="pr-text">{p.text}</p>}
        {p.tease && <Tease key={p.tease.text} tease={p.tease} questions={p.questions} onAnswer={setHot} />}
        <div className="pr-go">
          {inert ? <span className="ln-btn ln-btn-primary">{button}</span>
            : <Link to={`/take/${p.id}`} rel="nofollow" className="ln-btn ln-btn-primary">{button}</Link>}
          <small>{free ? `${freeText(p.free_players)}, כולל ההפעלה` : 'הרשמה ועריכה בחינם'}</small>
        </div>
      </div>
    </article>
  );
}

// כמה משחקים תחת כותרת אחת: בוחרים משחק, והטעימה והכפתור מתחלפים בהתאם
export function PromoGroup({ promo: g, c = null, inert = false }) {
  const [pick, setPick] = useState(g.games[0].id);
  const [hot, setHot] = useState(null);
  const p = g.games.find((x) => x.id === pick) || g.games[0];
  const free = p.free_players > 0;
  const button = p.cta || c?.t('promo.cta', free ? 'free' : 'text') || (free ? 'לשחק בחינם' : 'אני רוצה את המשחק');
  return (
    <article className={`pr-card pr-group pr-${g.theme} ${hot === null ? '' : `is-answered ${hot ? 'is-hot' : 'is-cold'}`}`}>
      <div className="pr-body">
        <PromoArt theme={g.theme} />
        <span className="pr-tag">{g.label || `${g.games.length} משחקים מוכנים`}</span>
        <h3 className="pr-title">{g.title}</h3>
        {g.text && <p className="pr-text">{g.text}</p>}
        <div className="pr-picks" role="group" aria-label={`המשחקים: ${g.title}`}>
          {g.games.map((x) => (
            <button key={x.id} type="button" className="pr-pick" aria-pressed={x.id === p.id} onClick={() => { setPick(x.id); setHot(null); }}>
              <b>{x.title}</b><small>{x.free_players > 0 ? freeText(x.free_players) : `${x.questions} שאלות`}</small>
            </button>
          ))}
        </div>
      </div>
      <div className="pr-side" key={p.id}>
        <h4 className="pr-side-t">{p.title}</h4>
        {p.text && <p className="pr-text">{p.text}</p>}
        {p.tease && <Tease tease={p.tease} questions={p.questions} onAnswer={setHot} />}
        <div className="pr-go">
          {inert ? <span className="ln-btn ln-btn-primary">{button}</span>
            : <Link to={`/take/${p.id}`} rel="nofollow" className="ln-btn ln-btn-primary">{button}</Link>}
          <small>{free ? `${freeText(p.free_players)}, כולל ההפעלה` : 'הרשמה ועריכה בחינם'}</small>
        </div>
      </div>
    </article>
  );
}

const usePromos = () => usePublicData('promos', '/api/public/promos') || [];

// כמה ימים נשארו עד ט"ו בשבט, לפי הלוח העברי של הדפדפן. מחוץ לשישה שבועות (או בדפדפן בלי לוח עברי) – null
function daysToShvat() {
  try {
    const f = new Intl.DateTimeFormat('en-u-ca-hebrew', { day: 'numeric', month: 'long' });
    for (let n = 0; n <= 42; n++) {
      const parts = Object.fromEntries(f.formatToParts(new Date(Date.now() + n * 864e5)).map((x) => [x.type, x.value]));
      if (/^Sh/i.test(parts.month) && parts.day === '15') return n;
    }
  } catch { /* אין לוח עברי */ }
  return null;
}
const daysText = (n) => (n === 0 ? 'היום ט"ו בשבט' : n === 1 ? 'מחר ט"ו בשבט' : `עוד ${n} ימים`);

// פתיחת דף הבית: המשחק של העונה (המפורסם הראשון) – תמונה גדולה וכפתור. בשקדייה פורחת – ענף אמיתי שיוצא מהמסגרת, ועלי כותרת שנושרים
const THEME_COVER = { blossom: 'species', rings: 'duo', candles: 'shabbat' };
export function usePromoHero(c) {
  const [first] = usePromos();
  return first && c.section('promo') && c.show('promo.chip') ? first : null;
}
export function PromoHero({ c, promo: p }) {
  const days = p.theme === 'blossom' ? daysToShvat() : null;
  const count = p.games?.length;
  return (
    <aside className={`pr-now pr-now-${p.theme}`} aria-label={p.name}>
      <Link to="/ready-games" className="pr-now-card">
        <img className="pr-now-img" src={coverSrc({ title: p.name }, p.cover || THEME_COVER[p.theme] || '')} alt="" width="1080" height="528" fetchPriority="high" />
        <span className="pr-now-body">
          <span className="pr-now-tag">{days === null ? p.label || BOOST_DEFAULT : daysText(days)}</span>
          <b>{p.name}</b>
          <span className="pr-now-text">{count ? `${count} משחקים מוכנים, בוחרים אחד ומתחילים` : `${p.questions} שאלות מוכנות, לוקחים ומתחילים`}</span>
          <span className="pr-now-go">{c.t('promo.chip')}</span>
        </span>
      </Link>
      {p.theme === 'blossom' && <img className="pr-now-branch" src={branch} alt="" width="1200" height="560" draggable={false} />}
      {p.theme === 'blossom' && <span className="pr-now-petals" aria-hidden="true">{Array.from({ length: 9 }, (_, i) => <i key={i} style={{ '--i': i }} />)}</span>}
    </aside>
  );
}

// דף הבית: שורה אחת עם כפתור, על הגבול שבין הפתיחה הכהה להמשך הבהיר
export function PromoBand({ c }) {
  const list = usePromos();
  if (!c.section('promo') || !list.length || !c.show('promo.band')) return null;
  return (
    <aside className="ln-wrap pr-band-wrap" aria-label={c.t('nav.promo')}>
      <div className="pr-band">
        <span className="pr-band-icon" aria-hidden="true">🎁</span>
        <p><b>{c.t('promo.band', 'title')}</b> <span>{c.t('promo.band')}</span></p>
        <Link to="/ready-games" className="ln-btn">{c.t('promo.band', 'button')}</Link>
      </div>
    </aside>
  );
}

// הדף ‎/ready-games: כל המשחקים המפורסמים
export function PromoPage({ c }) {
  const list = usePromos();
  const singles = list.filter((p) => !p.games);
  if (!c.section('promo') || !list.length) return null;
  return (
    <section className="ln-section pr-strip" id="promo" aria-labelledby="promo-title">
      <div className="ln-wrap">
        <h1 id="promo-title" className="ln-h2 ln-page-title">{c.t('promo.title')}</h1>
        {c.show('promo.lead') && <p className="ln-lead">{c.t('promo.lead')}</p>}
        <div className={`pr-cards ${singles.length < list.length && singles.length % 2 ? 'is-odd' : ''}`} data-n={singles.length}>
          {list.map((p) => (p.games ? <PromoGroup key={p.id} promo={p} c={c} /> : <PromoCard key={p.id} promo={p} cta={c.t('promo.cta', p.free_players > 0 ? 'free' : 'text')} />))}
        </div>
      </div>
    </section>
  );
}

// בדפי הכניסה וההרשמה, למי שהגיע מפרסום: המשחק שמחכה לו
export function PendingGame({ from }) {
  const id = /^\/take\/(\d+)$/.exec(from || '')?.[1];
  const [p, setP] = useState(null);
  useEffect(() => { if (id) api(`/api/public/promos/${id}`).then(setP).catch(() => {}); }, [id]);
  if (!p) return null;
  return <p className="pr-pending"><span aria-hidden="true">🎁</span><span><b>{p.name}</b> יחכה לכם באזור האישי מיד אחרי הכניסה</span></p>;
}

// ‎/take/<מספר>: מי שלא מחובר – להרשמה וחזרה לכאן; מי שמחובר – המשחק נוסף ועוברים אליו
export default function TakeGame() {
  const { id } = useParams();
  const { ready, account } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState('');
  const started = useRef(false);
  useEffect(() => {
    if (!ready || started.current) return;
    started.current = true;
    if (!account) { navigate('/signup', { replace: true, state: { from: `/take/${id}` } }); return; }
    api(`/api/ideas/games/${id}/take`, { method: 'POST', body: { once: true } })
      .then((r) => navigate(`/games?ready=${r.id}`, { replace: true }))
      .catch((err) => setError(err.message));
  }, [ready, account, id, navigate]);
  return (
    <div className="pr-take">
      {error
        ? <div className="alert alert-error" role="alert"><div>{error}. <Link to="/games">לכל המשחקים</Link></div></div>
        : <p role="status">מכינים לך את המשחק…</p>}
    </div>
  );
}
