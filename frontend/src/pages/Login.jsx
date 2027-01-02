import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import Logo from '../components/Logo.jsx';

export default function Login() {
  const { login, notice } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [remember, setRemember] = useState(true);
  const [forgot, setForgot] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  // The shop's own name and logo, if they have been set in Settings.
  const [shop, setShop] = useState({ shop_name: 'Feza business', shop_logo: '' });
  useEffect(() => { api('/auth/shop').then(setShop).catch(() => {}); }, []);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await login(email, password, remember);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <div className="login-page">
      <div className="login-hero">
        <div>
          <div className="login-hero-title">{shop.shop_name}</div>
          <div className="login-hero-sub">POS &amp; Inventory Management</div>
        </div>
        <div className="login-hero-tag">Step into success…</div>
      </div>
      <div className="login-side">
        <form className="login-form" onSubmit={submit}>
          <div className="login-logo">{shop.shop_logo ? <img src={`/uploads/shop/${shop.shop_logo}`} alt={shop.shop_name} /> : <Logo size={72} />}</div>
          <h1>Welcome back!</h1>
          <p className="muted">Sign in to your account</p>
          {notice && !error && <div className="alert alert-info">{notice}</div>}
          {error && <div className="alert alert-error">{error}</div>}
          <label className="field">Email
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" autoFocus required autoComplete="username" />
          </label>
          <label className="field">Password
            <div className="password-box">
              <input type={show ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" />
              <button type="button" className="link" onClick={() => setShow(!show)}>{show ? 'Hide' : 'Show'}</button>
            </div>
          </label>
          <div className="login-row">
            <label className="check"><input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} /> Remember me</label>
            <button type="button" className="link" onClick={() => setForgot(!forgot)}>Forgot password?</button>
          </div>
          {forgot && <div className="hint">Ask an administrator to set a new password for you on the Users screen.</div>}
          <button className="btn btn-primary btn-block" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
        </form>
      </div>
    </div>
  );
}
