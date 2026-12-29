import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router';
import Logo7Boom from '../components/Logo7Boom.jsx';
import { AreaLinks } from '../components/areaNav.jsx';
import UserMenu from '../components/UserMenu.jsx';
import { useAuth } from '../auth.jsx';
import { prefetchPublic, usePublicData } from '../boot.js';
import { makeContent, PAGES } from './landingContent.js';
import { previewOn } from './ComingSoon.jsx';
import '../styles/landing.css';

// התפריט העליון – אותו רכיב בדיוק בכל האתר: דף הנחיתה, הבלוג (Blog.jsx), הכניסה וההרשמה (Login.jsx)
// והאזור האישי והניהול (components/Layout.jsx), כדי שלא יקפוץ במעבר ביניהם. התחתית – של הדפים הציבוריים.
// הסרגל עצמו (גובה, לוגו, כפתורים) קבוע, ורק הקישורים מתחלפים: באתר – דפי האתר, ובאזור האישי (area) – הדפים שלו.
// בטלפון ובחלון צר (עד 900px) הקישורים לדפים מתקפלים לתפריט "המבורגר": כפתור ☰ שפותח רשימה מתחת לסרגל.
// הכפתור נגיש (aria-expanded / aria-controls), Escape ולחיצה מחוץ לתפריט סוגרים אותו, ומעבר דף סוגר אותו מעצמו

// התוכן מהשרת – בדרך כלל כבר בתוך הדף (client/src/boot.js). ready=false רק כשהוא עוד בדרך:
// אז לא מציגים טקסט בכלל, כדי שברירות המחדל לא יהבהבו לפני הטקסט הערוך.
// אם הטעינה נכשלה (data=null) – ברירות המחדל, בלי דף המחירים (שתלוי בהגדרה מהשרת)
export function useLanding() {
  const data = usePublicData('landing', '/api/public/landing');
  const c = useMemo(() => makeContent(data?.content, data?.trial_players || 0, Boolean(data?.has_promos)), [data]);
  const trial = data?.trial_players || 0;
  // משחק מוכן חינמי באותו שם כמו כרטיס ההתנסות ("משחק לזוג חינם") – כרטיס אחד, והכפתור שלו מביא את המשחק המוכן
  const all = data?.free_games || [];
  const twin = trial > 0 && c.show('pricing.trial') ? all.find((g) => g.title === c.t('pricing.trial', 'title')) : null;
  return { c, ready: data !== undefined, trial, freeGames: all.filter((g) => g !== twin), trialGame: twin?.id || null };
}

// הדפים שבתפריט: הדפים המוצגים, בלי מה שהוסתר מהתפריט בעורך
export const navPages = (c) => PAGES.filter((p) => c.pageShown(p.id)).filter((p) => c.show(`nav.${p.id}`));

// area – האזור האישי והניהול. badge – מונה הפניות (Layout). pinned=false – הסרגל לא נשאר צמוד בגלילה (לוח המנחה)
export default function SiteHeader({ area = false, badge = null, pinned = true }) {
  const { account, isAdmin, ready: authReady } = useAuth() || {};
  const { c, ready } = useLanding();
  const cfg = usePublicData('config', '/api/public/config');
  // מצב "בקרוב": דפי האתר וההרשמה סגורים לציבור – רק הלוגו (והכניסה)
  const closed = cfg?.mode === 'soon' && !account && !previewOn();
  const links = ready && !closed
    ? [...navPages(c).map((p) => ({ id: p.id, path: p.path })), ...(c.show('nav.blog') ? [{ id: 'blog', path: '/blog' }] : [])]
    : [];

  const [open, setOpen] = useState(false);
  const menuId = useId();
  const headerRef = useRef(null);
  const buttonRef = useRef(null);
  const { pathname } = useLocation();

  // מעבר לדף אחר – התפריט נסגר
  useEffect(() => { setOpen(false); }, [pathname]);
  // התפריט פתוח: Escape סוגר (והפוקוס חוזר לכפתור), לחיצה מחוץ לסרגל סוגרת
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') { setOpen(false); buttonRef.current?.focus(); } };
    const onDown = (e) => { if (!headerRef.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onDown);
    return () => { document.removeEventListener('keydown', onKey); document.removeEventListener('pointerdown', onDown); };
  }, [open]);

  const hasMenu = area || links.length > 0;
  const loggedOut = authReady && ready && !account;

  return (
    <header className={`ln-header ${pinned ? '' : 'is-static'}`} ref={headerRef}>
      <div className="ln-wrap ln-header-in ln-header-site">
        <Link to="/" className="ln-brand" aria-label="7-בום – דף הבית">
          <Logo7Boom height={48} animated="hover" title="7-בום" />
        </Link>
        {hasMenu && (
          <nav id={menuId} className="ln-nav ln-nav-pages" aria-label={area ? 'האזור האישי' : 'ניווט ראשי'} data-open={open || undefined}>
            {area ? <AreaLinks isAdmin={isAdmin} badge={badge} /> : links.map((p) => <NavLink key={p.id} to={p.path}>{c.t(`nav.${p.id}`)}</NavLink>)}
            {/* בטלפון צר מאוד "כניסה" עוברת מהסרגל לתוך התפריט */}
            {!area && loggedOut && <NavLink to="/login" className="ln-menu-login">{c.t('nav.login')}</NavLink>}
          </nav>
        )}
        {/* מצב הכניסה או התוכן עוד לא ידועים (קורה רק כשהם לא הגיעו בתוך הדף) – בלי כפתורים, כדי שלא יתחלפו */}
        <div className="ln-nav ln-nav-account">
          {!authReady || !ready ? null : account ? (
            <UserMenu areaLabel={area ? 'האזור שלי' : c.t('nav.account')} />
          ) : (<>
            <NavLink to="/login" className="ln-nav-login">{c.t('nav.login')}</NavLink>
            {!closed && c.show('nav.signup') && <NavLink to="/signup" className="ln-btn ln-btn-primary ln-btn-sm">{c.t('nav.signup')}</NavLink>}
          </>)}
        </div>
        {hasMenu && (
          <button
            ref={buttonRef}
            type="button"
            className="ln-burger"
            aria-expanded={open}
            aria-controls={menuId}
            aria-label={open ? 'סגירת התפריט' : 'פתיחת התפריט'}
            onClick={() => setOpen((o) => !o)}
          >
            <span className="ln-burger-bars" aria-hidden="true" />
          </button>
        )}
      </div>
    </header>
  );
}

// קישור למסמך משפטי – התוכן נטען כבר כשעומדים על הקישור
function LegalLink({ id, children }) {
  const warm = () => prefetchPublic(`legal:${id}`, `/api/public/legal/${id}`);
  return <Link to={`/${id}`} onPointerEnter={warm} onPointerDown={warm} onFocus={warm}>{children}</Link>;
}

// התחתית של האתר הציבורי: הדפים, הבלוג והמסמכים המשפטיים
// "דברו איתנו": אייקון קבוע בפינה, שמוביל לדף צור קשר. מופיע אחרי שעוברים את מסך הפתיחה (בטלפון – כדי לא להסתיר את ההדמיה)
function ContactFab({ c }) {
  const { pathname } = useLocation();
  const [shown, setShown] = useState(false);
  const home = pathname === '/';
  useEffect(() => {
    const on = () => {
      const past = !home || window.scrollY > (document.querySelector('.ln-hero')?.offsetHeight || 0) - window.innerHeight * .6;
      const foot = document.querySelector('.ln-footer');
      setShown(past && !(foot && foot.getBoundingClientRect().top < window.innerHeight - 40));   // ליד התחתית יש כבר קישור
    };
    on();
    window.addEventListener('scroll', on, { passive: true });
    window.addEventListener('resize', on);
    return () => { window.removeEventListener('scroll', on); window.removeEventListener('resize', on); };
  }, [home, pathname]);
  if (!c.show('contact.fab') || !c.pageShown('contact') || pathname === '/contact') return null;
  const text = c.t('contact.fab').trim() || 'דברו איתנו';
  return (
    <Link to="/contact" className={`ln-fab ${shown ? 'is-on' : ''}`} aria-label={text} tabIndex={shown ? undefined : -1} aria-hidden={shown ? undefined : true}>
      <svg viewBox="0 0 32 32" aria-hidden="true" focusable="false">
        <defs>
          <linearGradient id="fab-f" x1=".2" y1="0" x2=".7" y2="1"><stop stopColor="#FFD45E" /><stop offset=".5" stopColor="#FF9A24" /><stop offset="1" stopColor="#F0520C" /></linearGradient>
          <linearGradient id="fab-i" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#CFF0FF" /><stop offset=".5" stopColor="#63C0F5" /><stop offset="1" stopColor="#2F7BE6" /></linearGradient>
        </defs>
        <path className="ln-fab-b" fill="url(#fab-i)" d="M16.5 11.5h8a4 4 0 0 1 4 4v4.6a4 4 0 0 1-4 4h-.6v3.6l-4.3-3.6h-3.1a4 4 0 0 1-4-4v-4.6a4 4 0 0 1 4-4z" />
        <path className="ln-fab-a" fill="url(#fab-f)" d="M7.5 4h10a4.2 4.2 0 0 1 4.200 4.200v5.200a4.200 4.200 0 0 1-4.200 4.200h-5.300L7.600 21.400v-3.800h-.1a4.200 4.200 0 0 1-4.200-4.200V8.200A4.200 4.200 0 0 1 7.500 4z" />
        <path className="ln-fab-d" d="M8.600 10.800h.01M12.500 10.800h.01M16.400 10.800h.01" />
      </svg>
      <span>{text}</span>
    </Link>
  );
}

export function SiteFooter({ c }) {
  const pages = PAGES.filter((p) => c.pageShown(p.id));
  return (<>
    <ContactFab c={c} />
    <footer className="ln-footer">
      <div className="ln-wrap ln-footer-in">
        <Logo7Boom height={36} title="7-בום" />
        <nav className="ln-footer-nav" aria-label="דפי האתר">
          <Link to="/">{c.t('footer.links', 'home')}</Link>
          {pages.map((p) => <Link key={p.id} to={p.path}>{c.t(`nav.${p.id}`)}</Link>)}
          <Link to="/blog">{c.t('footer.links', 'blog')}</Link>
        </nav>
        <nav className="ln-footer-nav" aria-label="מסמכים">
          <LegalLink id="terms">{c.t('footer.links', 'terms')}</LegalLink>
          <LegalLink id="privacy">{c.t('footer.links', 'privacy')}</LegalLink>
          <LegalLink id="accessibility">הצהרת נגישות</LegalLink>
        </nav>
        {c.show('footer.copy') && <p className="ln-copy">{c.t('footer.copy').replaceAll('{year}', String(new Date().getFullYear()))}</p>}
      </div>
    </footer>
  </>);
}
