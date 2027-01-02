import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';

const EMAIL_TEXT = {
  sent: 'Email notification sent.',
  pending: 'Email notification is being sent…',
  skipped: 'Email notification was not sent',
  failed: 'Email notification failed',
};

export default function InvoiceDetail() {
  const { id } = useParams();
  const { can, fmt, settings } = useAuth();
  const [invoice, setInvoice] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = () => api(`/invoices/${id}`).then(setInvoice).catch((err) => setError(err.message));
  useEffect(() => { setInvoice(null); setError(''); load(); }, [id]);

  // The email goes out in the background right after a sale: check once more shortly after opening.
  useEffect(() => {
    if (invoice?.email_status !== 'pending') return undefined;
    const timer = setTimeout(load, 3000);
    return () => clearTimeout(timer);
  }, [invoice]);

  async function resend() {
    setNotice('Sending…');
    try {
      const result = await api(`/invoices/${id}/email`, { method: 'POST' });
      setNotice(result.status === 'sent' ? 'Email sent.' : `Email not sent: ${result.error}`);
      load();
    } catch (err) {
      setNotice(err.message);
    }
  }

  async function voidInvoice() {
    const reason = window.prompt('Why is this invoice being canceled? The items will go back into stock.');
    if (!reason || !reason.trim()) return;
    try {
      setInvoice(await api(`/invoices/${id}/void`, { method: 'POST', body: { reason } }));
      setNotice('Invoice canceled and items returned to stock.');
    } catch (err) {
      setNotice(err.message);
    }
  }

  if (error) return <div className="alert alert-error">{error}</div>;
  if (!invoice) return <p className="muted">Loading…</p>;
  const isVoid = invoice.status === 'VOID';

  return (
    <>
      <div className="page-head no-print">
        <h1>Invoice {invoice.invoice_number}</h1>
        <div className="actions">
          {can('invoices.view') && <Link className="btn" to="/invoices">All invoices</Link>}
          {can('sales.create') && <Link className="btn" to="/sell">New sale</Link>}
          <button className="btn" onClick={resend}>Send email again</button>
          {can('invoices.void') && !isVoid && <button className="btn btn-danger" onClick={voidInvoice}>Cancel invoice</button>}
          <button className="btn btn-primary" onClick={() => window.print()}>Print</button>
        </div>
      </div>
      {notice && <div className="alert alert-info no-print">{notice}</div>}
      <p className="muted small no-print">
        {EMAIL_TEXT[invoice.email_status]}{invoice.email_error && `: ${invoice.email_error}`}
      </p>

      <section className="card invoice">
        <div className="invoice-head">
          <div>
            {settings.shop_logo && <img className="invoice-logo" src={`/uploads/shop/${settings.shop_logo}`} alt="" />}
            <div className="invoice-shop">{settings.shop_name}</div>
            {settings.shop_address && <div className="muted">{settings.shop_address}</div>}
            {settings.shop_phone && <div className="muted">{settings.shop_phone}</div>}
          </div>
          <div className="invoice-meta">
            <div className="muted small">INVOICE</div>
            <div><strong>{invoice.invoice_number}</strong></div>
            <div>{invoice.created_at.slice(0, 16)}</div>
            <div>Sold by {invoice.cashier_name}</div>
            <div>Paid by {invoice.payment_label}</div>
            {invoice.customer_name && <div>Customer: {invoice.customer_name}</div>}
          </div>
        </div>
        {isVoid && (
          <div className="alert alert-error">
            CANCELED on {invoice.voided_at?.slice(0, 16)} by {invoice.voided_by_name}. Reason: {invoice.void_reason}
          </div>
        )}
        <table>
          <thead><tr><th>Item</th><th>Size</th><th className="num">Qty</th><th className="num">Price</th><th className="num">Amount</th></tr></thead>
          <tbody>
            {invoice.items.map((it) => (
              <tr key={it.id}>
                <td>{it.product_name}{it.color && <span className="muted"> · {it.color}</span>}</td>
                <td>{it.size}</td>
                <td className="num">{it.quantity}</td>
                <td className="num">{fmt(it.unit_price)}</td>
                <td className="num">{fmt(it.line_total)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr><td colSpan="4" className="num">Total</td><td className="num">{fmt(invoice.total)}</td></tr>
          </tfoot>
        </table>
        {settings.invoice_footer && <p className="muted small invoice-foot">{settings.invoice_footer}</p>}
      </section>
    </>
  );
}
