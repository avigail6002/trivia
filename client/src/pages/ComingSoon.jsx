import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { useAuth } from '../auth.jsx';
import { usePublicData } from '../boot.js';
import Logo7Boom from '../components/Logo7Boom.jsx';
import '../styles/landing.css';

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
  if (cfg === undefined) return null;
  if (cfg?.mode === 'soon' && !account && !preview) return <ComingSoon contact={cfg.contact} />;
  return children;
}

export default function ComingSoon({ contact = '' }) {
  useEffect(() => {
    const prev = document.title;
    document.title = '7-בום | טריוויה משפחתית חיה שכולם משחקים מכל טלפון – גם כשר. בונים משחק בכמה דקות, מקרינים על המסך, והשמחה מתפוצצת!';
    return () => { document.title = prev; };
  }, []);
  return (
    <div className="ln-root ln-soon" dir="rtl" lang="he">
      <main className="ln-soon-in">
        <Logo7Boom height={170} animated title="7-בום" />
        <h1 className="ln-soon-title">בקרוב!</h1>
        <p className="ln-soon-text">
          משחק טריוויה חי לשמחות ולמפגשים משפחתיים – כל אחד משחק מכל טלפון, גם כשר.
          <br />אנחנו מסיימים את ההכנות האחרונות.
        </p>
        {contact && <p className="ln-soon-text">ליצירת קשר: <a href={`mailto:${contact}`}>{contact}</a></p>}
        <Link to="/login" className="ln-soon-login">כניסה</Link>
      </main>
    </div>
  );
}
