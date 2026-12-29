import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router';
import Logo7Boom from '../components/Logo7Boom.jsx';
import { usePublicData } from '../boot.js';
import { PAGES } from './landingContent.js';
import ReelShowcase from './ReelShowcase.jsx';
import { MailIcon, Questions, UniqueStrip } from './LandingQuestions.jsx';
import { startLandingMotion } from './landingMotion.js';
import NotFound from './NotFound.jsx';
import PublicContact from './PublicContact.jsx';
import { PromoHero, PromoPage, PromoBand, usePromoHero } from './Promo.jsx';
import SiteHeader, { SiteFooter, useLanding } from './SiteHeader.jsx';
import { TRANSFER_STEPS } from '../components/TransferRequest.jsx';
import '../styles/landing.css';

// האתר הציבורי של 7-בום, מפוצל לדפים – כך שלכל נושא יש בגוגל כתובת, כותרת ותיאור משלו:
//   /              – פתיחה (עם הדמיית המסך – ReelShowcase), השאלות המיוחדות בקצרה (UniqueStrip), "למה 7-בום", קישורים לדפים, וסיום
//   /how-it-works  – איך זה עובד
//   /boom          – השאלות המיוחדות: בום, שדה מוקשים, אש נגד קרח, ניחוש מילה – עם הדגמה מהמסך לכל אחת (LandingQuestions)
//   /ready-games   – המשחקים המוכנים שמפורסמים, עם שאלת טעימה (PromoPage). בדף הבית – שורה עם כפתור (PromoBand)
//   /pricing       – מחירים (רק כשהחבילות מוצגות)
//   /faq           – שאלות נפוצות
//   /contact       – צור קשר בלי להתחבר (PublicContact). בלי כרטיס בדף הבית ובלי הסיום – בתפריט ובתחתית בלבד
// כל דף נפרד = אזור אחד (הכותרת שלו היא ה-H1 של הדף) + הסיום. אזור שמוסתר בעורך – הדף שלו יורד (404).
// הכותרת והתיאור של כל דף כבר בתוך ה-HTML מהשרת (services/seo.js); כאן הם מתעדכנים במעבר בין הדפים.
// כל הטקסטים וההצגה נערכים מאזור הניהול (ניהול מערכת ← דף הנחיתה) – GET /api/public/landing.
// דף המחירים (וגם הקישור אליו) מוצג לפי ההגדרה "להציג את החבילות בדף הנחיתה" בעורך – בלי קשר לניסיון החינמי;
// רק כרטיס הניסיון שבתוכו תלוי בניסיון. המחירים עצמם – GET /api/public/products.
// לחיצה על חבילה מובילה ל"החשבון שלי" עם ?buy= / ?request= – מי שלא מחובר עובר קודם לכניסה (RequireAuth) וחוזר ישר לרכישה

export const LANDING_PAGES = PAGES;

function formatPrice(agorot) {
  const shekels = (Number(agorot) || 0) / 100;
  return shekels.toLocaleString('he-IL', { minimumFractionDigits: Number.isInteger(shekels) ? 0 : 2, maximumFractionDigits: 2 });
}

function validityText(p) {
  if (p.kind === 'subscription' && p.period_days) {
    if (p.period_days === 30 || p.period_days === 31) return 'לחודש';
    if (p.period_days === 365) return 'לשנה';
    return `ל־${p.period_days} ימים`;
  }
  if (p.kind === 'event' && p.valid_hours) {
    if (p.valid_hours % 24 === 0) {
      const days = p.valid_hours / 24;
      return days === 1 ? 'למשך יממה' : `למשך ${days} ימים`;
    }
    return `למשך ${p.valid_hours} שעות`;
  }
  return '';
}

const KIND_ORDER = { event: 0, subscription: 1 };

// הכותרת, התיאור והכתובת הקנונית של הדף – במעבר בין דפים בתוך האתר (בטעינה הם כבר בתוך ה-HTML)
export function usePageMeta(title, description, path) {
  useEffect(() => {
    if (!title) return undefined;
    const desc = document.querySelector('meta[name="description"]');
    let canon = document.querySelector('link[rel="canonical"]');
    const created = !canon;
    const prev = { title: document.title, desc: desc?.getAttribute('content'), canon: canon?.getAttribute('href') };
    if (created) {
      canon = document.createElement('link');
      canon.rel = 'canonical';
      document.head.appendChild(canon);
    }
    document.title = title;
    if (desc && description) desc.setAttribute('content', description);
    canon.setAttribute('href', new URL(path, prev.canon || window.location.origin).href);
    return () => {
      document.title = prev.title;
      if (desc && prev.desc != null) desc.setAttribute('content', prev.desc);
      if (created) canon.remove(); else canon.setAttribute('href', prev.canon);
    };
  }, [title, description, path]);
}

// פריסת כרטיסי "למה 7-בום": מספר העמודות לפי מספר הכרטיסים, כך שאין שורה "שבורה"
// (6 → 3+3, 4 → 4 בשורה, 5 → 3+2 ממורכז). rem – כמה כרטיסים בשורה האחרונה (ממורכזים ב-CSS)
function featureGrid(n) {
  const cols = n <= 2 ? n : n % 4 === 0 && n % 3 !== 0 ? 4 : 3;
  return { cols, rem: n % cols, odd: n % 2 === 1 && n > 1 };
}

// חבילה בתשלום בהעברה: "בחירה בחבילה" מוביל לבקשה בדף "החשבון שלי" (דרך הכניסה, אם צריך), ו"איך זה עובד?" נפתח בכרטיס
function TransferCta({ c, product, label }) {
  const to = `/account?request=${product.id}`;
  return (
    <>
      <p className="ln-transfer-note">{c.t('pricing.transfer', 'note')}</p>
      <details className="ln-transfer">
        <summary>{c.t('pricing.transfer', 'how')}</summary>
        <ol>
          {TRANSFER_STEPS.map((s) => <li key={s.title}><b>{s.title}</b> – {s.text}</li>)}
        </ol>
      </details>
      <Link to={to} rel="nofollow" className="ln-btn ln-btn-soft" aria-label={`${label}: ${product.name}`}>{label}</Link>
    </>
  );
}

// ---------- דף הבית ----------

function Hero({ c }) {
  const promo = usePromoHero(c);   // המשחק של העונה – לצד הכותרת במחשב, ומתחת לכפתורים בנייד
  return (
    <section className={`ln-hero ${promo ? 'has-now' : ''}`} aria-labelledby="hero-title">
      <div className="ln-wrap ln-hero-in">
        <div className="ln-hero-main">
          <div className="ln-hero-logo" aria-hidden="true">
            <Logo7Boom height={140} animated="once" title="" />
          </div>
          <h1 id="hero-title" className="ln-h1">{withIcons(c.t('hero.title'))}</h1>
          {c.show('hero.sub') && <p className="ln-hero-sub">{c.t('hero.sub')}</p>}
          <div className="ln-cta">
            {c.show('hero.cta') && <Link to="/signup" className="ln-btn ln-btn-primary ln-btn-lg">{c.t('hero.cta')}</Link>}
            {c.show('hero.demo') && (
              <a href="/screen/demo" target="_blank" rel="noopener" className="ln-btn ln-btn-ghost ln-btn-lg">
                {c.t('hero.demo')}<span className="ln-sr"> (נפתח בחלון חדש)</span>
              </a>
            )}
          </div>
          {c.show('hero.login') && <p className="ln-hero-login">{c.t('hero.login')} <Link to="/login">{c.t('hero.login', 'link')}</Link></p>}
        </div>
        {promo && <PromoHero c={c} promo={promo} />}
        {c.show('hero.reel') && <ReelShowcase title={c.t('hero.reel')} text={(field) => c.t('hero.reel', field)} />}
      </div>
    </section>
  );
}

function Features({ c }) {
  const features = c.items('features');
  if (!c.section('features') || !features.length) return null;
  const grid = featureGrid(features.length);
  return (
    <section className="ln-section ln-section-alt" id="features" aria-labelledby="features-title">
      <div className="ln-wrap">
        <h2 id="features-title" className="ln-h2">{c.t('features.title')}</h2>
        <ul className="ln-features" data-cols={grid.cols} data-rem={grid.rem} data-odd={grid.odd || undefined}>
          {features.map((key) => (
            <li key={key} className="ln-feature" data-tone={c.tone(key) || undefined}>
              <h3>{c.t(key, 'title')}</h3>
              <p>{c.t(key, 'text')}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

// כרטיס לכל דף נפרד: הכותרת – הטקסט של הקישור בתפריט העליון, והטקסט – התיאור של הדף (אותו תיאור שגוגל מציג)
function Explore({ c }) {
  const pages = PAGES.filter((p) => p.explore && c.pageShown(p.id));
  if (!c.section('explore') || !pages.length) return null;
  return (
    <section className="ln-section" id="more" aria-labelledby="more-title">
      <div className="ln-wrap">
        <h2 id="more-title" className="ln-h2">{c.t('explore.title')}</h2>
        <ul className="ln-explore">
          {pages.map((p) => (
            <li key={p.id}>
              <Link to={p.path} className="ln-explore-card">
                <h3>{c.t(`nav.${p.id}`)}</h3>
                <p>{c.t(`meta.${p.id}`, 'description')}</p>
                <span className="ln-explore-go" aria-hidden="true">←</span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

// מהבלוג: שלושת המאמרים החדשים (קישורים פנימיים מדף הבית; אותו בלוק גם בתוכן שהשרת מכניס לדף – services/prerender.js)
function BlogTeaser({ c, onCount }) {
  const data = usePublicData('blog', '/api/public/blog');
  const latest = (data?.posts || []).slice(0, 3);
  useEffect(() => { onCount(latest.length); }, [latest.length, onCount]);
  if (!c.show('nav.blog') || !latest.length) return null;
  return (
    <section className="ln-section" id="blog-teaser" aria-labelledby="blog-teaser-title">
      <div className="ln-wrap">
        <h2 id="blog-teaser-title" className="ln-h2">מהבלוג</h2>
        <ul className="ln-explore">
          {latest.map((a) => (
            <li key={a.slug}>
              <Link to={`/blog/${a.slug}`} className="ln-explore-card">
                <h3>{a.title}</h3>
                <p>{a.excerpt}</p>
                <span className="ln-explore-go" aria-hidden="true">←</span>
              </Link>
            </li>
          ))}
        </ul>
        <p className="ln-blog-more"><Link to="/blog">לכל המאמרים בבלוג</Link></p>
      </div>
    </section>
  );
}

// ---------- הדפים הנפרדים: כותרת האזור היא ה-H1 של הדף, וכל פריט – H2 ----------

function How({ c }) {
  const steps = c.items('how');
  return (
    <section className="ln-section" id="how" aria-labelledby="how-title">
      <div className="ln-wrap">
        <h1 id="how-title" className="ln-h2 ln-page-title">{c.t('how.title')}</h1>
        {c.show('how.lead') && <p className="ln-lead">{c.t('how.lead')}</p>}
        <ol className="ln-steps">
          {steps.map((key, i) => (
            <li key={key} className="ln-step">
              <span className="ln-step-n" aria-hidden="true">{i + 1}</span>
              <h2>{c.t(key, 'title')}</h2>
              <p>{c.t(key, 'text')}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

// סמל "משתתפים" בכרטיס המחיר
const PeopleIcon = () => (
  <svg className="ln-price-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <circle cx="9" cy="8" r="3.4" />
    <path d="M2.5 19.5c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6z" />
    <circle cx="16.8" cy="9.2" r="2.7" />
    <path d="M15.2 14.1c.5-.1 1-.15 1.6-.15 3 0 5.2 2 5.2 4.8v.75h-4.5c-.1-2.2-.9-4-2.3-5.4z" />
  </svg>
);

// הכותרת של כרטיס מחיר: תג צבעוני עם מספר המשתתפים – ומתחת שם החבילה.
// כך ברור מיד בשביל כמה אנשים כל חבילה (גם כשהשם הוא רק "אירוע קטן"), והתג נראה אחרת לגמרי מהמחיר שמתחתיו
function PriceHead({ players, name }) {
  return (
    <h2 className="ln-price-head">
      <span className="ln-price-players">
        <PeopleIcon />
        <span>{String(players).split(/(\d[\d,]*)/).map((part, i) => (i % 2 ? <b key={i}>{part}</b> : part))}</span>
      </span>
      {name && <span className="ln-price-name">{name}</span>}
    </h2>
  );
}

// פריסת כרטיסי המחירים: כמה בשורה לפי מספר הכרטיסים, כך שאין כרטיס בודד בשורה (5 → 3+2 ממורכז, 4 → ארבעה בשורה)
const priceCols = (n) => (n <= 4 ? Math.max(n, 1) : [5, 6, 9].includes(n) ? 3 : 4);

function Pricing({ c, trial, freeGames = [], trialGame = null }) {
  // undefined – בטעינה; null – הטעינה נכשלה (מוצג רק כרטיס הניסיון, אם יש)
  const data = usePublicData('products', '/api/public/products');
  const state = useMemo(() => {
    if (data === undefined) return { status: 'loading', products: [] };
    if (data === null) return { status: 'error', products: [] };
    const list = [...(Array.isArray(data) ? data : data.products || [])]
      .sort((a, b) => (KIND_ORDER[a.kind] ?? 9) - (KIND_ORDER[b.kind] ?? 9) || (a.price_agorot || 0) - (b.price_agorot || 0));
    return { status: 'ready', products: list };
  }, [data]);
  // כפתור זהב אחד בכל הדף: ההתנסות בחינם, ואם אין – המשחק החינמי הראשון. כל השאר בקו דק (ln-btn-soft)
  const gold = trial > 0 && c.show('pricing.trial') ? 'trial' : freeGames[0] && `g${freeGames[0].id}`;

  return (
    <div className="ln-wrap">
      <section className="ln-section ln-pricing" id="pricing" aria-labelledby="pricing-title">
        <h1 id="pricing-title" className="ln-h2 ln-page-title">{c.t('pricing.title')}</h1>
        {c.show('pricing.lead') && <p className="ln-lead">{c.t('pricing.lead')}</p>}

        <div className="ln-price-grid" aria-live="polite" aria-busy={state.status === 'loading'}
          style={{ '--cols': priceCols((trial > 0 && c.show('pricing.trial') ? 1 : 0) + freeGames.length + state.products.length) }}>
          {trial > 0 && c.show('pricing.trial') && (
            <article className="ln-price-card ln-price-trial">
              <PriceHead players={c.t('pricing.trial', 'meta')} name={c.t('pricing.trial', 'title')} />
              <p className="ln-price"><span className="ln-price-num">0</span> ₪</p>
              <p className="ln-price-desc">{c.t('pricing.trial', 'text')}</p>
              <Link to={trialGame ? `/take/${trialGame}` : '/signup'} rel={trialGame ? 'nofollow' : undefined} className="ln-btn ln-btn-primary">{c.t('pricing.trial', 'cta')}</Link>
            </article>
          )}

          {freeGames.map((g) => (
            <article key={`g${g.id}`} className="ln-price-card ln-price-trial">
              <PriceHead players={g.players} name={g.title} />
              <p className="ln-price"><span className="ln-price-num">0</span> ₪</p>
              {g.text && <p className="ln-price-desc">{g.text}</p>}
              <Link to={`/take/${g.id}`} rel="nofollow" className={`ln-btn ${gold === `g${g.id}` ? 'ln-btn-primary' : 'ln-btn-soft'}`}>{g.cta || 'לשחק בחינם'}</Link>
            </article>
          ))}

          {state.status === 'loading' && <p className="ln-price-note">טוען מחירים…</p>}

          {state.status === 'ready' && state.products.map((p) => (
            <article key={p.id} className={`ln-price-card ln-price-${p.kind}`}>
              {p.max_players
                ? <PriceHead players={c.t('pricing.cta', 'players').replaceAll('{players}', String(p.max_players))} name={p.name} />
                : <h2 className="ln-price-head">{p.name}</h2>}
              <p className="ln-price">
                <span className="ln-price-num">{formatPrice(p.price_agorot)}</span> ₪
                {validityText(p) && <span className="ln-price-per"> {validityText(p)}</span>}
              </p>
              {p.description && <p className="ln-price-desc">{p.description}</p>}
              {p.coupon_only
                ? <TransferCta c={c} product={p} label={c.t('pricing.cta')} />
                : <Link to={`/account?buy=${p.id}`} rel="nofollow" className="ln-btn ln-btn-soft" aria-label={`${c.t('pricing.cta')}: ${p.name}`}>{c.t('pricing.cta')}</Link>}
            </article>
          ))}
        </div>
        {c.show('pricing.org') && (
          <p className="ln-price-org">
            <span>{c.t('pricing.org').replace(/ –$/, '\u00a0–')} {c.t('pricing.org', 'after')}</span>
            <Link to="/contact?topic=org" className="ln-org-link"><MailIcon />{c.t('pricing.org', 'link')}</Link>
          </p>
        )}
        {c.show('pricing.note') && <p className="ln-small">{c.t('pricing.note')}</p>}
      </section>
    </div>
  );
}

// שאלה נפוצה: נפתחת ונסגרת בהחלקה רכה (גובה + שקיפות). כפתור עם aria-expanded – נגיש למקלדת ולקורא מסך.
// התשובה נמצאת בדף גם כשהיא סגורה – גם גוגל קורא אותה
function FaqItem({ q, a }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className={`ln-faq-item ${open ? 'is-open' : ''}`}>
      <h2 className="ln-faq-q">
        <button type="button" aria-expanded={open} aria-controls={`${id}-a`} id={`${id}-q`} onClick={() => setOpen((o) => !o)}>
          <span>{q}</span>
          <span className="ln-faq-icon" aria-hidden="true" />
        </button>
      </h2>
      <div className="ln-faq-a" id={`${id}-a`} role="region" aria-labelledby={`${id}-q`} inert={!open}>
        <div className="ln-faq-a-in"><p>{a}</p></div>
      </div>
    </div>
  );
}

function Faq({ c }) {
  const faq = c.items('faq', 'q');
  return (
    <section className="ln-section ln-section-alt" id="faq" aria-labelledby="faq-title">
      <div className="ln-wrap">
        <h1 id="faq-title" className="ln-h2 ln-page-title">{c.t('faq.title')}</h1>
        <div className="ln-faq">
          {faq.map((key) => <FaqItem key={key} q={c.t(key, 'q')} a={c.t(key, 'a')} />)}
        </div>
      </div>
    </section>
  );
}

// ---------- בסוף כל דף ----------

function Final({ c }) {
  if (!c.section('final')) return null;
  return (
    <section className="ln-section ln-final" aria-labelledby="final-title">
      <div className="ln-wrap">
        <h2 id="final-title" className="ln-h2">{c.t('final.title')}</h2>
        {c.show('final.lead') && <p className="ln-lead">{c.t('final.lead')}</p>}
        <div className="ln-cta">
          {c.show('final.signup') && <Link to="/signup" className="ln-btn ln-btn-primary ln-btn-lg">{c.t('final.signup')}</Link>}
          {c.show('final.login') && <Link to="/login" className="ln-btn ln-btn-ghost ln-btn-lg">{c.t('final.login')}</Link>}
        </div>
      </div>
    </section>
  );
}

const PAGE_BODY = { how: How, boom: Questions, promo: PromoPage, pricing: Pricing, faq: Faq, contact: PublicContact };

// page – המזהה של דף נפרד (how / boom / pricing / faq / contact); בלי – דף הבית
// הכותרת צבועה בהדרגה, ואייקון בתוכה צריך להישאר בצבעים שלו
const withIcons = (text) => String(text).split(/(\p{Extended_Pictographic}\ufe0f?)/u).map((part, i) => (i % 2 ? <span key={i} className="ln-h1-icon">{part}</span> : part));

export default function Landing({ page = null }) {
  const { c, ready, trial, freeGames, trialGame } = useLanding();
  const { hash } = useLocation();
  const path = page ? PAGES.find((p) => p.id === page)?.path || '/' : '/';
  const metaKey = page ? `meta.${page}` : 'meta';

  usePageMeta(ready ? c.t(metaKey, 'title') : '', ready ? c.t(metaKey, 'description') : '', path);

  // מעבר לדף אחר – מתחילת הדף (אלא אם הכתובת מפנה למקום מסוים בו)
  useEffect(() => { if (!window.location.hash) window.scrollTo(0, 0); }, [page]);

  // דף הבית: האלמנטים נכנסים תוך כדי גלילה (landingMotion.js). מתחיל מחדש כשהבלוג נטען
  const root = useRef(null);
  const [blogCount, setBlogCount] = useState(0);
  useEffect(() => {
    if (page || !ready) return undefined;
    try { return startLandingMotion(root.current); } catch (err) { console.error('landing motion', err); return undefined; }   // תנועה בלבד – תקלה בה לא מפילה את הדף
  }, [page, ready, blogCount]);

  // התוכן עוד בדרך (קורה רק כשהוא לא הגיע בתוך הדף) – רקע הדף בלבד, בלי טקסט שיתחלף
  if (!ready) return <div className="ln-root" dir="rtl" lang="he" />;

  // דף שהאזור שלו מוסתר – לא קיים (גם השרת מחזיר לו 404)
  if (page && !c.pageShown(page)) return <NotFound />;
  // קישורים ישנים לאזור בדף האחד (‎/#faq, ‎/#pricing…) – לדף שלו
  const moved = !page && hash && PAGES.find((p) => `#${p.id}` === hash && c.pageShown(p.id));
  if (moved) return <Navigate to={moved.path} replace />;

  const Body = page ? PAGE_BODY[page] : null;

  return (
    <div className="ln-root" dir="rtl" lang="he" ref={root}>
      <a href="#main" className="ln-skip">דלג לתוכן</a>

      <SiteHeader />

      <main id="main" tabIndex={-1}>
        {Body ? <Body c={c} trial={trial} freeGames={freeGames} trialGame={trialGame} /> : (<>
          <Hero c={c} />
          <PromoBand c={c} />
          <UniqueStrip c={c} />
          <Features c={c} />
          <Explore c={c} />
          <BlogTeaser c={c} onCount={setBlogCount} />
        </>)}
        {page !== 'contact' && <Final c={c} />}
      </main>

      <SiteFooter c={c} />
    </div>
  );
}
