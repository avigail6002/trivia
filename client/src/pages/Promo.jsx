import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { usePublicData } from '../boot.js';
import FireIce from '../components/FireIce.jsx';
import PromoArt from '../components/PromoArt.jsx';
import { BOOST_DEFAULT } from '../components/BoostTag.jsx';

// פרסום של משחקים מוכנים למבקרים: הרצועה בדף הבית (PromoStrip), הכרטיס (PromoCard – גם בתוך מאמר בבלוג ובתצוגה המקדימה בניהול),
// והדף ‎/take/<מספר> שמוסיף את המשחק לאזור האישי. מה מוצג – ניהול ← רשימות רעיונות ← "הקפצה ופרסום"

const freeText = (n) => (n === 1 ? 'חינם למשתתף אחד' : n === 2 ? 'חינם לשניים' : `חינם עד ${n} משתתפים`);

// שאלה אחת לטעימה: לוחצים, רגע של מתח (הכפתור מהבהב בין קרח לאש), ואז התשובה נדלקת או קופאת.
// onAnswer(fx) – הכרטיס כולו מגיב (components/FireIce.jsx); questions – כמה שאלות יש במשחק
const WAIT_MS = 1000;
function Tease({ tease, questions = 0, onAnswer }) {
  const [pick, setPick] = useState(null);
  const [done, setDone] = useState(false);
  const opts = useRef(null);
  const ok = pick === tease.right;
  const quick = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  useEffect(() => {
    if (pick === null) return undefined;
    const t = setTimeout(() => {
      const card = opts.current.closest('.pr-card').getBoundingClientRect();
      const rect = (n) => { const b = opts.current.children[n].getBoundingClientRect(); return { x: b.left - card.left, y: b.top - card.top, w: b.width, h: b.height }; };
      setDone(true);
      onAnswer?.({ ok: pick === tease.right, hit: rect(tease.right), at: rect(pick) });
    }, quick() ? 0 : WAIT_MS);
    return () => clearTimeout(t);
  }, [pick]);   // eslint-disable-line react-hooks/exhaustive-deps
  const cls = (i) => (pick === null ? '' : !done ? (i === pick ? 'is-wait' : 'is-off') : i === tease.right ? 'is-right' : i === pick ? 'is-wrong' : 'is-off');
  return (
    <div className={`pr-tease ${done ? (ok ? 'is-hot' : 'is-cold') : ''}`}>
      <p className="pr-q">{tease.text}</p>
      <div className="pr-opts" role="group" aria-label="תשובות" ref={opts}>
        {tease.options.map((o, i) => (
          <button key={i} type="button" disabled={pick !== null} className={cls(i)} onClick={() => setPick(i)}><span>{o}</span></button>
        ))}
      </div>
      <p className="pr-result" role="status">
        {pick !== null && !done && <span className="pr-hold">קר או חם?</span>}
        {done && <><b>{ok ? 'בוער!' : 'קפוא!'}</b> <span>{ok ? 'ידעתם את התשובה.' : `התשובה: ${tease.options[tease.right]}.`}{questions > 1 && (ok ? ` עוד ${questions - 1} שאלות מחכות.` : ` יש עוד ${questions - 1} שאלות להתחמם.`)}</span></>}
      </p>
    </div>
  );
}
export function PromoCard({ promo: p, cta, as: H = 'h3', inert = false }) {
  const [fx, setFx] = useState(null);
  const free = p.free_players > 0;
  const button = p.cta || cta || (free ? 'לשחק בחינם' : 'אני רוצה את המשחק');
  return (
    <article className={`pr-card pr-${p.theme} ${fx ? `is-answered ${fx.ok ? 'is-hot' : 'is-cold'}` : ''}`}>
      <PromoArt theme={p.theme} />
      <div className="pr-body">
        <span className="pr-tag">{p.label || (free ? freeText(p.free_players) : BOOST_DEFAULT)}</span>
        <H className="pr-title">{p.title}</H>
        {p.text && <p className="pr-text">{p.text}</p>}
        {p.tease && <Tease key={p.tease.text} tease={p.tease} questions={p.questions} onAnswer={setFx} />}
        <div className="pr-go">
          {inert ? <span className="ln-btn ln-btn-primary">{button}</span>
            : <Link to={`/take/${p.id}`} rel="nofollow" className="ln-btn ln-btn-primary">{button}</Link>}
          <small>{free ? `${freeText(p.free_players)}, כולל ההפעלה` : 'הרשמה ועריכה בחינם'}</small>
        </div>
      </div>
      <FireIce fx={fx} />
    </article>
  );
}

// כמה משחקים תחת כותרת אחת: בוחרים משחק, והטעימה והכפתור מתחלפים בהתאם
export function PromoGroup({ promo: g, c = null, inert = false }) {
  const [pick, setPick] = useState(g.games[0].id);
  const [fx, setFx] = useState(null);
  const p = g.games.find((x) => x.id === pick) || g.games[0];
  const free = p.free_players > 0;
  const button = p.cta || c?.t('promo.cta', free ? 'free' : 'text') || (free ? 'לשחק בחינם' : 'אני רוצה את המשחק');
  return (
    <article className={`pr-card pr-group pr-${g.theme} ${fx ? `is-answered ${fx.ok ? 'is-hot' : 'is-cold'}` : ''}`}>
      <div className="pr-body">
        <PromoArt theme={g.theme} />
        <span className="pr-tag">{g.label || `${g.games.length} משחקים מוכנים`}</span>
        <h3 className="pr-title">{g.title}</h3>
        {g.text && <p className="pr-text">{g.text}</p>}
        <div className="pr-picks" role="group" aria-label={`המשחקים: ${g.title}`}>
          {g.games.map((x) => (
            <button key={x.id} type="button" className="pr-pick" aria-pressed={x.id === p.id} onClick={() => { setPick(x.id); setFx(null); }}>
              <b>{x.title}</b><small>{x.free_players > 0 ? freeText(x.free_players) : `${x.questions} שאלות`}</small>
            </button>
          ))}
        </div>
      </div>
      <div className="pr-side" key={p.id}>
        <h4 className="pr-side-t">{p.title}</h4>
        {p.text && <p className="pr-text">{p.text}</p>}
        {p.tease && <Tease tease={p.tease} questions={p.questions} onAnswer={setFx} />}
        <div className="pr-go">
          {inert ? <span className="ln-btn ln-btn-primary">{button}</span>
            : <Link to={`/take/${p.id}`} rel="nofollow" className="ln-btn ln-btn-primary">{button}</Link>}
          <small>{free ? `${freeText(p.free_players)}, כולל ההפעלה` : 'הרשמה ועריכה בחינם'}</small>
        </div>
      </div>
      <FireIce fx={fx} />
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
  const singles = list.filter((p) => !p.games);
  if (!c.section('promo') || !list.length) return null;
  return (
    <section className="ln-section pr-strip" id="promo" aria-labelledby="promo-title">
      <div className="ln-wrap">
        <h2 id="promo-title" className="ln-h2">{c.t('promo.title')}</h2>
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
