import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router';
import SiteHeader, { SiteFooter, navPages, useLanding } from './SiteHeader.jsx';
import '../styles/not-found.css';

// כתובת שלא קיימת. הרעיון מתוך המשחק: הכתובת היא "ניחוש" שיצא קפוא, על אותו סולם חום של 7-בום.
// כשעומדים על הכפתור לדף הבית הספרות מפשירות והסמן עובר לאש. השרת מחזיר לדף הזה 404 אמיתי (services/seo.js)
const BANDS = ['קפוא', 'קר', 'פושר', 'חם', 'רותח', 'אש'];

function shown(path) {
  let p = path;
  try { p = decodeURIComponent(path); } catch { /* קידוד שבור – מציגים כמו שהוא */ }
  return p.length > 40 ? `${p.slice(0, 39)}…` : p;
}

export default function NotFound() {
  const { c, ready } = useLanding();
  const { pathname } = useLocation();
  const [warm, setWarm] = useState(false);
  useEffect(() => {
    const prev = document.title;
    document.title = 'הדף לא נמצא | 7-בום';
    window.scrollTo(0, 0);
    return () => { document.title = prev; };
  }, []);
  const heat = { onPointerEnter: () => setWarm(true), onPointerLeave: () => setWarm(false), onFocus: () => setWarm(true), onBlur: () => setWarm(false) };

  return (
    <div className="ln-root" dir="rtl" lang="he">
      <a href="#main" className="ln-skip">דלג לתוכן</a>
      <SiteHeader />
      <main id="main" tabIndex={-1} className={`nf${warm ? ' is-warm' : ''}`}>
        <div className="nf-snow" aria-hidden="true">{Array.from({ length: 18 }, (_, i) => <i key={i} style={{ '--i': i, '--x': `${(i * 37 + 5) % 100}%` }} />)}</div>
        <div className="ln-wrap nf-in">
          <div className="nf-code" dir="ltr" aria-hidden="true">
            {['4', '0', '4'].map((d, i) => <span key={i} data-d={d} style={{ '--n': i }}><b>{d}</b></span>)}
          </div>
          <h1>קפוא! אין כאן דף</h1>
          <p className="nf-text">ניחשתם <bdi dir="ltr" className="nf-guess">{shown(pathname)}</bdi> והכתובת הזו לא קיימת באתר. אולי נפלה טעות בהקלדה, ואולי הדף עבר למקום אחר.</p>
          <div className="nf-scale" aria-hidden="true">
            <div className="nf-bar"><span className="nf-pin" /></div>
            <div className="nf-bands">{BANDS.map((b) => <span key={b}>{b}</span>)}</div>
          </div>
          <div className="nf-go">
            <Link to="/" className="ln-btn ln-btn-primary ln-btn-lg" {...heat}>להתחמם בדף הבית</Link>
          </div>
          {ready && (
            <nav className="nf-links" aria-label="דפים שאולי חיפשתם">
              <span>אולי חיפשתם:</span>
              {navPages(c).map((p) => <Link key={p.id} to={p.path}>{c.t(`nav.${p.id}`)}</Link>)}
              {c.show('nav.blog') && <Link to="/blog">{c.t('nav.blog')}</Link>}
            </nav>
          )}
        </div>
      </main>
      {ready && <SiteFooter c={c} />}
    </div>
  );
}
