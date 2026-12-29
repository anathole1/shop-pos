import { useEffect, useState } from 'react';
import { api } from '../api.js';

const EMPTY = { id: null, name: '', description: '', permissions: [] };

export default function Roles() {
  const [roles, setRoles] = useState([]);
  const [catalog, setCatalog] = useState([]);
  const [form, setForm] = useState(EMPTY);
  const [message, setMessage] = useState(null);

  const load = () =>
    api('/roles')
      .then((data) => { setRoles(data.roles); setCatalog(data.permissions); })
      .catch((err) => setMessage({ type: 'error', text: err.message }));
  useEffect(() => { load(); }, []);

  const toggle = (key) =>
    setForm({ ...form, permissions: form.permissions.includes(key) ? form.permissions.filter((p) => p !== key) : [...form.permissions, key] });

  async function save(e) {
    e.preventDefault();
    setMessage(null);
    try {
      const body = { name: form.name, description: form.description, permissions: form.permissions };
      if (form.id) await api(`/roles/${form.id}`, { method: 'PUT', body });
      else await api('/roles', { method: 'POST', body });
      setMessage({ type: 'success', text: `Role ${form.name} saved.` });
      setForm(EMPTY);
      load();
    } catch (err) {
      setMessage({ type: 'error', text: err.message });
    }
  }

  async function remove(role) {
    if (!window.confirm(`Delete the role "${role.name}"?`)) return;
    setMessage(null);
    try {
      await api(`/roles/${role.id}`, { method: 'DELETE' });
      if (form.id === role.id) setForm(EMPTY);
      load();
    } catch (err) {
      setMessage({ type: 'error', text: err.message });
    }
  }

  const labelOf = (key) => catalog.find((p) => p.key === key)?.label || key;

  return (
    <>
      <h1>Roles &amp; permissions</h1>
      {message && <div className={`alert alert-${message.type}`}>{message.text}</div>}

      <form className="card" onSubmit={save}>
        <h2>{form.id ? `Edit role: ${form.name}` : 'Create a role'}</h2>
        <div className="form-grid">
          <label className="field">Role name <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Cashier" required /></label>
          <label className="field">Description <input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></label>
        </div>
        <p><strong>This role is allowed to:</strong></p>
        <div className="perm-grid">
          {catalog.map((p) => (
            <label className="check perm" key={p.key}>
              <input type="checkbox" checked={form.permissions.includes(p.key)} onChange={() => toggle(p.key)} />
              <span><strong>{p.label}</strong><br /><span className="muted small">{p.description}</span></span>
            </label>
          ))}
        </div>
        <div className="actions left">
          <button className="btn btn-primary">{form.id ? 'Save changes' : 'Create role'}</button>
          {form.id && <button type="button" className="btn" onClick={() => setForm(EMPTY)}>Cancel</button>}
        </div>
      </form>

      <section className="card">
        <div className="table-wrap">
          <table>
            <thead><tr><th>Role</th><th>Allowed to</th><th className="num">Users</th><th /></tr></thead>
            <tbody>
              {roles.map((r) => (
                <tr key={r.id}>
                  <td><strong>{r.name}</strong><div className="muted small">{r.description}</div></td>
                  <td>{r.is_system ? 'Everything' : r.permissions.map(labelOf).join(', ') || <span className="muted">Nothing</span>}</td>
                  <td className="num">{r.user_count}</td>
                  <td className="num">
                    {r.is_system ? <span className="muted small">Cannot be changed</span> : (
                      <span className="actions">
                        <button className="btn btn-small" onClick={() => { setMessage(null); setForm({ id: r.id, name: r.name, description: r.description, permissions: r.permissions }); window.scrollTo(0, 0); }}>Edit</button>
                        <button className="btn btn-small btn-danger" onClick={() => remove(r)}>Delete</button>
                      </span>
                    )}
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
