import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { Navigate, useLocation } from 'react-router';
import { api, setUnauthorizedHandler } from './api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  // null = עדיין בודקים, true/false = מחוברת או לא
  const [admin, setAdmin] = useState(null);

  useEffect(() => {
    setUnauthorizedHandler(() => setAdmin(false));
    api('/api/me').then((me) => setAdmin(me.admin)).catch(() => setAdmin(false));
  }, []);

  const login = useCallback(async (password) => {
    await api('/api/login', { method: 'POST', body: { password } });
    setAdmin(true);
  }, []);

  const logout = useCallback(async () => {
    await api('/api/logout', { method: 'POST' }).catch(() => {});
    setAdmin(false);
  }, []);

  return <AuthContext.Provider value={{ admin, login, logout }}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);

export function RequireAuth({ children }) {
  const { admin } = useAuth();
  const location = useLocation();
  if (admin === null) return null;
  if (!admin) return <Navigate to="/admin/login" replace state={{ from: location.pathname }} />;
  return children;
}
