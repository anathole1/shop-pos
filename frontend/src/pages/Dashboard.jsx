import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { groupStock, matches } from '../stock.js';
import Icon from '../components/Icon.jsx';
import LineChart from '../components/LineChart.jsx';
import ProductImage from '../components/ProductImage.jsx';
import { CartPanel, useCart } from '../components/SaleCart.jsx';

const SERIES_NOW = '#257de0';
const SERIES_BEFORE = '#00b894';

const weekday = (date) => new Date(`${date}T00:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' });

// "+12.5% from yesterday". Returns null when there is nothing to compare with.
function Delta({ now, before, versus }) {
  if (!(before > 0)) return <div className="delta muted">{now ? 'No earlier sales to compare with' : 'No sales in this period'}</div>;
  const pct = ((now - before) / before) * 100;
  const up = pct >= 0;
  return (
    <div className="delta">
      <span className={up ? 'delta-up' : 'delta-down'}><Icon name={up ? 'up' : 'down'} size={13} />{Math.abs(pct).toFixed(1)}%</span>
      <span className="muted">from {versus}</span>
    </div>
  );
}

const PERIODS = [
  { key: 'today', label: 'Today', versus: 'yesterday' },
  { key: 'week', label: 'Last 7 days', versus: 'the 7 days before' },
  { key: 'month', label: 'Last 30 days', versus: 'the 30 days before' },
];

function StatCard({ label, value, icon, tone, now, before, versus, note }) {
  return (
    <div className="stat stat-rich">
      <div className="stat-top">
        <div>
          <div className="stat-label">{label}</div>
          <div className="stat-value">{value}</div>
        </div>
        <span className={`stat-icon tone-${tone}`}><Icon name={icon} size={20} /></span>
      </div>
      {note ? <div className="delta muted">{note}</div> : <Delta now={now} before={before} versus={versus} />}
    </div>
  );
}

// Sell without leaving the dashboard: search, click a size, type the price.
function QuickSale() {
  const [stock, setStock] = useState(null);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const loadStock = () => api('/stock').then(setStock).catch(() => setStock([]));
  useEffect(() => { loadStock(); }, []);
  const cart = useCart(loadStock);

  const groups = useMemo(() => groupStock(stock || []).filter((g) => g.pairs > 0), [stock]);
  const categories = [...new Set(groups.map((g) => g.category).filter(Boolean))].sort();
  const visible = groups.filter((g) => (!category || g.category === category) && matches(g, search));

  return (
    <aside className="card quick">
      <div className="card-head">
        <h2>Quick sale</h2>
        {cart.lines.length > 0 && <button className="link danger" onClick={cart.clear}>Clear</button>}
      </div>
      <input className="search" placeholder="Search products…" value={search} onChange={(e) => setSearch(e.target.value)} />
      {categories.length > 0 && (
        <div className="chips">
          <button className={`chip ${category === '' ? 'on' : ''}`} onClick={() => setCategory('')}>All</button>
          {categories.map((c) => <button key={c} className={`chip ${category === c ? 'on' : ''}`} onClick={() => setCategory(c)}>{c}</button>)}
        </div>
      )}
      <div className="quick-list">
        {stock && !groups.length && <p className="muted small">There is no stock to sell yet.</p>}
        {groups.length > 0 && !visible.length && <p className="muted small">Nothing matches.</p>}
        {visible.slice(0, 5).map((g) => (
          <div className="quick-product" key={g.key}>
            <div className="quick-name product-cell"><ProductImage image={g.image} size={30} /><span>{g.product_name}{g.color && <span className="tag">{g.color}</span>}</span></div>
            <div className="sizes">
              {g.variants.filter((v) => v.quantity > 0).map((v) => (
                <button key={v.id} type="button" className={`size-chip mini ${cart.inCart(v.id) ? 'picked' : ''}`} disabled={v.quantity - cart.inCart(v.id) <= 0} onClick={() => cart.add(g, v)} title={`${v.quantity - cart.inCart(v.id)} left`}>
                  <span className="size-num">{v.size}</span>
                </button>
              ))}
            </div>
          </div>
        ))}
        {visible.length > 5 && <p className="muted small">{visible.length - 5} more product(s). Search to narrow down, or open <Link to="/sell">Sell</Link>.</p>}
      </div>
      <div className="section-label">Cart ({cart.lines.length} item{cart.lines.length === 1 ? '' : 's'})</div>
      <CartPanel cart={cart} emptyText="Click a size above to add it." />
    </aside>
  );
}

export default function Dashboard() {
  const { user, can, fmt } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [mode, setMode] = useState('week');
  const [period, setPeriod] = useState('month');

  useEffect(() => {
    const load = () => api(`/reports/dashboard?period=${period}`).then(setData).catch((err) => setError(err.message));
    load();
    const timer = setInterval(load, 60000); // keep the figures fresh while the screen stays open
    return () => clearInterval(timer);
  }, [period]);

  const chart = useMemo(() => {
    if (!data) return null;
    if (mode === 'week') {
      return {
        caption: 'Sales per day, last 7 days compared with the 7 days before',
        labels: data.week.map((d) => weekday(d.date)),
        tickEvery: 1,
        series: [
          { name: 'Last 7 days', color: SERIES_NOW, values: data.week.map((d) => d.total) },
          { name: '7 days before', color: SERIES_BEFORE, values: data.previous_week.map((d) => d.total) },
        ],
      };
    }
    return {
      caption: 'Sales per hour, today compared with yesterday',
      labels: data.hours_today.map((_, h) => `${String(h).padStart(2, '0')}:00`),
      tickEvery: 4,
      series: [
        { name: 'Today', color: SERIES_NOW, values: data.hours_today.map((v, h) => (h <= data.hour ? v : null)) },
        { name: 'Yesterday', color: SERIES_BEFORE, values: data.hours_yesterday },
      ],
    };
  }, [data, mode]);

  const p = data?.period;
  const versus = PERIODS.find((x) => x.key === period).versus;
  const quick = can('sales.create');

  return (
    <div className={quick ? 'dash with-quick' : 'dash'}>
      <div className="dash-main">
        <div className="page-head">
          <div>
            <h1>Dashboard</h1>
            <p className="page-sub">Welcome back, {user.name.split(' ')[0]}. Here is an overview of your business.</p>
          </div>
          <select className="period-select" value={period} onChange={(e) => setPeriod(e.target.value)} aria-label="Period for the figures">
            {PERIODS.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}
          </select>
        </div>
        {error && <div className="alert alert-error">{error}</div>}
        {!data && !error && <p className="muted">Loading…</p>}

        {data && (
          <>
            <div className="stats">
              <StatCard label="Total sales" value={fmt(p.total)} icon="cart" tone="green" now={p.total} before={p.previous_total} versus={versus} />
              <StatCard label="Total products" value={data.inventory.products} icon="tag" tone="blue" note="Different shoe models" />
              <StatCard label="Total stock" value={Number(data.inventory.pairs).toLocaleString('en-US')} icon="box" tone="violet" note="Pairs in stock now" />
              <StatCard label="Profit" value={fmt(p.profit)} icon="chart" tone="amber" now={p.profit} before={p.previous_profit} versus={versus} />
            </div>

            <div className="dash-grid">
              <section className="card">
                <div className="card-head">
                  <h2>Sales overview</h2>
                  <div className="toggle">
                    <button className={mode === 'today' ? 'on' : ''} onClick={() => setMode('today')}>Today</button>
                    <button className={mode === 'week' ? 'on' : ''} onClick={() => setMode('week')}>Week</button>
                  </div>
                </div>
                <LineChart {...chart} format={fmt} />
              </section>

              <section className="card">
                <div className="card-head"><h2>Most sold products</h2><span className="muted small">Last 7 days</span></div>
                {!data.top_products.length && <p className="muted">Nothing sold in the last 7 days.</p>}
                {data.top_products.map((p) => (
                  <div className="row-item" key={p.product_name}>
                    <span className="row-icon"><Icon name="tag" /></span>
                    <div className="row-main"><strong>{p.product_name}</strong><span className="muted small">{p.quantity} pair{p.quantity === 1 ? '' : 's'}</span></div>
                    <div className="row-side">
                      <strong>{fmt(p.revenue)}</strong>
                      {p.previous > 0 ? (
                        <span className={`small ${p.revenue >= p.previous ? 'delta-up' : 'delta-down'}`}>
                          <Icon name={p.revenue >= p.previous ? 'up' : 'down'} size={12} />{Math.abs(((p.revenue - p.previous) / p.previous) * 100).toFixed(0)}%
                        </span>
                      ) : <span className="muted small">new</span>}
                    </div>
                  </div>
                ))}
              </section>

              <section className="card">
                <div className="card-head"><h2>Recent sales</h2>{can('invoices.view') && <Link className="small" to="/invoices">View all</Link>}</div>
                {!data.recent_invoices.length && <p className="muted">No sales yet.</p>}
                {data.recent_invoices.map((inv) => (
                  <Link className="row-item row-link" key={inv.id} to={`/invoices/${inv.id}`}>
                    <span className="row-icon tone-blue"><Icon name="file" /></span>
                    <div className="row-main"><strong>{inv.invoice_number}</strong><span className="muted small">{inv.created_at.slice(0, 16)} • {inv.payment_label}</span></div>
                    <div className="row-side">
                      <strong>{fmt(inv.total)}</strong>
                      <span className={`badge ${inv.status === 'PAID' ? 'badge-green' : 'badge-red'}`}>{inv.status === 'PAID' ? 'Completed' : 'Canceled'}</span>
                    </div>
                  </Link>
                ))}
              </section>

              <section className="card">
                <div className="card-head"><h2>Low stock alert</h2>{can('stock.view', 'stock.manage') && <Link className="small" to="/stock">Manage stock</Link>}</div>
                {!data.stock_alerts.length && <p className="muted">Every size has more than 2 pairs in stock.</p>}
                {data.stock_alerts.map((a) => (
                  <div className={`alert-row ${a.quantity === 0 ? 'critical' : 'low'}`} key={a.id}>
                    <span className="alert-icon"><Icon name="alert" /></span>
                    <div className="row-main">
                      <strong>{a.product_name}{a.color && ` · ${a.color}`} · size {a.size}</strong>
                      <span className="small">{a.quantity === 0 ? 'Out of stock' : `Low: ${a.quantity} pair${a.quantity === 1 ? '' : 's'} left`}</span>
                    </div>
                  </div>
                ))}
                {data.stock_alert_count > data.stock_alerts.length && <p className="muted small">and {data.stock_alert_count - data.stock_alerts.length} more on the Stock screen.</p>}
              </section>
            </div>
          </>
        )}
      </div>
      {quick && <QuickSale />}
    </div>
  );
}
