import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import Logo7Boom from '../components/Logo7Boom.jsx';
import DEF from '../../../shared/legal-content.json';
import '../styles/landing.css';

// מסמכים משפטיים: תנאי שימוש, מדיניות פרטיות, הצהרת נגישות.
// התוכן נערך בניהול ← מסמכים משפטיים (ברירות המחדל ב-shared/legal-content.json). עד שהשרת עונה – ברירת המחדל

const PATHS = { terms: '/terms', privacy: '/privacy', accessibility: '/accessibility' };

// ברירת המחדל, עם משתני פרטי העסק – למקרה שהשרת לא זמין
function fallback(id) {
  const vars = { ...Object.fromEntries(Object.entries(DEF.vars).map(([k, v]) => [k, v.text])), updated: '[תאריך עדכון]' };
  const fill = (t) => t.replace(/{(w+)}/g, (m, k) => (k in vars ? vars[k] : m));
  const d = DEF.docs[id];
  return {
    id, draft: true, updated: vars.updated, title: fill(d.title), intro: fill(d.intro),
    sections: d.sections.map((x) => ({ h: fill(x.h), p: x.p.map(fill) })),
    nav: DEF.order.map((k) => ({ id: k, title: DEF.docs[k].title })),
  };
}

export default function Legal({ doc = 'terms' }) {
  const id = DEF.docs[doc] ? doc : 'terms';
  const [data, setData] = useState(() => fallback(id));

  useEffect(() => {
    let live = true;
    setData(fallback(id));
    fetch(`/api/public/legal/${id}`).then((r) => (r.ok ? r.json() : null)).then((d) => { if (live && d) setData(d); }).catch(() => {});
    return () => { live = false; };
  }, [id]);

  useEffect(() => {
    const prev = document.title;
    document.title = `${data.title} – 7-בום`;
    window.scrollTo(0, 0);
    return () => { document.title = prev; };
  }, [data.title]);

  return (
    <div className="ln-root ln-legal-root" dir="rtl" lang="he">
      <a href="#main" className="ln-skip">דלג לתוכן</a>

      <header className="ln-header">
        <div className="ln-wrap ln-header-in">
          <Link to="/" className="ln-brand" aria-label="7-בום – דף הבית">
            <Logo7Boom height={40} title="7-בום" />
          </Link>
          <nav className="ln-nav" aria-label="מסמכים">
            {data.nav.map((n) => (
              <Link key={n.id} to={PATHS[n.id]} aria-current={n.id === id ? 'page' : undefined}>{n.title}</Link>
            ))}
          </nav>
        </div>
      </header>

      <main id="main" tabIndex={-1} className="ln-wrap ln-legal">
        {data.draft && <p className="ln-draft" role="note">טיוטה – יש לבדוק עם עורך דין לפני פרסום</p>}
        <h1 className="ln-h1 ln-legal-title">{data.title}</h1>
        <p className="ln-legal-updated">עדכון אחרון: {data.updated}</p>
        <p className="ln-legal-intro">{data.intro}</p>

        {data.sections.map((s, i) => (
          <section key={i} className="ln-legal-sec" aria-labelledby={`sec-${i}`}>
            <h2 id={`sec-${i}`}>{i + 1}. {s.h}</h2>
            {s.p.length > 2
              ? <ul>{s.p.map((t, k) => <li key={k}>{t}</li>)}</ul>
              : s.p.map((t, k) => <p key={k}>{t}</p>)}
          </section>
        ))}

        <p className="ln-legal-back"><Link to="/">חזרה לדף הבית</Link></p>
      </main>

      <footer className="ln-footer">
        <div className="ln-wrap ln-footer-in">
          <nav className="ln-footer-nav" aria-label="מסמכים נוספים">
            {data.nav.map((n) => (
              <Link key={n.id} to={PATHS[n.id]}>{n.title}</Link>
            ))}
          </nav>
          <p className="ln-copy">© {new Date().getFullYear()} 7-בום. כל הזכויות שמורות.</p>
        </div>
      </footer>
    </div>
  );
}
