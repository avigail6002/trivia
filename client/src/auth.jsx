import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { Navigate, useLocation } from 'react-router';
import { api, setUnauthorizedHandler } from './api.js';
import { bootValue, takeFresh } from './boot.js';
import Loading from './components/Loading.jsx';

const AuthContext = createContext(null);

// תשובת /api/me (או כניסה / הרשמה) → המצב. data = null – לא מחובר
const toMe = (data) => ({
  ready: true,
  admin: Boolean(data && data.admin),
  account: (data && data.account) || null,
  canStart: data ? data.can_start !== false : true,
  activeCoupon: (data && data.active_coupon) || null,
});

// מצב הכניסה: account = null (לא מחובר) / אובייקט החשבון; ready = הבדיקה הראשונה הסתיימה.
// בדרך כלל השרת כבר הכניס אותו לתוך הדף (client/src/boot.js) – ready מהרגע הראשון, בלי "כניסה / הרשמה" שמתחלפים
// canStart = false – אין זכאות להפעלת משחק (פס האזהרה ונעילת "פתיחת הלובי"). מתעדכן ב-refresh()
// activeCoupon – זכאות בתוקף מקוד קופון (פס חיובי במקום האזהרה), או null
export function AuthProvider({ children }) {
  const [me, setMe] = useState(() => {
    const boot = bootValue('me');
    return boot === undefined ? { ready: false, admin: false, account: null, canStart: true, activeCoupon: null } : toMe(boot);
  });

  const apply = useCallback((data) => setMe(toMe(data)), []);

  const refresh = useCallback(async () => {
    try {
      apply(await api('/api/me'));
    } catch {
      apply(null);
    }
  }, [apply]);

  useEffect(() => {
    setUnauthorizedHandler(() => apply(null));
    if (!takeFresh('me')) refresh();   // המצב שבתוך הדף טרי – אין צורך לבקש שוב
  }, [apply, refresh]);

  // login(email, password) – או login(password) בצורה הישנה (סיסמת המנהלת בלבד)
  const login = useCallback(async (email, password) => {
    const body = password === undefined ? { password: email } : { email, password };
    const data = await api('/api/login', { method: 'POST', body });
    if (data.account) apply(data);
    else await refresh();
    return data;
  }, [apply, refresh]);

  const signup = useCallback(async (fields) => {
    const data = await api('/api/signup', { method: 'POST', body: fields });
    apply(data);
    return data;
  }, [apply]);

  const logout = useCallback(async () => {
    await api('/api/logout', { method: 'POST' }).catch(() => {});
    apply(null);
  }, [apply]);

  const value = {
    ready: me.ready,
    account: me.account,
    admin: me.admin,
    isAdmin: me.admin,
    loggedIn: Boolean(me.account),
    canStart: me.canStart,
    activeCoupon: me.activeCoupon,
    login, signup, logout, refresh,
  };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);

export function RequireAuth({ children }) {
  const { ready, account } = useAuth();
  const location = useLocation();
  if (!ready) return <Loading />;
  if (!account) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  return children;
}

export function RequireAdmin({ children }) {
  const { ready, account, isAdmin } = useAuth();
  const location = useLocation();
  if (!ready) return <Loading />;
  if (!account) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  // לקוח בכתובת של הניהול – לאזור שלו (‎/admin/ideas היה פעם דף של הלקוח)
  if (!isAdmin) return <Navigate to={location.pathname === '/admin/ideas' ? '/ideas' : '/games'} replace />;
  return children;
}
