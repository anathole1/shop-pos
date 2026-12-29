import { useEffect, useState } from 'react';
import { api, uploadImage } from '../api.js';
import Logo from '../components/Logo.jsx';
import { useAuth } from '../auth.jsx';

const EMPTY = { shop_name: '', shop_address: '', shop_phone: '', currency: '', decimals: '2', invoice_footer: '', notification_emails: '' };

// The logo is saved as soon as a picture is chosen; it does not wait for "Save settings".
function LogoSetting() {
  const { settings, loadSettings } = useAuth();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);

  async function change(file) {
    if (!file) return;
    setBusy(true);
    setMessage(null);
    try {
      await uploadImage('/settings/logo', file, { type: 'image/png', max: 500 });
      await loadSettings();
      setMessage({ type: 'success', text: 'Logo saved.' });
    } catch (err) {
      setMessage({ type: 'error', text: err.message });
    }
    setBusy(false);
  }

  async function remove() {
    if (!window.confirm('Remove the logo and go back to the standard one?')) return;
    setMessage(null);
    try {
      await api('/settings/logo', { method: 'DELETE' });
      await loadSettings();
    } catch (err) {
      setMessage({ type: 'error', text: err.message });
    }
  }

  return (
    <div className="card">
      <h2>Logo</h2>
      {message && <div className={`alert alert-${message.type}`}>{message.text}</div>}
      <div className="logo-setting">
        <div className="logo-preview">
          {settings.shop_logo ? <img src={`/uploads/shop/${settings.shop_logo}`} alt="Shop logo" /> : <Logo size={84} />}
        </div>
        <div>
          <div className="actions left">
            <label className={`btn btn-primary ${busy ? 'disabled' : ''}`}>
              {busy ? 'Saving…' : settings.shop_logo ? 'Change logo' : 'Add logo'}
              <input type="file" accept="image/png,image/jpeg,image/webp" hidden disabled={busy} onChange={(e) => { change(e.target.files[0]); e.target.value = ''; }} />
            </label>
            {settings.shop_logo && <button type="button" className="btn btn-danger" onClick={remove}>Remove</button>}
          </div>
          <p className="muted small">PNG or JPG. Shown in the menu, on the sign-in page and at the top of invoices. A PNG with a see-through background looks best.</p>
        </div>
      </div>
    </div>
  );
}

function ShopSettings({ tab }) {
  const { settings, loadSettings } = useAuth();
  const [form, setForm] = useState(EMPTY);
  const [message, setMessage] = useState(null);

  useEffect(() => {
    setForm(Object.fromEntries(Object.keys(EMPTY).map((key) => [key, settings[key] ?? EMPTY[key]])));
  }, [settings]);
  useEffect(() => { setMessage(null); }, [tab]);

  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });

  async function save(e) {
    e.preventDefault();
    setMessage(null);
    try {
      await api('/settings', { method: 'PUT', body: form });
      await loadSettings();
      setMessage({ type: 'success', text: 'Settings saved.' });
    } catch (err) {
      setMessage({ type: 'error', text: err.message });
    }
  }

  return (
    <form className="card" onSubmit={save}>
      {message && <div className={`alert alert-${message.type}`}>{message.text}</div>}

      {tab === 'shop' && (
        <>
          <h2>Shop information</h2>
          <div className="form-grid">
            <label className="field">Shop name
              <input value={form.shop_name} onChange={set('shop_name')} required />
            </label>
            <label className="field">Phone
              <input value={form.shop_phone} onChange={set('shop_phone')} placeholder="e.g. 0788 123 456" />
            </label>
          </div>
          <label className="field">Address
            <input value={form.shop_address} onChange={set('shop_address')} placeholder="e.g. KG 12 Ave, Kigali" />
          </label>
          <div className="form-grid">
            <label className="field">Currency <span className="muted">(e.g. RWF or $)</span>
              <input value={form.currency} onChange={set('currency')} maxLength="8" required />
            </label>
            <label className="field">Amounts are shown
              <select value={form.decimals} onChange={set('decimals')}>
                <option value="0">Without cents (1,500)</option>
                <option value="2">With cents (1,500.00)</option>
              </select>
            </label>
          </div>
        </>
      )}

      {tab === 'invoice' && (
        <>
          <h2>Invoice</h2>
          <p className="muted">The shop name, address and phone from “Shop info” are printed at the top of every invoice.</p>
          <label className="field">Message at the bottom of the invoice
            <input value={form.invoice_footer} onChange={set('invoice_footer')} placeholder="e.g. Thank you for your purchase." />
          </label>
        </>
      )}

      {tab === 'notifications' && (
        <>
          <h2>Notifications</h2>
          {!settings.email_enabled && (
            <div className="alert alert-info">Email sending is switched off because no mail server is configured yet (SMTP settings in backend/.env). Invoices and reports still work; they are just not emailed.</div>
          )}
          <label className="field">Notification emails <span className="muted">(receive every invoice and the 23:59 daily report; separate several with commas)</span>
            <input value={form.notification_emails} onChange={set('notification_emails')} placeholder="owner@example.com, manager@example.com" />
          </label>
        </>
      )}

      <button className="btn btn-primary">Save settings</button>
    </form>
  );
}

function ChangePassword() {
  const [form, setForm] = useState({ current_password: '', new_password: '' });
  const [message, setMessage] = useState(null);

  async function save(e) {
    e.preventDefault();
    setMessage(null);
    try {
      await api('/auth/change-password', { method: 'POST', body: form });
      setForm({ current_password: '', new_password: '' });
      setMessage({ type: 'success', text: 'Password changed.' });
    } catch (err) {
      setMessage({ type: 'error', text: err.message });
    }
  }

  return (
    <form className="card" onSubmit={save}>
      <h2>My password</h2>
      {message && <div className={`alert alert-${message.type}`}>{message.text}</div>}
      <div className="form-grid">
        <label className="field">Current password
          <input type="password" value={form.current_password} onChange={(e) => setForm({ ...form, current_password: e.target.value })} required autoComplete="current-password" />
        </label>
        <label className="field">New password <span className="muted">(at least 8 characters)</span>
          <input type="password" value={form.new_password} onChange={(e) => setForm({ ...form, new_password: e.target.value })} minLength="8" required autoComplete="new-password" />
        </label>
      </div>
      <button className="btn btn-primary">Change password</button>
    </form>
  );
}

export default function Settings() {
  const { can } = useAuth();
  const manage = can('settings.manage');
  const tabs = [
    ...(manage ? [['shop', 'Shop info'], ['invoice', 'Invoice'], ['notifications', 'Notifications']] : []),
    ['account', 'My account'],
  ];
  const [tab, setTab] = useState(tabs[0][0]);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Settings</h1>
          <p className="page-sub">System configuration</p>
        </div>
      </div>
      {tabs.length > 1 && (
        <div className="tabs">
          {tabs.map(([key, label]) => <button key={key} className={tab === key ? 'on' : ''} onClick={() => setTab(key)}>{label}</button>)}
        </div>
      )}
      {tab === 'shop' && <LogoSetting />}
      {tab === 'account' ? <ChangePassword /> : <ShopSettings tab={tab} />}
    </>
  );
}
