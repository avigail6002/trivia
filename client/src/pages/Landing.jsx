import { useEffect, useId, useMemo, useState } from 'react';
import { Link } from 'react-router';
import Logo7Boom from '../components/Logo7Boom.jsx';
import { useAuth } from '../auth.jsx';
import { usePublicData } from '../boot.js';
import { makeContent } from './landingContent.js';
import BoomShowcase from './BoomShowcase.jsx';
import { TRANSFER_STEPS } from '../components/TransferRequest.jsx';
import '../styles/landing.css';

// דף הנחיתה הציבורי של 7-בום: הסבר קצר, הדגמה, מחירים, שאלות נפוצות והרשמה.
// כל הטקסטים וההצגה של כל אזור נערכים מאזור הניהול (ניהול מערכת ← דף הנחיתה) – GET /api/public/landing.
// אזור החבילות (וגם הקישור אליו) מוצג לפי ההגדרה "להציג את החבילות בדף הנחיתה" בעורך – בלי קשר לניסיון החינמי;
// רק כרטיס הניסיון שבתוכו תלוי בניסיון. המחירים עצמם – GET /api/public/products.
// לחיצה על חבילה מובילה ל"החשבון שלי" עם ?buy= / ?request= – מי שלא מחובר עובר קודם לכניסה (RequireAuth) וחוזר ישר לרכישה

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

// התוכן מהשרת – בדרך כלל כבר בתוך הדף (client/src/boot.js). ready=false רק כשהוא עוד בדרך:
// אז לא מציגים טקסט בכלל, כדי שברירות המחדל לא יהבהבו לפני הטקסט הערוך.
// אם הטעינה נכשלה (data=null) – ברירות המחדל, בלי אזור החבילות (שתלוי בהגדרה מהשרת)
function useLanding() {
  const data = usePublicData('landing', '/api/public/landing');
  const c = useMemo(() => makeContent(data?.content, data?.trial_players || 0), [data]);
  const pricing = Boolean(data) && (data.show_pricing ?? c.section('pricing'));
  return { c, ready: data !== undefined, trial: data?.trial_players || 0, pricing };
}

// פריסת כרטיסי "למה 7-בום": מספר העמודות לפי מספר הכרטיסים, כך שאין שורה "שבורה"
// (6 → 3+3, 4 → 4 בשורה, 5 → 3+2 ממורכז). rem – כמה כרטיסים בשורה האחרונה (ממורכזים ב-CSS)
function featureGrid(n) {
  const cols = n <= 2 ? n : n % 4 === 0 && n % 3 !== 0 ? 4 : 3;
  return { cols, rem: n % cols, odd: n % 2 === 1 && n > 1 };
}

// חבילה בתשלום בהעברה: "בחירה בחבילה" מוביל לבקשה בדף "החשבון שלי" (דרך הכניסה, אם צריך), ו"איך זה עובד?" נפתח בכרטיס
function TransferCta({ product, label }) {
  const to = `/admin/account?request=${product.id}`;
  return (
    <>
      <p className="ln-transfer-note">🏦 תשלום בהעברה בנקאית</p>
      <details className="ln-transfer">
        <summary>איך זה עובד?</summary>
        <ol>
          {TRANSFER_STEPS.map((s) => <li key={s.title}><b>{s.title}</b> – {s.text}</li>)}
        </ol>
      </details>
      <Link to={to} className="ln-btn ln-btn-primary">{label}</Link>
    </>
  );
}

function Pricing({ c, trial }) {
  // undefined – בטעינה; null – הטעינה נכשלה (מוצג רק כרטיס הניסיון, אם יש)
  const data = usePublicData('products', '/api/public/products');
  const state = useMemo(() => {
    if (data === undefined) return { status: 'loading', products: [] };
    if (data === null) return { status: 'error', products: [] };
    const list = [...(Array.isArray(data) ? data : data.products || [])]
      .sort((a, b) => (KIND_ORDER[a.kind] ?? 9) - (KIND_ORDER[b.kind] ?? 9) || (a.price_agorot || 0) - (b.price_agorot || 0));
    return { status: 'ready', products: list };
  }, [data]);

  return (
    <section className="ln-section ln-pricing" id="pricing" aria-labelledby="pricing-title">
      <h2 id="pricing-title" className="ln-h2">{c.t('pricing.title')}</h2>
      {c.show('pricing.lead') && <p className="ln-lead">{c.t('pricing.lead')}</p>}

      <div className="ln-price-grid" aria-live="polite" aria-busy={state.status === 'loading'}>
        {trial > 0 && c.show('pricing.trial') && (
          <article className="ln-price-card ln-price-trial">
            <h3>{c.t('pricing.trial', 'title')}</h3>
            <p className="ln-price"><span className="ln-price-num">0</span> ₪</p>
            <p className="ln-price-meta">{c.t('pricing.trial', 'meta')}</p>
            <p className="ln-price-desc">{c.t('pricing.trial', 'text')}</p>
            <Link to="/signup" className="ln-btn ln-btn-primary">{c.t('pricing.trial', 'cta')}</Link>
          </article>
        )}

        {state.status === 'loading' && <p className="ln-price-note">טוען מחירים…</p>}

        {state.status === 'ready' && state.products.map((p) => (
          <article key={p.id} className={`ln-price-card ln-price-${p.kind}`}>
            <p className="ln-price-kind">{p.kind === 'subscription' ? 'מנוי' : 'לאירוע'}</p>
            <h3>{p.name}</h3>
            <p className="ln-price">
              <span className="ln-price-num">{formatPrice(p.price_agorot)}</span> ₪
              {validityText(p) && <span className="ln-price-per"> {validityText(p)}</span>}
            </p>
            {p.max_players ? <p className="ln-price-meta">עד {p.max_players} משתתפים</p> : null}
            {p.coupon_only
              ? <TransferCta product={p} label={c.t('pricing.cta')} />
              : <Link to={`/admin/account?buy=${p.id}`} className="ln-btn ln-btn-ghost">{c.t('pricing.cta')}</Link>}
          </article>
        ))}
      </div>
      {c.show('pricing.note') && <p className="ln-small">{c.t('pricing.note')}</p>}
    </section>
  );
}

// שאלה נפוצה: נפתחת ונסגרת בהחלקה רכה (גובה + שקיפות). כפתור עם aria-expanded – נגיש למקלדת ולקורא מסך
function FaqItem({ q, a }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className={`ln-faq-item ${open ? 'is-open' : ''}`}>
      <h3 className="ln-faq-q">
        <button type="button" aria-expanded={open} aria-controls={`${id}-a`} id={`${id}-q`} onClick={() => setOpen((o) => !o)}>
          <span>{q}</span>
          <span className="ln-faq-icon" aria-hidden="true" />
        </button>
      </h3>
      <div className="ln-faq-a" id={`${id}-a`} role="region" aria-labelledby={`${id}-q`} inert={!open}>
        <div className="ln-faq-a-in"><p>{a}</p></div>
      </div>
    </div>
  );
}

export default function Landing() {
  const { account, ready: authReady } = useAuth() || {};
  const { c, ready, trial, pricing: showPricing } = useLanding();

  useEffect(() => {
    if (!ready) return undefined;
    const prev = document.title;
    document.title = c.t('meta', 'title');
    return () => { document.title = prev; };
  }, [c, ready]);

  // התוכן עוד בדרך (קורה רק כשהוא לא הגיע בתוך הדף) – רקע הדף בלבד, בלי טקסט שיתחלף
  if (!ready) return <div className="ln-root" dir="rtl" lang="he" />;

  const steps = c.items('how');
  const boomPoints = c.items('boom');
  const features = c.items('features');
  const grid = featureGrid(features.length);
  const faq = c.items('faq', 'q');

  return (
    <div className="ln-root" dir="rtl" lang="he">
      <a href="#main" className="ln-skip">דלג לתוכן</a>

      <header className="ln-header">
        <div className="ln-wrap ln-header-in">
          <Link to="/" className="ln-brand" aria-label="7-בום – דף הבית">
            <Logo7Boom height={48} animated title="7-בום" />
          </Link>
          <nav className="ln-nav" aria-label="ניווט ראשי">
            {c.section('how') && c.show('nav.how') && <a href="#how">{c.t('nav.how')}</a>}
            {c.section('boom') && c.show('nav.boom') && <a href="#boom">{c.t('nav.boom')}</a>}
            {showPricing && c.show('nav.pricing') && <a href="#pricing">{c.t('nav.pricing')}</a>}
            {c.section('faq') && c.show('nav.faq') && faq.length > 0 && <a href="#faq">{c.t('nav.faq')}</a>}
            {/* מצב הכניסה עוד לא ידוע (קורה רק כשהוא לא הגיע בתוך הדף) – בלי כפתורים, כדי שלא יתחלפו */}
            {!authReady ? null : account ? (
              <Link to="/admin" className="ln-btn ln-btn-primary ln-btn-sm">לאזור שלי</Link>
            ) : (<>
              <Link to="/login" className="ln-nav-login">כניסה</Link>
              <Link to="/signup" className="ln-btn ln-btn-primary ln-btn-sm">הרשמה</Link>
            </>)}
          </nav>
        </div>
      </header>

      <main id="main" tabIndex={-1}>
        <section className="ln-hero" aria-labelledby="hero-title">
          <div className="ln-wrap ln-hero-in">
            <div className="ln-hero-logo" aria-hidden="true">
              <Logo7Boom height={140} animated title="" />
            </div>
            <h1 id="hero-title" className="ln-h1">{c.t('hero.title')}</h1>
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
        </section>

        {c.section('how') && steps.length > 0 && (
          <section className="ln-section" id="how" aria-labelledby="how-title">
            <div className="ln-wrap">
              <h2 id="how-title" className="ln-h2">{c.t('how.title')}</h2>
              <ol className="ln-steps">
                {steps.map((key, i) => (
                  <li key={key} className="ln-step">
                    <span className="ln-step-n" aria-hidden="true">{i + 1}</span>
                    <h3>{c.t(key, 'title')}</h3>
                    <p>{c.t(key, 'text')}</p>
                  </li>
                ))}
              </ol>
            </div>
          </section>
        )}

        {c.section('boom') && (
          <section className="ln-section ln-boom" id="boom" aria-labelledby="boom-title">
            <div className="ln-wrap ln-boom-in">
              <div className="ln-boom-text">
                <h2 id="boom-title" className="ln-h2">{c.t('boom.title')}</h2>
                {c.show('boom.lead') && <p className="ln-lead">{c.t('boom.lead')}</p>}
                {boomPoints.length > 0 && (
                  <ol className="ln-boom-points">
                    {boomPoints.map((key) => (
                      <li key={key}>
                        <h3>{c.t(key, 'title')}</h3>
                        <p>{c.t(key, 'text')}</p>
                      </li>
                    ))}
                  </ol>
                )}
              </div>
              {c.show('boom.demo') && (
                <BoomShowcase names={[c.t('boom.demo', 'p1'), c.t('boom.demo', 'p2')]} caption={c.t('boom.demo', 'caption')} />
              )}
            </div>
          </section>
        )}

        {c.section('features') && features.length > 0 && (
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
        )}

        {showPricing && (
          <div className="ln-wrap">
            <Pricing c={c} trial={trial} />
          </div>
        )}

        {c.section('faq') && faq.length > 0 && (
          <section className="ln-section ln-section-alt" id="faq" aria-labelledby="faq-title">
            <div className="ln-wrap">
              <h2 id="faq-title" className="ln-h2">{c.t('faq.title')}</h2>
              <div className="ln-faq">
                {faq.map((key) => <FaqItem key={key} q={c.t(key, 'q')} a={c.t(key, 'a')} />)}
              </div>
            </div>
          </section>
        )}

        {c.section('final') && (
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
        )}
      </main>

      <footer className="ln-footer">
        <div className="ln-wrap ln-footer-in">
          <Logo7Boom height={36} title="7-בום" />
          <nav className="ln-footer-nav" aria-label="מסמכים">
            <Link to="/terms">תנאי שימוש</Link>
            <Link to="/privacy">מדיניות פרטיות</Link>
            {/* <Link to="/accessibility">הצהרת נגישות</Link> */}
          </nav>
          <p className="ln-copy">© {new Date().getFullYear()} 7-בום. כל הזכויות שמורות.</p>
        </div>
      </footer>
    </div>
  );
}
