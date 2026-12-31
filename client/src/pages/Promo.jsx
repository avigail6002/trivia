import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { usePublicData } from '../boot.js';
import AdPhoto from '../components/AdPhoto.jsx';
import OrgArt from '../components/OrgArt.jsx';
import { QUOTE_PATH } from '../../../shared/blogMarkup.mjs';
import { coverId, toneOf } from '../components/PackCover.jsx';
import PromoArt from '../components/PromoArt.jsx';
import { openPromo } from './promoMove.js';
import { BOOST_DEFAULT } from '../components/BoostTag.jsx';
import Loading from '../components/Loading.jsx';

// פרסום של משחקים מוכנים למבקרים: הדף ‎/ready-games (PromoPage), פרסומת הצד בשאר הדפים (PromoSide), הכרטיס (PromoCard – גם בתוך מאמר בבלוג ובתצוגה המקדימה בניהול),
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
    <article id={`game-${p.id}`} style={{ '--pr-tone': toneOf(coverId(p)) }} className={`pr-card pr-${coverId(p)} ${hot === null ? '' : `is-answered ${hot ? 'is-hot' : 'is-cold'}`}`}>
      <PromoArt id={coverId(p)} />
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
    <article id={`game-${g.id}`} style={{ '--pr-tone': toneOf(coverId(g)) }} className={`pr-card pr-group pr-${coverId(g)} ${hot === null ? '' : `is-answered ${hot ? 'is-hot' : 'is-cold'}`}`}>
      <div className="pr-body">
        <PromoArt id={coverId(g)} />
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

// פרסומת צד באתר: באנר גבוה וצר באמצע גובה המסך, עם כל המשחקים המפורסמים – מתחלפים כל כמה שניות (נעצר במעבר עכבר ובפוקוס).
// לחיצה – הדף ‎/ready-games, ישר למשחק שהוצג. ✕ סוגר עד הרענון או הכניסה הבאה. בחלון שאין בו מקום לצד התוכן הבאנר מתקפל בגלילה לקצה המסך, ובטלפון זה פס נמוך בתחתית
export function AdSlide({ promo: p, on = true }) {
  const days = /שבט/.test(p.name) ? daysToShvat() : null;
  return (
    <span className={`pr-ad-slide ${on ? 'is-on' : ''}`} aria-hidden={on ? undefined : true}>
      <AdPhoto id={coverId(p)} view={p.cover_view} />
      <span className="pr-ad-body">
        <small>{days === null ? p.label || (p.free_players > 0 ? freeText(p.free_players) : BOOST_DEFAULT) : daysText(days)}</small>
        <b>{p.name}</b>
        <span className="pr-ad-text">{p.games ? 'משחקי טריוויה מוכנים' : 'משחק טריוויה מוכן'}</span>
      </span>
    </span>
  );
}
// ---------- הפרסומת למוסדות: באנר בצד שמאל (OrgSide). התוכן, התמונה וההצגה – ניהול ← דפי האתר ← "פרסומת למוסדות" ----------
export function OrgSlide({ t, on = true }) {
  const image = t('image');
  return (
    <span className={`pr-ad-slide is-org ${on ? 'is-on' : ''}`} aria-hidden={on ? undefined : true}>
      {image === 'org' ? <OrgArt /> : <AdPhoto id={image} />}
      <span className="pr-ad-body">
        {t('tag') && <small>{t('tag')}</small>}
        <b>{t('title')}</b>
        {t('text') && <span className="pr-ad-text">{t('text')}</span>}
      </span>
    </span>
  );
}
// הכפתורים של הפרסומת: "להצעת מחיר" (הטופס, עם נוסח מוכן) ו"לפרטים" (המאמר). בעורך (demo) – בלי קישורים
export function OrgGo({ t, demo = false }) {
  if (!t('quote')) return <span className="pr-ad-go">{t('button')}</span>;
  return (
    <>
      {demo ? <span className="pr-ad-go is-quote">{t('quote')}</span> : null}
      <span className="pr-ad-more">{t('button')}</span>
    </>
  );
}
const OrgQuote = ({ t }) => (t('quote') ? <Link to={QUOTE_PATH} className="pr-ad-go is-quote">{t('quote')}</Link> : null);
const orgText = (c) => (field) => c.t('org.ad', field);
// הכתובת מהשרת (מאמר שהוסר – צור קשר). null – הפרסומת מוסתרת, או שזה הדף שהיא מובילה אליו (או דף המוסדות)
function useOrgTarget(c) {
  const { pathname } = useLocation();
  const data = usePublicData('landing', '/api/public/landing');
  const to = data?.org_to;
  return to && c.section('org') && ![to.split('?')[0], '/institutions'].includes(pathname) ? to : null;
}
const NARROW = '(max-width: 1099px)';   // אין מקום לשני באנרים
function useNarrow() {
  const [narrow, setNarrow] = useState(() => window.matchMedia(NARROW).matches);
  useEffect(() => {
    const m = window.matchMedia(NARROW);
    const on = () => setNarrow(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return narrow;
}
function useDown() {
  const [down, setDown] = useState(false);
  useEffect(() => {
    const on = () => setDown(window.scrollY > 240);
    on();
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);
  return down;
}
let orgOff = false;
export function OrgSide({ c }) {
  const [off, setOff] = useState(orgOff);
  const down = useDown();
  const to = useOrgTarget(c);
  if (useNarrow() || off || !to) return null;   // בחלון צר ובטלפון – בתוך הבאנר של PromoSide
  const t = orgText(c);
  return (
    <aside className={`pr-ad is-left ${down ? 'is-down' : ''}`} aria-label={t('title')}>
      <Link to={to} className="pr-ad-box"><OrgSlide t={t} /><OrgGo t={t} /></Link>
      <OrgQuote t={t} />
      <button type="button" className="pr-ad-x" onClick={() => { orgOff = true; setOff(true); }} aria-label="סגירת הפרסומת">✕</button>
    </aside>
  );
}

const SLIDE_MS = 5000;
let sideOff = false;   // נסגרה ב-✕: נשארת סגורה במעבר בין דפי האתר, וחוזרת ברענון או בכניסה חדשה
export function PromoSide({ c }) {
  const navigate = useNavigate();
  const promos = usePromos();
  const orgTo = useOrgTarget(c);
  const narrow = useNarrow();
  const list = [...(c.section('promo') && c.show('promo.chip') ? promos : []), ...(narrow && orgTo ? [{ id: 'org', org: true, name: c.t('org.ad', 'title') }] : [])];
  const [off, setOff] = useState(sideOff);
  const [at, setAt] = useState(0);
  const [hold, setHold] = useState(false);
  const down = useDown();
  const n = list.length;
  useEffect(() => {
    if (off || hold || n < 2 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    const t = setTimeout(() => setAt((i) => (i + 1) % n), SLIDE_MS);
    return () => clearTimeout(t);
  }, [off, hold, n, at]);
  if (off || !n) return null;
  const cur = at % n;
  const org = list[cur].org;
  const open = (e) => {
    if (org || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;   // פתיחה בלשונית אחרת
    e.preventDefault();
    const id = `game-${list[cur].id}`;
    openPromo(e.currentTarget, id, () => navigate(`/ready-games#${id}`));
  };
  const close = () => { sideOff = true; setOff(true); };
  return (
    <aside
      className={`pr-ad ${down ? 'is-down' : ''}`} aria-label={c.t('nav.promo')}
      onPointerEnter={(e) => e.pointerType === 'mouse' && setHold(true)} onPointerLeave={() => setHold(false)} onFocus={() => setHold(true)} onBlur={() => setHold(false)}
    >
      <Link className="pr-ad-box" to={org ? orgTo : `/ready-games#game-${list[cur].id}`} onClick={open}>
        {list.map((p, i) => (p.org ? <OrgSlide key={p.id} t={orgText(c)} on={i === cur} /> : <AdSlide key={p.id} promo={p} on={i === cur} />))}
        {org ? <OrgGo t={orgText(c)} /> : <span className="pr-ad-go">{c.t('promo.chip')}</span>}
      </Link>
      {org && <OrgQuote t={orgText(c)} />}
      {n > 1 && (
        <div className="pr-ad-dots">
          {list.map((p, i) => <button key={p.id} type="button" aria-label={p.name} aria-current={i === cur || undefined} onClick={() => setAt(i)} />)}
        </div>
      )}
      <button type="button" className="pr-ad-x" onClick={close} aria-label="סגירת הפרסומת">✕</button>
    </aside>
  );
}

// הדף ‎/ready-games: כל המשחקים המפורסמים
export function PromoPage({ c }) {
  const list = usePromos();
  const singles = list.filter((p) => !p.games);
  const { hash } = useLocation();
  // הגיעו מפרסומת הצד: ישר למשחק שהוצג בה (הראשון – פשוט ראש הדף)
  useEffect(() => {
    if (!hash || !list.length) return;
    if (hash === `#game-${list[0].id}`) window.scrollTo(0, 0);
    else document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'center' });
  }, [hash, list.length]);   // eslint-disable-line react-hooks/exhaustive-deps
  if (!c.section('promo') || !list.length) return null;
  return (
    <section className="ln-section pr-strip" id="promo" aria-labelledby="promo-title">
      <div className="ln-wrap">
        <h1 id="promo-title" className="ln-h2 ln-page-title">{c.t('promo.title')}</h1>
        {c.show('promo.lead') && <p className="ln-lead">{c.t('promo.lead')}</p>}
        <div className={`pr-cards ${singles.length < list.length && singles.length % 2 ? 'is-odd' : ''}`} data-n={singles.length}>
          {list.map((p) => (p.games ? <PromoGroup key={p.id} promo={p} c={c} /> : <PromoCard key={p.id} promo={p} cta={c.t('promo.cta', p.free_players > 0 ? 'free' : 'text')} />))}
        </div>
        {c.show('promo.band') && (
          <div className="pr-more">
            <p><b>{c.t('promo.band', 'title')}</b> {c.t('promo.band')}</p>
            <Link to="/games?all=1" rel="nofollow" className="ln-btn ln-btn-ghost">{c.t('promo.band', 'button')}</Link>
          </div>
        )}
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
        : <><Loading label="" /><p role="status">מכינים לך את המשחק…</p></>}
    </div>
  );
}
