import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import Icon from './Icon.jsx';

// The cart of a sale in progress. Used by the Sell screen and by Quick sale on the dashboard.
export function useCart(reloadStock) {
  const navigate = useNavigate();
  const [lines, setLines] = useState([]);
  const [customer, setCustomer] = useState({ name: '', email: '' });
  const [payment, setPayment] = useState('CASH');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const change = (id, patch) => setLines((all) => all.map((l) => (l.variant_id === id ? { ...l, ...patch } : l)));

  return {
    lines, customer, setCustomer, payment, setPayment, error, busy, change,
    inCart: (id) => Number(lines.find((l) => l.variant_id === id)?.quantity) || 0,
    remove: (id) => setLines((all) => all.filter((l) => l.variant_id !== id)),
    clear: () => { setLines([]); setError(''); },
    step: (line, by) => change(line.variant_id, { quantity: Math.max(1, Math.min(line.available, (Number(line.quantity) || 0) + by)) }),
    add(group, variant) {
      setError('');
      setLines((all) => {
        const existing = all.find((l) => l.variant_id === variant.id);
        if (existing) return all.map((l) => (l === existing ? { ...l, quantity: Math.min(l.available, Number(l.quantity) + 1) } : l));
        return [...all, {
          variant_id: variant.id,
          name: `${group.product_name}${group.color ? ` · ${group.color}` : ''}`,
          size: variant.size,
          available: variant.quantity,
          quantity: 1,
          unit_price: group.selling_price || '', // the usual price, if one is set; the seller can change it
        }];
      });
    },
    async complete() {
      setError('');
      for (const l of lines) {
        const what = `${l.name} size ${l.size}`;
        if (!(Number(l.unit_price) > 0)) return setError(`Enter the selling price for ${what}`);
        if (!Number.isInteger(Number(l.quantity)) || Number(l.quantity) < 1) return setError(`Enter a quantity for ${what}`);
        if (Number(l.quantity) > l.available) return setError(`Only ${l.available} available of ${what}`);
      }
      setBusy(true);
      try {
        const invoice = await api('/invoices', {
          method: 'POST',
          body: {
            customer_name: customer.name,
            customer_email: customer.email,
            payment_method: payment,
            items: lines.map((l) => ({ variant_id: l.variant_id, quantity: Number(l.quantity), unit_price: Number(l.unit_price) })),
          },
        });
        navigate(`/invoices/${invoice.id}`);
      } catch (err) {
        setError(err.message);
        setBusy(false);
        reloadStock?.(); // quantities may have changed (someone else sold the same pair)
      }
    },
  };
}

export function CartPanel({ cart, emptyText = 'Click a size to add it here.' }) {
  const { fmt, settings } = useAuth();
  const total = cart.lines.reduce((sum, l) => sum + (Number(l.quantity) || 0) * (Number(l.unit_price) || 0), 0);
  const pairs = cart.lines.reduce((sum, l) => sum + (Number(l.quantity) || 0), 0);

  return (
    <>
      {cart.error && <div className="alert alert-error">{cart.error}</div>}
      {!cart.lines.length && <div className="cart-empty"><Icon name="cart" size={22} /><div>{emptyText}</div></div>}
      {cart.lines.map((l) => (
        <div className="cart-line" key={l.variant_id}>
          <div className="cart-title">
            <div><strong>{l.name}</strong><span className="tag">Size {l.size}</span></div>
            <button className="icon-btn" onClick={() => cart.remove(l.variant_id)} aria-label="Remove">×</button>
          </div>
          <div className="cart-inputs">
            <div className="stepper">
              <button type="button" onClick={() => cart.step(l, -1)} disabled={Number(l.quantity) <= 1}>−</button>
              <input type="number" min="1" max={l.available} step="1" value={l.quantity} onChange={(e) => cart.change(l.variant_id, { quantity: e.target.value })} aria-label="Quantity" />
              <button type="button" onClick={() => cart.step(l, 1)} disabled={Number(l.quantity) >= l.available}>+</button>
            </div>
            <div className="price-input">
              <span>{settings.currency}</span>
              <input type="number" min="0" step="0.01" placeholder="Price each" value={l.unit_price} onChange={(e) => cart.change(l.variant_id, { unit_price: e.target.value })} aria-label="Price each" />
            </div>
            <div className="cart-amount">{fmt((Number(l.quantity) || 0) * (Number(l.unit_price) || 0))}</div>
          </div>
        </div>
      ))}
      {cart.lines.length > 0 && (
        <div className="cart-foot">
          <div className="cart-customer">
            <input value={cart.customer.name} onChange={(e) => cart.setCustomer({ ...cart.customer, name: e.target.value })} placeholder="Customer name (optional)" aria-label="Customer name" />
            <input type="email" value={cart.customer.email} onChange={(e) => cart.setCustomer({ ...cart.customer, email: e.target.value })} placeholder="Customer email (optional)" aria-label="Customer email" />
          </div>
          <div className="section-label">Payment method</div>
          <div className="pay-methods">
            {settings.payment_methods.map((m) => (
              <button key={m.key} type="button" className={`pay-method ${cart.payment === m.key ? 'on' : ''}`} onClick={() => cart.setPayment(m.key)}>{m.label}</button>
            ))}
          </div>
          <div className="total-row"><span>Total · {pairs} pair{pairs === 1 ? '' : 's'}</span><strong>{fmt(total)}</strong></div>
          <button className="btn btn-primary btn-block" onClick={cart.complete} disabled={cart.busy}>{cart.busy ? 'Saving…' : 'Complete sale'}</button>
        </div>
      )}
    </>
  );
}
