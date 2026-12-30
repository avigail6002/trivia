import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { useAuth } from '../auth.jsx';
import { usePublicData } from '../boot.js';
import Logo7Boom from '../components/Logo7Boom.jsx';
import { makeContent } from './landingContent.js';
import '../styles/landing.css';
import Loading from '../components/Loading.jsx';

// מצב "בקרוב" (SITE_MODE=soon בשרת): הציבור רואה דף המתנה וההרשמה סגורה.
// מי שמחובר (את) רואה את האתר המלא; הכניסה דרך /login נשארת פתוחה.
// תצוגה מקדימה כמו לקוח (בלי להתחבר): ‎/?preview – נשמר ללשונית הנוכחית; ‎/?preview=off – מבטל
export function previewOn() {
  try {
    const p = new URLSearchParams(window.location.search).get('preview');
    if (p === 'off') sessionStorage.removeItem('7b-preview');
    else if (p !== null) sessionStorage.setItem('7b-preview', '1');
    return sessionStorage.getItem('7b-preview') === '1';
  } catch { return false; }
}

// מצב האתר מגיע בדרך כלל בתוך הדף (client/src/boot.js) – אין המתנה לפני הצגת הדף. טעינה שנכשלה = האתר פתוח
export function SoonGate({ children }) {
  const { account } = useAuth() || {};
  const cfg = usePublicData('config', '/api/public/config');
  const [preview] = useState(previewOn);
  if (cfg === undefined) return <Loading />;
  if (cfg?.mode === 'soon' && !account && !preview) return <ComingSoon contact={cfg.contact} />;
  return children;
}

// הטקסטים נערכים בניהול ← דף הנחיתה ← דף "בקרוב" (soon.page). התוכן עוד בדרך (רק כשלא הגיע בתוך הדף) – הלוגו בלבד
export default function ComingSoon({ contact = '' }) {
  const data = usePublicData('landing', '/api/public/landing');
  const c = useMemo(() => makeContent(data?.content, data?.trial_players || 0), [data]);
  const ready = data !== undefined;
  const t = (field) => (ready ? c.t('soon.page', field) : '');
  const tab = t('tab');
  useEffect(() => {
    if (!tab) return undefined;
    const prev = document.title;
    document.title = tab;
    return () => { document.title = prev; };
  }, [tab]);
  return (
    <div className="ln-root ln-soon" dir="rtl" lang="he">
      <main className="ln-soon-in">
        <Logo7Boom height={170} animated="once" title="7-בום" />
        {ready && (<>
          <h1 className="ln-soon-title">{t('title')}</h1>
          {t('text').trim() && <p className="ln-soon-text ln-soon-lines">{t('text')}</p>}
          {contact && <p className="ln-soon-text">{t('contact')} <a href={`mailto:${contact}`}>{contact}</a></p>}
          <Link to="/login" className="ln-soon-login">{t('login')}</Link>
        </>)}
      </main>
    </div>
  );
}
