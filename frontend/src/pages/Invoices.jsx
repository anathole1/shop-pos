import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, query } from '../api.js';
import { useAuth } from '../auth.jsx';

const EMAIL_LABEL = { sent: 'Sent', failed: 'Failed', skipped: 'Not sent', pending: 'Sending…' };

export default function Invoices() {
  const { fmt, settings } = useAuth();
  const [filters, setFilters] = useState({ q: '', from: '', to: '', status: '', payment: '' });
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  const load = (p = page, f = filters) => {
    setError('');
    api(`/invoices${query({ ...f, page: p })}`).then(setData).catch((err) => setError(err.message));
  };
  useEffect(() => { load(); }, [page]);

  const set = (key) => (e) => setFilters({ ...filters, [key]: e.target.value });
  function search(e) {
    e.preventDefault();
    if (page === 1) load(1); else setPage(1);
  }

  return (
    <>
      <h1>Invoices</h1>
      <form className="card filters" onSubmit={search}>
        <label className="field">Search
          <input placeholder="Invoice number, customer or seller" value={filters.q} onChange={set('q')} />
        </label>
        <label className="field">From <input type="date" value={filters.from} onChange={set('from')} /></label>
        <label className="field">To <input type="date" value={filters.to} onChange={set('to')} /></label>
        <label className="field">Status
          <select value={filters.status} onChange={set('status')}>
            <option value="">All</option><option value="PAID">Paid</option><option value="VOID">Canceled</option>
          </select>
        </label>
        <label className="field">Payment
          <select value={filters.payment} onChange={set('payment')}>
            <option value="">All</option>
            {settings.payment_methods.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
          </select>
        </label>
        <button className="btn btn-primary">Show</button>
      </form>

      {error && <div className="alert alert-error">{error}</div>}
      {data && (
        <section className="card">
          <p className="muted">{data.count} invoice(s) · total sold {fmt(data.total)}</p>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Invoice</th><th>Date</th><th>Sold by</th><th>Customer</th><th className="num">Items</th><th className="num">Total</th><th>Payment</th><th>Status</th><th>Email</th><th /></tr></thead>
              <tbody>
                {data.rows.map((inv) => (
                  <tr key={inv.id} className={inv.status === 'VOID' ? 'voided' : ''}>
                    <td><Link to={`/invoices/${inv.id}`}>{inv.invoice_number}</Link></td>
                    <td>{inv.created_at.slice(0, 16)}</td>
                    <td>{inv.cashier_name}</td>
                    <td>{inv.customer_name || '-'}</td>
                    <td className="num">{inv.item_count}</td>
                    <td className="num">{fmt(inv.total)}</td>
                    <td>{inv.payment_label}</td>
                    <td><span className={`badge ${inv.status === 'PAID' ? 'badge-green' : 'badge-red'}`}>{inv.status === 'PAID' ? 'Paid' : 'Canceled'}</span></td>
                    <td className="small">{EMAIL_LABEL[inv.email_status]}</td>
                    <td className="num"><Link className="btn btn-small" to={`/invoices/${inv.id}`}>Open / print</Link></td>
                  </tr>
                ))}
                {!data.rows.length && <tr><td colSpan="10" className="muted">No invoices found.</td></tr>}
              </tbody>
            </table>
          </div>
          {data.pages > 1 && (
            <div className="pager">
              <button className="btn btn-small" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
              <span>Page {data.page} of {data.pages}</span>
              <button className="btn btn-small" disabled={page >= data.pages} onClick={() => setPage(page + 1)}>Next</button>
            </div>
          )}
        </section>
      )}
    </>
  );
}
