import { NavLink, Outlet, useNavigate } from 'react-router';
import { useAuth } from '../auth.jsx';
import Logo7Boom from './Logo7Boom.jsx';

// תפריט עליון – לפי תפקיד
const NAV = [
  { to: '/admin/games', label: 'משחקים' },
  { to: '/admin/questions', label: 'מאגר שאלות' },
  { to: '/admin/ideas', label: 'רשימות רעיונות' },
  { to: '/admin/players', label: 'שחקנים' },
  { to: '/admin/guide', label: 'מדריך' },
  { to: '/admin/account', label: 'החשבון שלי' },
];

export default function Layout() {
  const { logout, account, isAdmin } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <>
      <header className="topbar">
        <div className="topbar-inner">
          <NavLink className="brand" to="/admin" aria-label="7-בום – אזור אישי"><Logo7Boom height={46} /> <small>{isAdmin ? 'מערכת ניהול' : 'האזור שלי'}</small></NavLink>
          <nav className="nav" aria-label="תפריט ראשי">
            {NAV.map((n) => <NavLink key={n.to} to={n.to}>{n.label}</NavLink>)}
            {isAdmin && <NavLink to="/admin/manage" className="nav-manage">ניהול מערכת</NavLink>}
          </nav>
          <div className="topbar-user">
            {account && <span className="topbar-name" title={account.email}>{account.name || account.email}</span>}
            <button type="button" className="btn-link" onClick={handleLogout}>יציאה</button>
          </div>
        </div>
      </header>
      <main className="container">
        <Outlet />
      </main>
    </>
  );
}
