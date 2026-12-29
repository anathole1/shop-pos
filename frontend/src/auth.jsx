import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, getToken, setToken } from './api.js';

const AuthContext = createContext(null);
export const useAuth = () => useContext(AuthContext);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [settings, setSettings] = useState({ shop_name: 'Feza business', currency: '$', decimals: '2', payment_methods: [] });
  const [loading, setLoading] = useState(Boolean(getToken()));

  const loadSettings = useCallback(() => api('/settings').then(setSettings).catch(() => {}), []);

  useEffect(() => {
    if (getToken()) {
      api('/auth/me')
        .then(({ user }) => { setUser(user); return loadSettings(); })
        .catch(() => setUser(null))
        .finally(() => setLoading(false));
    }
    const onExpired = () => setUser(null);
    window.addEventListener('auth:expired', onExpired);
    return () => window.removeEventListener('auth:expired', onExpired);
  }, [loadSettings]);

  const value = useMemo(() => {
    const permissions = new Set(user?.permissions || []);
    return {
      user,
      settings,
      loading,
      loadSettings,
      // true when the signed-in user has at least one of the given permissions
      can: (...keys) => keys.some((k) => permissions.has(k)),
      // "$1,234.50" for symbols, "RWF 1,234" for currency codes
      fmt: (amount) => {
        const digits = settings.decimals === '0' ? 0 : 2;
        const number = Number(amount || 0).toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
        return /^[A-Za-z]/.test(settings.currency) ? `${settings.currency} ${number}` : `${settings.currency}${number}`;
      },
      async login(email, password, remember) {
        const data = await api('/auth/login', { method: 'POST', body: { email, password } });
        setToken(data.token, remember);
        setUser(data.user);
        await loadSettings();
      },
      logout() {
        setToken(null);
        setUser(null);
      },
    };
  }, [user, settings, loading, loadSettings]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
