import { useEffect } from 'react';
import { Link } from 'react-router';
import SiteHeader, { SiteFooter, useLanding } from './SiteHeader.jsx';
import { usePageMeta } from './Landing.jsx';
import TriviaGame from './TriviaGame.jsx';
import PAGE from '../../../shared/trivia-page.json';

// ‎/trivia – הטריוויה החינמית. הכותרת והטקסט שמתחת למשחק: shared/trivia-page.json (גם לשרת – services/seo.js ו-prerender.js)
export default function Trivia() {
  const { c, ready } = useLanding();
  usePageMeta(PAGE.title, PAGE.description, PAGE.path);
  useEffect(() => { window.scrollTo(0, 0); }, []);
  return (
    <div className="ln-root" dir="rtl" lang="he">
      <a href="#main" className="ln-skip">דלג לתוכן</a>
      <SiteHeader />
      <main id="main" tabIndex={-1}>
        <TriviaGame LinkTo={Link} />
        <div className="ln-wrap tv-more">
          {PAGE.sections.map((s) => (
            <section key={s.h}>
              <h2>{s.h}</h2>
              <p>{s.p}{s.link && <> <Link to={s.link.to}>{s.link.text}</Link></>}</p>
            </section>
          ))}
        </div>
      </main>
      {ready && <SiteFooter c={c} />}
    </div>
  );
}
