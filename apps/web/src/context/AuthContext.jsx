import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiFetch } from '../lib/api';

const AuthContext = createContext(undefined);

const TOKEN_STORAGE_KEY = 'twiggy_genie_token';

export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => localStorage.getItem(TOKEN_STORAGE_KEY));
  const [user, setUser] = useState(null);
  const [cart, setCart] = useState(null);
  const [loading, setLoading] = useState(Boolean(localStorage.getItem(TOKEN_STORAGE_KEY)));

  const refreshProfile = useCallback(async (overrideToken) => {
    const activeToken = overrideToken ?? token;
    if (!activeToken) {
      setUser(null);
      return;
    }
    const profile = await apiFetch('/api/profile', {}, activeToken);
    setUser(profile);
  }, [token]);

  const refreshCart = useCallback(async (overrideToken) => {
    const activeToken = overrideToken ?? token;
    if (!activeToken) {
      setCart(null);
      return;
    }
    const nextCart = await apiFetch('/api/cart', {}, activeToken);
    setCart(nextCart);
  }, [token]);

  const loginWithToken = useCallback(
    async (newToken) => {
      localStorage.setItem(TOKEN_STORAGE_KEY, newToken);
      setToken(newToken);
      setLoading(true);
      try {
        const [profile, nextCart] = await Promise.all([
          apiFetch('/api/profile', {}, newToken),
          apiFetch('/api/cart', {}, newToken),
        ]);
        setUser(profile);
        setCart(nextCart);
      } finally {
        setLoading(false);
      }
    },
    []
  );

  const logout = useCallback(() => {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    setToken(null);
    setUser(null);
    setCart(null);
  }, []);

  useEffect(() => {
    if (!token) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const [profile, nextCart] = await Promise.all([
          apiFetch('/api/profile', {}, token),
          apiFetch('/api/cart', {}, token),
        ]);
        if (!cancelled) {
          setUser(profile);
          setCart(nextCart);
        }
      } catch {
        if (!cancelled) {
          localStorage.removeItem(TOKEN_STORAGE_KEY);
          setToken(null);
          setUser(null);
          setCart(null);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token]);

  return (
    <AuthContext.Provider
      value={{
        token,
        user,
        cart,
        loading,
        loginWithToken,
        logout,
        refreshProfile: () => refreshProfile(),
        refreshCart: () => refreshCart(),
        setCartDirect: setCart,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

