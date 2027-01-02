import { useEffect, useMemo, useState } from 'react';
import { api, uploadImage } from '../api.js';
import { useAuth } from '../auth.jsx';
import Icon from '../components/Icon.jsx';
import ProductImage from '../components/ProductImage.jsx';
import { COMMON_SIZES, bySize, isShoeSize, sizeState } from '../stock.js';

const PAGE_SIZE = 10;
const TYPE_LABEL = { IN: 'Stock entered', SALE: 'Sold', ADJUST: 'Correction', VOID: 'Returned (canceled invoice)' };
const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();

function Modal({ title, wide, onClose, children }) {
  return (
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide ? 'modal-wide' : ''}`}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">×</button>
        </div>
        {children}
      </div>
    </div>
  );
}

// Photo chooser with a preview. The photo is uploaded by the form that contains it, when that form is saved.
function PhotoPicker({ image, file, onChange }) {
  const preview = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  return (
    <div className="photo-picker">
      <ProductImage image={image} src={preview} size={72} />
      <div>
        <label className="btn btn-small">
          {image || file ? 'Change photo' : 'Add photo'}
          <input type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => onChange(e.target.files[0] || null)} />
        </label>
        <div className="muted small">JPG or PNG. One photo per product, shown for all its sizes.</div>
      </div>
    </div>
  );
}

// One delivery = one product (and colour) with a run of sizes. Type how many pairs arrived under each size.
function ReceiveStock({ rows, initial, onClose, onDone }) {
  const { settings, fmt } = useAuth();
  const [form, setForm] = useState({ product_name: '', brand: '', category: '', color: '', unit_cost: '', selling_price: '', note: '', ...initial });
  const [qty, setQty] = useState({});
  const [extraSizes, setExtraSizes] = useState([]);
  const [newSize, setNewSize] = useState('');
  const [photo, setPhoto] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });
  const productNames = [...new Set(rows.map((r) => r.product_name))];
  const existingProduct = rows.find((r) => same(r.product_name, form.product_name));
  // What is already in stock for this product + colour, by size.
  const current = useMemo(() => {
    const map = {};
    for (const r of rows) if (same(r.product_name, form.product_name) && same(r.color, form.color)) map[r.size] = r.quantity;
    return map;
  }, [rows, form.product_name, form.color]);

  const sizes = [...new Set([...COMMON_SIZES, ...Object.keys(current), ...extraSizes])].sort(bySize);
  const lines = sizes.map((size) => ({ size, quantity: Number(qty[size]) || 0 })).filter((l) => l.quantity > 0);
  const pairs = lines.reduce((sum, l) => sum + l.quantity, 0);

  function addSize() {
    if (!isShoeSize(newSize)) return setError('A size is a number, like 35 or 42.5');
    const size = String(Number(newSize.trim().replace(',', '.')));
    setError('');
    setExtraSizes([...extraSizes, size]);
    setNewSize('');
  }

  async function submit(e) {
    e.preventDefault();
    if (!pairs) return setError('Type how many pairs arrived under at least one size');
    setBusy(true);
    setError('');
    try {
      const result = await api('/stock/receive', { method: 'POST', body: { ...form, sizes: lines } });
      let text = `Added ${pairs} pair${pairs === 1 ? '' : 's'} of ${form.product_name.trim()} (${lines.map((l) => `${l.size} × ${l.quantity}`).join(', ')}).`;
      if (photo) {
        try {
          await uploadImage(`/stock/products/${result.product_id}/image`, photo);
        } catch (err) {
          text += ` The photo was not saved: ${err.message}`;
        }
      }
      onDone(text);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <Modal title="Add product / receive stock" wide onClose={onClose}>
      <form onSubmit={submit}>
        {error && <div className="alert alert-error">{error}</div>}
        <div className="form-grid">
          <label className="field">Product
            <input list="product-names" value={form.product_name} onChange={set('product_name')} placeholder="e.g. Nike Air Max" autoFocus required />
            <datalist id="product-names">{productNames.map((n) => <option key={n} value={n} />)}</datalist>
          </label>
          <label className="field">Colour <span className="muted">(optional)</span>
            <input value={form.color} onChange={set('color')} placeholder="e.g. Black" />
          </label>
          <label className="field">Cost per pair ({settings.currency})
            <input type="number" min="0" step="0.01" value={form.unit_cost} onChange={set('unit_cost')} placeholder="0.00" />
          </label>
          <label className="field">Selling price ({settings.currency}) <span className="muted">(optional)</span>
            <input type="number" min="0" step="0.01" value={form.selling_price} onChange={set('selling_price')} placeholder={existingProduct?.selling_price ? `now ${existingProduct.selling_price}` : 'usual price'} />
          </label>
        </div>
        {existingProduct ? (
          <p className="hint">Existing product{[existingProduct.brand, existingProduct.category].filter(Boolean).length > 0 && ` (${[existingProduct.brand, existingProduct.category].filter(Boolean).join(' · ')})`}. The pairs you enter are added to what is already in stock.</p>
        ) : (
          <div className="form-grid">
            <label className="field">Brand <span className="muted">(optional)</span><input value={form.brand} onChange={set('brand')} placeholder="e.g. Nike" /></label>
            <label className="field">Category <span className="muted">(optional)</span><input value={form.category} onChange={set('category')} placeholder="e.g. Men, Women, Kids" /></label>
          </div>
        )}
        <PhotoPicker image={existingProduct?.image} file={photo} onChange={setPhoto} />

        <div className="section-label">Pairs received, by size</div>
        <div className="size-entry">
          {sizes.map((size) => (
            <label key={size} className={`size-cell ${Number(qty[size]) > 0 ? 'filled' : ''}`}>
              <span className="size-num">{size}</span>
              <input type="number" min="0" step="1" inputMode="numeric" placeholder="0" value={qty[size] || ''} onChange={(e) => setQty({ ...qty, [size]: e.target.value })} />
              <span className="size-has">{current[size] !== undefined ? `has ${current[size]}` : 'new'}</span>
            </label>
          ))}
          <div className="size-cell size-add">
            <span className="size-num">Other</span>
            <input value={newSize} onChange={(e) => setNewSize(e.target.value)} placeholder="size" onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addSize(); } }} />
            <button type="button" className="link" onClick={addSize}>+ add size</button>
          </div>
        </div>

        <label className="field">Note <span className="muted">(optional)</span>
          <input value={form.note} onChange={set('note')} placeholder="e.g. supplier or delivery number" />
        </label>

        <div className="modal-foot">
          <span className="muted">{pairs > 0 ? `${pairs} pair${pairs === 1 ? '' : 's'} in ${lines.length} size${lines.length === 1 ? '' : 's'}${Number(form.unit_cost) > 0 ? ` · ${fmt(pairs * Number(form.unit_cost))}` : ''}` : 'Nothing entered yet'}</span>
          <div className="actions">
            <button type="button" className="btn" onClick={onClose}>Cancel</button>
            <button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Add to stock'}</button>
          </div>
        </div>
      </form>
    </Modal>
  );
}

// Edit a row: the product's details and photo, plus (optionally) a correction of this size's quantity.
function EditRow({ row, onClose, onDone }) {
  const { settings } = useAuth();
  const [form, setForm] = useState({ name: row.product_name, brand: row.brand, category: row.category, selling_price: row.selling_price || '', color: row.color });
  const [photo, setPhoto] = useState(null);
  const [change, setChange] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });
  const delta = Number(change) || 0;
  const after = row.quantity + delta;

  async function submit(e) {
    e.preventDefault();
    if (delta !== 0 && !note.trim()) return setError('Write the reason for the quantity correction');
    if (after < 0) return setError(`Only ${row.quantity} in stock, cannot remove ${-delta}`);
    setBusy(true);
    setError('');
    try {
      await api(`/stock/products/${row.product_id}`, { method: 'PUT', body: { ...form, color_from: row.color, color_to: form.color } });
      if (photo) await uploadImage(`/stock/products/${row.product_id}/image`, photo);
      if (delta !== 0) await api(`/stock/variants/${row.id}/adjust`, { method: 'POST', body: { quantity_change: delta, note } });
      onDone(`${form.name} updated.`);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  async function removeProduct() {
    if (!window.confirm(`Delete ${row.product_name} and ALL its sizes from stock? This cannot be undone.`)) return;
    try {
      await api(`/stock/products/${row.product_id}`, { method: 'DELETE' });
      onDone(`${row.product_name} deleted.`);
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <Modal title="Edit product" wide onClose={onClose}>
      <form onSubmit={submit}>
        {error && <div className="alert alert-error">{error}</div>}
        <PhotoPicker image={row.image} file={photo} onChange={setPhoto} />
        <div className="form-grid">
          <label className="field">Name <input value={form.name} onChange={set('name')} required /></label>
          <label className="field">Brand <input value={form.brand} onChange={set('brand')} /></label>
          <label className="field">Category <input value={form.category} onChange={set('category')} /></label>
          <label className="field">Colour
            <input value={form.color} onChange={set('color')} placeholder="e.g. Black" />
          </label>
          <label className="field">Selling price ({settings.currency})
            <input type="number" min="0" step="0.01" value={form.selling_price} onChange={set('selling_price')} placeholder="optional" />
          </label>
        </div>
        <p className="muted small">The name, brand, category, price and photo apply to every size of this product. A colour change applies to every size that has {row.color ? `the colour ${row.color}` : 'no colour yet'}. The selling price only fills in the price at the till; the seller can still change it.</p>

        <div className="section-label">Quantity of size {row.size}{row.color && ` · ${row.color}`}</div>
        <div className="form-grid">
          <label className="field">Correction <span className="muted">(-2 removes two pairs, 3 adds three)</span>
            <input type="number" step="1" value={change} onChange={(e) => setChange(e.target.value)} placeholder="0 = no change" />
          </label>
          <label className="field">Reason <span className="muted">(needed for a correction)</span>
            <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. damaged, miscounted" />
          </label>
        </div>
        <p className="hint">In stock now: <strong>{row.quantity}</strong>{delta !== 0 && <> → after: <strong className={after < 0 ? 'text-danger' : ''}>{after}</strong></>}. For a new delivery use “Add Product” instead, so the cost is recorded.</p>

        <div className="modal-foot">
          <button type="button" className="link danger" onClick={removeProduct}>Delete whole product</button>
          <div className="actions">
            <button type="button" className="btn" onClick={onClose}>Cancel</button>
            <button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
          </div>
        </div>
      </form>
    </Modal>
  );
}

export default function Stock() {
  const { can, fmt } = useAuth();
  const manage = can('stock.manage');
  const [rows, setRows] = useState(null);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [dialog, setDialog] = useState(null); // { type: 'receive' | 'edit', ... }
  const [movements, setMovements] = useState(null);
  const [message, setMessage] = useState(null);

  const load = () => api('/stock').then(setRows).catch((err) => setMessage({ type: 'error', text: err.message }));
  const loadMovements = () => api('/stock/movements').then(setMovements).catch((err) => setMessage({ type: 'error', text: err.message }));
  useEffect(() => { load(); }, []);

  function done(text) {
    setDialog(null);
    setMessage({ type: 'success', text });
    load();
    if (movements) loadMovements();
  }

  async function removeRow(row) {
    const what = `${row.product_name} size ${row.size}${row.color ? ` (${row.color})` : ''}`;
    if (!window.confirm(`Delete ${what} from stock? This cannot be undone.`)) return;
    try {
      await api(`/stock/variants/${row.id}`, { method: 'DELETE' });
      done(`${what} deleted.`);
    } catch (err) {
      setMessage({ type: 'error', text: err.message });
    }
  }

  const all = rows || [];
  const visible = useMemo(() => {
    const words = search.toLowerCase().split(/\s+/).filter(Boolean);
    return all.filter((r) => {
      const text = `${r.product_name} ${r.brand} ${r.category} ${r.color} ${r.size}`.toLowerCase();
      return words.every((w) => text.includes(w));
    });
  }, [all, search]);
  const pages = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
  const current = Math.min(page, pages);
  const shown = visible.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);

  const showCost = all.some((r) => r.unit_cost !== undefined);
  const pairs = all.reduce((sum, r) => sum + r.quantity, 0);
  const value = all.reduce((sum, r) => sum + r.quantity * (r.unit_cost || 0), 0);
  const lowCount = all.filter((r) => sizeState(r.quantity) !== 'ok').length;
  const columns = 5 + (showCost ? 1 : 0) + (manage ? 1 : 0);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Stock Management</h1>
          <p className="page-sub">Manage shoes and stock. Each size of a product is its own line.</p>
        </div>
      </div>
      {message && <div className={`alert alert-${message.type}`}>{message.text}</div>}

      <div className="stats">
        <div className="stat"><div className="stat-label">Products</div><div className="stat-value">{new Set(all.map((r) => r.product_id)).size}</div></div>
        <div className="stat"><div className="stat-label">Pairs in stock</div><div className="stat-value">{pairs.toLocaleString('en-US')}</div></div>
        {showCost && <div className="stat"><div className="stat-label">Stock value (at cost)</div><div className="stat-value">{fmt(value)}</div></div>}
        <div className="stat"><div className="stat-label">Sizes low or out</div><div className={`stat-value ${lowCount ? 'text-warn' : ''}`}>{lowCount}</div></div>
      </div>

      <div className="toolbar">
        <input className="search search-wide" placeholder="Search by name, brand, colour or size…" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
        {manage && <button className="btn btn-primary btn-lg" onClick={() => setDialog({ type: 'receive', initial: {} })}>Add Product +</button>}
      </div>

      <section className="card table-card">
        <div className="table-wrap">
          <table className="stock-table">
            <thead>
              <tr>
                <th>Product</th><th>Size</th><th>Colour</th><th className="num">Quantity</th>
                {showCost && <th className="num">Cost</th>}
                <th className="num">Selling price</th>
                {manage && <th className="num">Actions</th>}
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.id}>
                  <td>
                    <div className="product-cell">
                      <ProductImage image={r.image} size={40} />
                      <div><strong>{r.product_name}</strong>{(r.brand || r.category) && <div className="muted small">{[r.brand, r.category].filter(Boolean).join(' · ')}</div>}</div>
                    </div>
                  </td>
                  <td data-label="Size"><strong>{r.size}</strong></td>
                  <td data-label="Colour">{r.color || '-'}</td>
                  <td className="num" data-label="Quantity">
                    {r.quantity === 0 ? <span className="badge badge-red">Out of stock</span> : r.quantity}
                    {sizeState(r.quantity) === 'low' && <span className="badge badge-amber">Low</span>}
                  </td>
                  {showCost && <td className="num" data-label="Cost">{fmt(r.unit_cost)}</td>}
                  <td className="num" data-label="Selling price">{r.selling_price ? fmt(r.selling_price) : <span className="muted">Not set</span>}</td>
                  {manage && (
                    <td className="num actions-cell">
                      <span className="row-actions">
                        <button className="action-btn" title="Add more pairs of this product" onClick={() => setDialog({ type: 'receive', initial: { product_name: r.product_name, color: r.color, unit_cost: r.unit_cost || '' } })}>+</button>
                        <button className="action-btn" title="Edit" aria-label="Edit" onClick={() => setDialog({ type: 'edit', row: r })}><Icon name="edit" size={16} /></button>
                        <button className="action-btn danger" title="Delete this size" aria-label="Delete" onClick={() => removeRow(r)}><Icon name="trash" size={16} /></button>
                      </span>
                    </td>
                  )}
                </tr>
              ))}
              {rows && !all.length && <tr><td colSpan={columns} className="muted empty-cell">{manage ? 'No stock yet. Click “Add Product” to enter your first product and its sizes.' : 'Nothing has been entered into stock yet.'}</td></tr>}
              {all.length > 0 && !visible.length && <tr><td colSpan={columns} className="muted empty-cell">Nothing matches “{search}”.</td></tr>}
            </tbody>
          </table>
        </div>
        {visible.length > 0 && (
          <div className="table-foot">
            <span className="muted">Showing {(current - 1) * PAGE_SIZE + 1}–{Math.min(current * PAGE_SIZE, visible.length)} of {visible.length} items</span>
            {pages > 1 && (
              <div className="page-buttons">
                <button disabled={current === 1} onClick={() => setPage(current - 1)} aria-label="Previous page">‹</button>
                {Array.from({ length: pages }, (_, i) => i + 1)
                  .filter((n) => n === 1 || n === pages || Math.abs(n - current) <= 1)
                  .map((n, i, list) => (
                    <span key={n}>
                      {i > 0 && n - list[i - 1] > 1 && <i>…</i>}
                      <button className={n === current ? 'on' : ''} onClick={() => setPage(n)}>{n}</button>
                    </span>
                  ))}
                <button disabled={current === pages} onClick={() => setPage(current + 1)} aria-label="Next page">›</button>
              </div>
            )}
          </div>
        )}
      </section>

      {manage && (
        <section className="card">
          <div className="card-head">
            <h2>Stock history</h2>
            <button className="btn btn-small" onClick={() => (movements ? setMovements(null) : loadMovements())}>{movements ? 'Hide' : 'Show last 200 changes'}</button>
          </div>
          {movements && (
            <div className="table-wrap">
              <table>
                <thead><tr><th>When</th><th>What</th><th>Product</th><th>Size</th><th className="num">Change</th><th>By</th><th>Note</th></tr></thead>
                <tbody>
                  {movements.map((m) => (
                    <tr key={m.id}>
                      <td>{m.created_at.slice(0, 16)}</td>
                      <td>{TYPE_LABEL[m.type]}</td>
                      <td>{m.product_name}{m.color && ` · ${m.color}`}</td>
                      <td>{m.size}</td>
                      <td className={`num ${m.quantity_change > 0 ? 'text-ok' : 'text-danger'}`}>{m.quantity_change > 0 ? `+${m.quantity_change}` : m.quantity_change}</td>
                      <td>{m.user_name}</td>
                      <td>{m.note}</td>
                    </tr>
                  ))}
                  {!movements.length && <tr><td colSpan="7" className="muted">No changes yet.</td></tr>}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {dialog?.type === 'receive' && <ReceiveStock rows={all} initial={dialog.initial} onClose={() => setDialog(null)} onDone={done} />}
      {dialog?.type === 'edit' && <EditRow row={dialog.row} onClose={() => setDialog(null)} onDone={done} />}
    </>
  );
}
