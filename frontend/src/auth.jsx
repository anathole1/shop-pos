import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, getToken, setToken, touchActivity, isIdleTooLong } from './api.js';

const IDLE_NOTICE = 'You were signed out after 5 minutes without activity. Please sign in again.';
// A sign-in left over from an earlier visit (for example "Remember me") is not accepted after 5 idle minutes.
let startNotice = '';
if (getToken() && isIdleTooLong()) {
  setToken(null);
  startNotice = IDLE_NOTICE;
}

const AuthContext = createContext(null);
export const useAuth = () => useContext(AuthContext);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [settings, setSettings] = useState({ shop_name: 'Feza business', currency: '$', decimals: '2', payment_methods: [] });
  const [loading, setLoading] = useState(Boolean(getToken()));
  const [notice, setNotice] = useState(startNotice);

  // While someone is signed in: note every sign of activity, and sign out once there has been none for 5 minutes.
  useEffect(() => {
    if (!user) return undefined;
    let lastWrite = 0;
    const onActivity = () => {
      if (Date.now() - lastWrite < 5000) return; // at most one write every 5 seconds
      if (isIdleTooLong()) return; // too late: the check below signs out
      lastWrite = Date.now();
      touchActivity();
    };
    const check = () => {
      if (!getToken()) { setUser(null); return; } // signed out in another tab
      if (isIdleTooLong()) {
        setToken(null);
        setUser(null);
        setNotice(IDLE_NOTICE);
      }
    };
    const events = ['mousemove', 'mousedown', 'keydown', 'touchstart', 'scroll', 'wheel'];
    events.forEach((e) => window.addEventListener(e, onActivity, { passive: true, capture: true }));
    document.addEventListener('visibilitychange', check);
    const timer = setInterval(check, 5000);
    return () => {
      events.forEach((e) => window.removeEventListener(e, onActivity, { capture: true }));
      document.removeEventListener('visibilitychange', check);
      clearInterval(timer);
    };
  }, [user]);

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
      notice,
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
        touchActivity();
        setToken(data.token, remember);
        setNotice('');
        setUser(data.user);
        await loadSettings();
      },
      logout() {
        setToken(null);
        setUser(null);
      },
    };
  }, [user, settings, loading, notice, loadSettings]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
