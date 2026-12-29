import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { usePublicData } from '../boot.js';
import PromoArt from '../components/PromoArt.jsx';
import { BOOST_DEFAULT } from '../components/BoostTag.jsx';

// פרסום של משחקים מוכנים למבקרים: הרצועה בדף הבית (PromoStrip), הכרטיס (PromoCard – גם בתוך מאמר בבלוג ובתצוגה המקדימה בניהול),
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

// דף הבית: כרטיס קצר לכל פרסום – ציור, שם ושורה אחת. שאלת הטעימה נפתחת רק בלחיצה. כותרת משותפת – שורת שמות לבחירת המשחק
function HomeCard({ promo, c }) {
  const games = promo.games || null;
  const [pick, setPick] = useState(games?.[0].id);
  const [tasting, setTasting] = useState(false);
  const [hot, setHot] = useState(null);
  const p = games ? games.find((x) => x.id === pick) || games[0] : promo;
  const free = p.free_players > 0;
  const button = p.cta || c.t('promo.cta', free ? 'free' : 'text') || (free ? 'לשחק בחינם' : 'אני רוצה את המשחק');
  return (
    <article className={`pr-card pr-home ${games ? 'has-games' : ''} pr-${promo.theme} ${hot === null ? '' : `is-answered ${hot ? 'is-hot' : 'is-cold'}`}`}>
      <PromoArt theme={promo.theme} />
      <div className="pr-body">
        <span className="pr-tag">{promo.label || (free ? freeText(p.free_players) : BOOST_DEFAULT)}</span>
        <h3 className="pr-title">{promo.title}</h3>
        {promo.text && <p className="pr-text">{promo.text}</p>}
        {games && (
          <div className="pr-names" role="group" aria-label={`המשחקים: ${promo.title}`}>
            {games.map((x) => <button key={x.id} type="button" aria-pressed={x.id === p.id} onClick={() => { setPick(x.id); setHot(null); }}>{x.name || x.title}</button>)}
          </div>
        )}
        {tasting && p.tease && <Tease key={`${p.id}-${p.tease.text}`} tease={p.tease} questions={p.questions} onAnswer={setHot} />}
        <div className="pr-go">
          <Link to={`/take/${p.id}`} rel="nofollow" className="ln-btn pr-take-btn">{button}</Link>
          {p.tease && !tasting && c.show('promo.taste') && <button type="button" className="pr-taste" onClick={() => setTasting(true)}>{c.t('promo.taste')}</button>}
        </div>
      </div>
    </article>
  );
}

const usePromos = () => usePublicData('promos', '/api/public/promos') || [];

// התגית הקטנה בראש הדף: מובילה לרצועה
export function PromoChip({ c }) {
  const [first] = usePromos();
  if (!first || !c.section('promo') || !c.show('promo.chip')) return null;
  return (
    <a href="#promo" className="pr-chip">
      <b>{first.label || BOOST_DEFAULT}</b><span>{first.name}</span><em><span>{c.t('promo.chip')} </span>↓</em>
    </a>
  );
}

export function PromoStrip({ c }) {
  const list = usePromos();
  if (!c.section('promo') || !list.length) return null;
  return (
    <section className="ln-section pr-strip" id="promo" aria-labelledby="promo-title">
      <div className="ln-wrap">
        <h2 id="promo-title" className="ln-h2">{c.t('promo.title')}</h2>
        {c.show('promo.lead') && <p className="ln-lead">{c.t('promo.lead')}</p>}
        <div className="pr-row" data-n={list.length}>
          {list.map((p) => <HomeCard key={p.id} promo={p} c={c} />)}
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
