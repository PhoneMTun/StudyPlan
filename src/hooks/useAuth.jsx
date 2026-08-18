import { createContext, useContext, useState, useCallback, useRef } from 'react';
import { api } from '../api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(undefined); // undefined = loading, null = guest
  const pendingRef = useRef(null); // resolve fn for requireAuth promise

  const checkSession = useCallback(async () => {
    try {
      setUser(await api.me());
    } catch {
      setUser(null);
    }
  }, []);

  const login = useCallback(async (body) => {
    const u = await api.login(body);
    setUser(u);
    return u;
  }, []);

  const register = useCallback(async (body) => {
    const u = await api.register(body);
    setUser(u);
    return u;
  }, []);

  const logout = useCallback(async () => {
    try { await api.logout(); } catch { /* ignore */ }
    setUser(null);
  }, []);

  const requireAuth = useCallback(() => {
    if (user) return Promise.resolve(true);
    return new Promise((resolve) => { pendingRef.current = resolve; });
  }, [user]);

  const resolvePending = useCallback((success) => {
    if (pendingRef.current) {
      pendingRef.current(success);
      pendingRef.current = null;
    }
  }, []);

  const cancelPending = useCallback(() => {
    resolvePending(false);
  }, [resolvePending]);

  return (
    <AuthContext.Provider value={{ user, checkSession, login, register, logout, requireAuth, resolvePending, cancelPending }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
