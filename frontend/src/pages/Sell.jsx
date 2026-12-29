import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api.js';
import { groupStock, matches } from '../stock.js';
import { useAuth } from '../auth.jsx';
import { CartPanel, useCart } from '../components/SaleCart.jsx';
import ProductImage from '../components/ProductImage.jsx';

export default function Sell() {
  const { fmt } = useAuth();
  const [stock, setStock] = useState(null);
  const [search, setSearch] = useState('');
  const [loadError, setLoadError] = useState('');

  const loadStock = () => api('/stock').then(setStock).catch((err) => setLoadError(err.message));
  useEffect(() => { loadStock(); }, []);
  const cart = useCart(loadStock);
  const cartRef = useRef(null);
  const cartPairs = cart.lines.reduce((sum, l) => sum + (Number(l.quantity) || 0), 0);

  // Only products that have at least one pair to sell; sold-out sizes stay visible but cannot be picked.
  const groups = useMemo(() => groupStock(stock || []).filter((g) => g.pairs > 0), [stock]);
  const visible = groups.filter((g) => matches(g, search));

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Sell</h1>
          <p className="page-sub">Find the shoe, click the size the customer wants, then type the price.</p>
        </div>
      </div>
      {loadError && <div className="alert alert-error">{loadError}</div>}
      <div className="pos">
        <div className="pos-catalog">
          <input className="search search-big" placeholder="Search product, brand, colour or size…" value={search} onChange={(e) => setSearch(e.target.value)} autoFocus />
          {stock && !groups.length && <div className="card empty"><h2>Nothing to sell yet</h2><p className="muted">There is no stock. Stock has to be entered before it can be sold.</p></div>}
          {groups.length > 0 && !visible.length && <div className="card empty"><p className="muted">Nothing matches “{search}”.</p></div>}
          {visible.map((g) => (
            <section className="card product product-row" key={g.key}>
              <div className="product-photo"><ProductImage image={g.image} size={64} /></div>
              <div className="product-body">
              <div className="product-head">
                <div>
                  <div className="product-name">{g.product_name}{g.color && <span className="tag">{g.color}</span>}</div>
                  {(g.brand || g.category) && <div className="muted small">{[g.brand, g.category].filter(Boolean).join(' · ')}</div>}
                </div>
                <div className="product-meta">{g.selling_price && <strong className="price">{fmt(g.selling_price)}</strong>}<span className="muted">{g.pairs} pair{g.pairs === 1 ? '' : 's'} available</span></div>
              </div>
              <div className="sizes">
                {g.variants.map((v) => {
                  const left = v.quantity - cart.inCart(v.id);
                  return (
                    <button
                      key={v.id}
                      type="button"
                      className={`size-chip pick ${v.quantity === 0 ? 'out' : ''} ${cart.inCart(v.id) ? 'picked' : ''}`}
                      disabled={left <= 0}
                      onClick={() => cart.add(g, v)}
                    >
                      <span className="size-num">{v.size}</span>
                      <span className="size-qty">{v.quantity === 0 ? 'sold out' : `${left} left`}</span>
                    </button>
                  );
                })}
              </div>
              </div>
            </section>
          ))}
        </div>

        <aside className="card cart" ref={cartRef}>
          <div className="card-head">
            <h2>Current sale</h2>
            {cart.lines.length > 0 && <button className="link danger" onClick={cart.clear}>Clear</button>}
          </div>
          <CartPanel cart={cart} emptyText="Click a size on the left to add it here." />
        </aside>
      </div>
      {cart.lines.length > 0 && (
        <button className="cart-jump" onClick={() => cartRef.current?.scrollIntoView({ behavior: 'smooth' })}>
          View cart · {cartPairs} pair{cartPairs === 1 ? '' : 's'} ↓
        </button>
      )}
    </>
  );
}
