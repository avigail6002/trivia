import { useMemo } from 'react';
import { Link, NavLink } from 'react-router';
import Logo7Boom from '../components/Logo7Boom.jsx';
import { useAuth } from '../auth.jsx';
import { usePublicData } from '../boot.js';
import { makeContent, PAGES } from './landingContent.js';
import { previewOn } from './ComingSoon.jsx';
import '../styles/landing.css';

// התפריט העליון של האתר הציבורי – משותף לדף הנחיתה ולדפי הכניסה וההרשמה (Login.jsx)

// התוכן מהשרת – בדרך כלל כבר בתוך הדף (client/src/boot.js). ready=false רק כשהוא עוד בדרך:
// אז לא מציגים טקסט בכלל, כדי שברירות המחדל לא יהבהבו לפני הטקסט הערוך.
// אם הטעינה נכשלה (data=null) – ברירות המחדל, בלי דף המחירים (שתלוי בהגדרה מהשרת)
export function useLanding() {
  const data = usePublicData('landing', '/api/public/landing');
  const c = useMemo(() => makeContent(data?.content, data?.trial_players || 0), [data]);
  return { c, ready: data !== undefined, trial: data?.trial_players || 0 };
}

// הדפים שבתפריט: הדפים המוצגים, בלי מה שהוסתר מהתפריט בעורך
export const navPages = (c) => PAGES.filter((p) => c.pageShown(p.id)).filter((p) => c.show(`nav.${p.id}`));

export default function SiteHeader() {
  const { account, ready: authReady } = useAuth() || {};
  const { c, ready } = useLanding();
  const cfg = usePublicData('config', '/api/public/config');
  // מצב "בקרוב": דפי האתר וההרשמה סגורים לציבור – רק הלוגו (והכניסה)
  const closed = cfg?.mode === 'soon' && !account && !previewOn();
  const links = ready && !closed ? navPages(c) : [];

  return (
    <header className="ln-header">
      <div className="ln-wrap ln-header-in">
        <Link to="/" className="ln-brand" aria-label="7-בום – דף הבית">
          <Logo7Boom height={48} animated title="7-בום" />
        </Link>
        {links.length > 0 && (
          <nav className="ln-nav ln-nav-pages" aria-label="ניווט ראשי">
            {links.map((p) => <NavLink key={p.id} to={p.path}>{c.t(`nav.${p.id}`)}</NavLink>)}
          </nav>
        )}
        {/* מצב הכניסה או התוכן עוד לא ידועים (קורה רק כשהם לא הגיעו בתוך הדף) – בלי כפתורים, כדי שלא יתחלפו */}
        <div className="ln-nav ln-nav-account">
          {!authReady || !ready ? null : account ? (
            <Link to="/admin" className="ln-btn ln-btn-primary ln-btn-sm">{c.t('nav.account')}</Link>
          ) : (<>
            <NavLink to="/login" className="ln-nav-login">{c.t('nav.login')}</NavLink>
            {!closed && c.show('nav.signup') && <NavLink to="/signup" className="ln-btn ln-btn-primary ln-btn-sm">{c.t('nav.signup')}</NavLink>}
          </>)}
        </div>
      </div>
    </header>
  );
}
