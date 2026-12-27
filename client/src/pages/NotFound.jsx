import { useEffect } from 'react';
import { Link } from 'react-router';
import SiteHeader, { SiteFooter, navPages, useLanding } from './SiteHeader.jsx';
import '../styles/not-found.css';

// כתובת שלא קיימת: 404 מקרח, משפט אחד וקישורים. השרת מחזיר לדף הזה 404 אמיתי (services/seo.js)
export default function NotFound() {
  const { c, ready } = useLanding();
  useEffect(() => {
    const prev = document.title;
    document.title = 'הדף לא נמצא | 7-בום';
    window.scrollTo(0, 0);
    return () => { document.title = prev; };
  }, []);

  return (
    <div className="ln-root" dir="rtl" lang="he">
      <a href="#main" className="ln-skip">דלג לתוכן</a>
      <SiteHeader />
      <main id="main" tabIndex={-1} className="nf">
        <div className="nf-snow" aria-hidden="true">{Array.from({ length: 18 }, (_, i) => <i key={i} style={{ '--i': i, '--x': `${(i * 37 + 5) % 100}%` }} />)}</div>
        <div className="ln-wrap nf-in">
          <div className="nf-code" dir="ltr" aria-hidden="true">
            {['4', '0', '4'].map((d, i) => <span key={i} style={{ '--n': i }}><b>{d}</b></span>)}
          </div>
          <h1>אין כזה דף</h1>
          <div className="nf-go">
            <Link to="/" className="ln-btn ln-btn-primary ln-btn-lg">לדף הבית</Link>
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
