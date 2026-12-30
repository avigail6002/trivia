import { useEffect } from 'react';
import { usePublicData } from '../boot.js';
import SiteHeader, { SiteFooter, useLanding } from './SiteHeader.jsx';
import '../styles/landing.css';
import Loading from '../components/Loading.jsx';

// מסמכים משפטיים: תנאי שימוש, מדיניות פרטיות, הצהרת נגישות – עם התפריט והתחתית הרגילים של האתר.
// הגישה אליהם מהתחתית בלבד. התוכן נערך בניהול ← מסמכים משפטיים, ומגיע בתוך הדף (services/boot.js) או מ-GET /api/public/legal/<id>.
// אין כאן ברירת מחדל: עד שהתוכן מגיע אזור הטקסט ריק, כדי שלא יוצג לרגע נוסח שאינו המעודכן

function Doc({ id }) {
  const data = usePublicData(`legal:${id}`, `/api/public/legal/${id}`);
  const title = data?.title;
  useEffect(() => {
    if (!title) return undefined;
    const prev = document.title;
    document.title = `${title} – 7-בום`;
    return () => { document.title = prev; };
  }, [title]);

  if (data === undefined) return <Loading />;
  if (!data) return <p role="alert">המסמך לא נטען. בדקו את החיבור לאינטרנט ורעננו את הדף.</p>;
  return (
    <>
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
    </>
  );
}

export default function Legal({ doc = 'terms' }) {
  const { c, ready } = useLanding();
  useEffect(() => { window.scrollTo(0, 0); }, [doc]);
  return (
    <div className="ln-root ln-legal-root" dir="rtl" lang="he">
      <a href="#main" className="ln-skip">דלג לתוכן</a>
      <SiteHeader />
      <main id="main" tabIndex={-1} className="ln-wrap ln-legal">
        <Doc key={doc} id={doc} />
      </main>
      {ready && <SiteFooter c={c} />}
    </div>
  );
}
