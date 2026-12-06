import { NavLink, Outlet, useNavigate } from 'react-router';
import { useAuth } from '../auth.jsx';

// תפריט עליון
const NAV = [
  { to: '/admin/games', label: 'משחקים' },
  { to: '/admin/questions', label: 'מאגר שאלות' },
  { to: '/admin/players', label: 'שחקנים' },
  { to: '/admin/guide', label: 'מדריך' },
];

export default function Layout() {
  const { logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate('/admin/login');
  };

  return (
    <>
      <header className="topbar">
        <div className="topbar-inner">
          <NavLink className="brand" to="/admin"><span className="brand-mark" aria-hidden>🌡</span>חם וקר <small>מערכת ניהול</small></NavLink>
          <nav className="nav">
            {NAV.map((n) => <NavLink key={n.to} to={n.to}>{n.label}</NavLink>)}
          </nav>
          <button className="btn-link" onClick={handleLogout}>יציאה</button>
        </div>
      </header>
      <main className="container">
        <Outlet />
      </main>
    </>
  );
}
