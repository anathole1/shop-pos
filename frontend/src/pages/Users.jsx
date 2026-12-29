import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';

const EMPTY = { id: null, name: '', email: '', password: '', role_id: '', is_active: true };

export default function Users() {
  const { user: me } = useAuth();
  const [users, setUsers] = useState([]);
  const [roles, setRoles] = useState([]);
  const [form, setForm] = useState(EMPTY);
  const [message, setMessage] = useState(null);

  const load = () =>
    Promise.all([api('/users'), api('/roles')])
      .then(([u, r]) => { setUsers(u); setRoles(r.roles); })
      .catch((err) => setMessage({ type: 'error', text: err.message }));
  useEffect(() => { load(); }, []);

  const set = (key) => (e) => setForm({ ...form, [key]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });

  async function save(e) {
    e.preventDefault();
    setMessage(null);
    try {
      const body = { ...form, role_id: Number(form.role_id) };
      if (form.id) await api(`/users/${form.id}`, { method: 'PUT', body });
      else await api('/users', { method: 'POST', body });
      setMessage({ type: 'success', text: form.id ? 'User updated.' : `User ${form.name} created. Give them their email and password to sign in.` });
      setForm(EMPTY);
      load();
    } catch (err) {
      setMessage({ type: 'error', text: err.message });
    }
  }

  return (
    <>
      <h1>Users</h1>
      {message && <div className={`alert alert-${message.type}`}>{message.text}</div>}

      <form className="card" onSubmit={save}>
        <h2>{form.id ? `Edit ${form.name}` : 'Add a user'}</h2>
        <div className="form-grid">
          <label className="field">Full name <input value={form.name} onChange={set('name')} required /></label>
          <label className="field">Email (used to sign in) <input type="email" value={form.email} onChange={set('email')} required /></label>
          <label className="field">{form.id ? 'New password' : 'Password'} <span className="muted small">{form.id ? '(leave empty to keep the current one)' : '(at least 8 characters)'}</span>
            <input type="password" value={form.password} onChange={set('password')} minLength="8" required={!form.id} autoComplete="new-password" />
          </label>
          <label className="field">Role
            <select value={form.role_id} onChange={set('role_id')} required>
              <option value="">Choose…</option>
              {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
          </label>
          {form.id && (
            <label className="check"><input type="checkbox" checked={form.is_active} onChange={set('is_active')} /> Active (can sign in)</label>
          )}
        </div>
        <div className="actions left">
          <button className="btn btn-primary">{form.id ? 'Save changes' : 'Create user'}</button>
          {form.id && <button type="button" className="btn" onClick={() => setForm(EMPTY)}>Cancel</button>}
        </div>
      </form>

      <section className="card">
        <div className="table-wrap">
          <table>
            <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th /></tr></thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id}>
                  <td>{u.name}{u.id === me.id && <span className="muted"> (you)</span>}</td>
                  <td>{u.email}</td>
                  <td>{u.role}</td>
                  <td><span className={`badge ${u.is_active ? 'badge-green' : 'badge-red'}`}>{u.is_active ? 'Active' : 'Deactivated'}</span></td>
                  <td className="num">
                    <button className="btn btn-small" onClick={() => { setMessage(null); setForm({ id: u.id, name: u.name, email: u.email, password: '', role_id: u.role_id, is_active: Boolean(u.is_active) }); window.scrollTo(0, 0); }}>Edit</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
