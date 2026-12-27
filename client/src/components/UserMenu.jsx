import { useEffect, useId, useRef, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router';
import { useAuth } from '../auth.jsx';

// "שלום ישראל ▾" בתפריט העליון (pages/SiteHeader.jsx) – אותו כפתור בדיוק באתר ובאזור האישי.
// לחיצה פותחת רשימה: האזור שלי, החשבון והרכישות, ניהול מערכת (למנהלת) ויציאה.
// מקלדת: Enter / רווח / חץ למטה פותחים, חצים עוברים בין השורות, Escape סוגר ומחזיר לכפתור
const ICONS = {
  user: <><circle cx="12" cy="8" r="4" /><path d="M4.5 20.5c.8-4 3.8-6 7.5-6s6.7 2 7.5 6" /></>,
  home: <><path d="M4 11 12 4l8 7" /><path d="M6 9.5V20h12V9.5" /><path d="M10 20v-5.5h4V20" /></>,
  card: <><rect x="3" y="5.5" width="18" height="13" rx="2.5" /><path d="M3 10h18M7 15h4" /></>,
  gear: <><path d="M4 7h9M17 7h3M4 17h3M11 17h9" /><circle cx="15" cy="7" r="2" /><circle cx="9" cy="17" r="2" /></>,
  out: <><path d="M14 4H6v16h8" /><path d="M10 12h10M17 8.5 20.5 12 17 15.5" /></>,
};
const Icon = ({ name }) => (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{ICONS[name]}</svg>
);

export default function UserMenu({ areaLabel = 'לאזור שלי' }) {
  const { account, isAdmin, logout } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const id = useId();
  const root = useRef(null);
  const button = useRef(null);
  const list = useRef(null);

  useEffect(() => { setOpen(false); }, [pathname]);
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => { if (!root.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [open]);

  const items = () => [...(list.current?.querySelectorAll('a, button') || [])];
  const onKeyDown = (e) => {
    if (e.key === 'Escape' && open) { e.stopPropagation(); setOpen(false); button.current?.focus(); return; }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    if (!open) { setOpen(true); requestAnimationFrame(() => items()[0]?.focus()); return; }
    const all = items();
    const i = all.indexOf(document.activeElement);
    all[(i + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length]?.focus();
  };
  // הפוקוס יצא מהתפריט (Tab) – הוא נסגר
  const onBlur = (e) => { if (e.relatedTarget && !root.current?.contains(e.relatedTarget)) setOpen(false); };

  const name = account.name || account.email.split('@')[0];
  const leave = async () => { setOpen(false); await logout(); navigate('/login'); };
  const close = () => setOpen(false);
  return (
    <div className="user-menu" ref={root} onKeyDown={onKeyDown} onBlur={onBlur}>
      <button ref={button} type="button" className="user-menu-btn" aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)}>
        <span className="user-menu-pic"><Icon name="user" /></span>
        <span className="user-menu-hi">שלום, <b>{name}</b></span>
        <svg className="user-menu-caret" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
      </button>
      {open && (
        <div className="user-menu-pop" id={id} ref={list}>
          <p><b>{name}</b><span dir="ltr">{account.email}</span></p>
          <NavLink to="/admin/games" onClick={close}><Icon name="home" />{areaLabel}</NavLink>
          <NavLink to="/admin/account" onClick={close}><Icon name="card" />החשבון והרכישות</NavLink>
          {isAdmin && <NavLink to="/admin/manage" onClick={close}><Icon name="gear" />ניהול מערכת</NavLink>}
          <button type="button" onClick={leave}><Icon name="out" />יציאה</button>
        </div>
      )}
    </div>
  );
}
