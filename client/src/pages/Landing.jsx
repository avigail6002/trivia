import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import Logo7Boom from '../components/Logo7Boom.jsx';
import { useAuth } from '../auth.jsx';
import '../styles/landing.css';

// דף הנחיתה הציבורי של 7-בום: הסבר קצר, הדגמה, מחירים, שאלות נפוצות והרשמה.
// המחירים נטענים מ-GET /api/public/products; אם הטעינה נכשלת – אזור המחירים מוסתר (מלבד כרטיס הניסיון).

const TRIAL_PLAYERS = 5;

const STEPS = [
  { n: '1', title: 'בונים משחק', text: 'נרשמים, כותבים שאלות משלכם או בוחרים מתוך רשימות רעיונות מוכנות, ומתאימים לקהל.' },
  { n: '2', title: 'מציגים על מסך', text: 'פותחים את מסך ההקרנה במחשב המחובר למקרן או לטלוויזיה – כולם רואים את השאלות והניקוד.' },
  { n: '3', title: 'כולם מתקשרים ומשחקים', text: 'המשתתפים מתקשרים למספר הטלפון של המשחק ועונים במקשי הטלפון. מתאים גם לטלפון כשר.' },
];

const FEATURES = [
  { title: 'בלי אפליקציה ובלי אינטרנט', text: 'המשתתפים משחקים דרך שיחת טלפון רגילה – מכל מכשיר, כולל טלפון כשר.' },
  { title: 'מסך אחד לכולם', text: 'השאלות, הרמזים והניקוד מוצגים על מסך גדול אחד, כך שכל הקהל שותף.' },
  { title: 'לכל שמחה ומפגש', text: 'שבע ברכות, בר מצווה, מפגש משפחתי, מסיבת חנוכה, ערב בכולל או בבית הספר.' },
  { title: 'ניקוד חי', text: 'טבלת המובילים מתעדכנת בזמן אמת ומוסיפה התרגשות לכל שאלה.' },
  { title: 'רשימות רעיונות לשאלות', text: 'אוסף שאלות מוכנות בנושאים שונים שאפשר להעתיק למשחק ולערוך כרצונכם.' },
  { title: 'פשוט להפעלה', text: 'הממשק בעברית מלאה, וכל אחד מבני המשפחה יכול להפעיל את המשחק בקלות.' },
];

const FAQ = [
  { q: 'האם צריך אינטרנט או סמארטפון כדי לשחק?', a: 'לא. המשתתפים משחקים בשיחת טלפון רגילה ועונים במקשי הטלפון. רק המחשב שמציג את המסך זקוק לחיבור לרשת.' },
  { q: 'כמה משתתפים יכולים לשחק?', a: `בניסיון החינמי אפשר לשחק עם עד ${TRIAL_PLAYERS} משתתפים. בחבילות בתשלום מספר המשתתפים גדל לפי החבילה שבחרתם.` },
  { q: 'האם אפשר לכתוב שאלות משלנו?', a: 'בוודאי. אפשר לכתוב שאלות חדשות, לייבא מקובץ, או להעתיק שאלות מרשימות הרעיונות ולערוך אותן.' },
  { q: 'מה צריך כדי להציג את המשחק?', a: 'מחשב עם דפדפן המחובר למקרן או לטלוויזיה. את מסך ההקרנה פותחים בלחיצה מתוך אזור הניהול.' },
  { q: 'האם המשחק מתאים לילדים?', a: 'כן. אתם בוחרים את השאלות ואת רמת הקושי, כך שאפשר להתאים את המשחק לכל גיל.' },
  { q: 'איך משלמים?', a: 'התשלום מתבצע בכרטיס אשראי דרך חברת סליקה מאובטחת. פרטי האשראי אינם נשמרים אצלנו.' },
];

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

function Pricing() {
  const [state, setState] = useState({ status: 'loading', products: [] });

  useEffect(() => {
    let alive = true;
    fetch('/api/public/products', { headers: { Accept: 'application/json' } })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((data) => {
        if (!alive) return;
        const list = (Array.isArray(data) ? data : data?.products || [])
          .filter((p) => p && p.active !== false && p.active !== 0)
          .sort((a, b) => (KIND_ORDER[a.kind] ?? 9) - (KIND_ORDER[b.kind] ?? 9) || (a.price_agorot || 0) - (b.price_agorot || 0));
        setState({ status: 'ready', products: list });
      })
      .catch(() => { if (alive) setState({ status: 'error', products: [] }); });
    return () => { alive = false; };
  }, []);

  return (
    <section className="ln-section ln-pricing" id="pricing" aria-labelledby="pricing-title">
      <h2 id="pricing-title" className="ln-h2">מחירים</h2>
      <p className="ln-lead">מתחילים בחינם, ומשדרגים רק כשצריך.</p>

      <div className="ln-price-grid" aria-live="polite" aria-busy={state.status === 'loading'}>
        <article className="ln-price-card ln-price-trial">
          <h3>ניסיון חינם</h3>
          <p className="ln-price"><span className="ln-price-num">0</span> ₪</p>
          <p className="ln-price-meta">עד {TRIAL_PLAYERS} משתתפים</p>
          <p className="ln-price-desc">מתאים להתנסות ולמשחק בחוג המשפחה המצומצם.</p>
          <Link to="/signup" className="ln-btn ln-btn-primary">להרשמה חינם</Link>
        </article>

        {state.status === 'loading' && (
          <p className="ln-price-note">טוען מחירים…</p>
        )}

        {state.status === 'ready' && state.products.map((p) => (
          <article key={p.id} className={`ln-price-card ln-price-${p.kind}`}>
            <p className="ln-price-kind">{p.kind === 'subscription' ? 'מנוי' : 'לאירוע'}</p>
            <h3>{p.name}</h3>
            <p className="ln-price">
              <span className="ln-price-num">{formatPrice(p.price_agorot)}</span> ₪
              {validityText(p) && <span className="ln-price-per"> {validityText(p)}</span>}
            </p>
            {p.max_players ? <p className="ln-price-meta">עד {p.max_players} משתתפים</p> : null}
            <Link to="/signup" className="ln-btn ln-btn-ghost">להתחלה</Link>
          </article>
        ))}
      </div>
      <p className="ln-small">המחירים כוללים מע"מ כחוק. ניתן לרכוש מתוך אזור "החשבון שלי" לאחר ההרשמה.</p>
    </section>
  );
}

export default function Landing() {
  const { account } = useAuth() || {};
  useEffect(() => {
    const prev = document.title;
    document.title = '7-בום | טריוויה משפחתית חיה שכולם משחקים מכל טלפון – גם כשר. בונים משחק בכמה דקות, מקרינים על המסך, והשמחה מתפוצצת!';
    return () => { document.title = prev; };
  }, []);

  return (
    <div className="ln-root" dir="rtl" lang="he">
      <a href="#main" className="ln-skip">דלג לתוכן</a>

      <header className="ln-header">
        <div className="ln-wrap ln-header-in">
          <Link to="/" className="ln-brand" aria-label="7-בום – דף הבית">
            <Logo7Boom height={48} animated title="7-בום" />
          </Link>
          <nav className="ln-nav" aria-label="ניווט ראשי">
            <a href="#how">איך זה עובד</a>
            <a href="#pricing">מחירים</a>
            <a href="#faq">שאלות נפוצות</a>
            {account ? (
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
            <h1 id="hero-title" className="ln-h1">כל אחד משחק מכל טלפון – גם כשר</h1>
            <p className="ln-hero-sub">
              משחק טריוויה חי ומשמח לשמחות ולמפגשים משפחתיים: השאלות על מסך אחד גדול,
              וכל המשתתפים עונים בשיחת טלפון פשוטה – בלי אפליקציה ובלי אינטרנט.
            </p>
            <div className="ln-cta">
              <Link to="/signup" className="ln-btn ln-btn-primary ln-btn-lg">התחילו בחינם</Link>
              <a href="/screen/demo" target="_blank" rel="noopener" className="ln-btn ln-btn-ghost ln-btn-lg">
                צפו בהדגמה<span className="ln-sr"> (נפתח בחלון חדש)</span>
              </a>
            </div>
            <p className="ln-hero-login">כבר רשומים? <Link to="/login">כניסה לחשבון</Link></p>
          </div>
        </section>

        <section className="ln-section" id="how" aria-labelledby="how-title">
          <div className="ln-wrap">
            <h2 id="how-title" className="ln-h2">איך זה עובד</h2>
            <ol className="ln-steps">
              {STEPS.map((s) => (
                <li key={s.n} className="ln-step">
                  <span className="ln-step-n" aria-hidden="true">{s.n}</span>
                  <h3>{s.title}</h3>
                  <p>{s.text}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="ln-section ln-section-alt" id="features" aria-labelledby="features-title">
          <div className="ln-wrap">
            <h2 id="features-title" className="ln-h2">למה 7-בום?</h2>
            <ul className="ln-features">
              {FEATURES.map((f) => (
                <li key={f.title} className="ln-feature">
                  <h3>{f.title}</h3>
                  <p>{f.text}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <div className="ln-wrap">
          <Pricing />
        </div>

        <section className="ln-section ln-section-alt" id="faq" aria-labelledby="faq-title">
          <div className="ln-wrap">
            <h2 id="faq-title" className="ln-h2">שאלות נפוצות</h2>
            <div className="ln-faq">
              {FAQ.map((item) => (
                <details key={item.q} className="ln-faq-item">
                  <summary>{item.q}</summary>
                  <p>{item.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section className="ln-section ln-final" aria-labelledby="final-title">
          <div className="ln-wrap">
            <h2 id="final-title" className="ln-h2">מוכנים לשמחה הבאה?</h2>
            <p className="ln-lead">נרשמים בחינם, בונים משחק בכמה דקות, ומשמחים את כל המשפחה.</p>
            <div className="ln-cta">
              <Link to="/signup" className="ln-btn ln-btn-primary ln-btn-lg">להרשמה</Link>
              <Link to="/login" className="ln-btn ln-btn-ghost ln-btn-lg">כניסה</Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="ln-footer">
        <div className="ln-wrap ln-footer-in">
          <Logo7Boom height={36} title="7-בום" />
          <nav className="ln-footer-nav" aria-label="מסמכים">
            <Link to="/terms">תנאי שימוש</Link>
            <Link to="/privacy">מדיניות פרטיות</Link>
            <Link to="/accessibility">הצהרת נגישות</Link>
          </nav>
          <p className="ln-copy">© {new Date().getFullYear()} 7-בום. כל הזכויות שמורות.</p>
        </div>
      </footer>
    </div>
  );
}
