import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, query } from '../api.js';
import { useAuth } from '../auth.jsx';
import Icon from '../components/Icon.jsx';
import LineChart from '../components/LineChart.jsx';

const REPORTS = [
  { key: 'daily', title: 'Daily Sales', sub: 'View daily sales report', icon: 'file', tone: 'blue' },
  { key: 'monthly', title: 'Monthly Sales', sub: 'View monthly report', icon: 'chart', tone: 'amber' },
  { key: 'profit', title: 'Profit & Loss', sub: 'View profit report', icon: 'money', tone: 'violet' },
  { key: 'best', title: 'Best Sellers', sub: 'Top products', icon: 'tag', tone: 'amber' },
  { key: 'stock', title: 'Stock Report', sub: 'Stock status', icon: 'box', tone: 'green' },
  { key: 'movement', title: 'Stock Movement', sub: 'Stock history', icon: 'sliders', tone: 'blue' },
];

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MOVE_LABEL = { IN: 'Stock entered', SALE: 'Sold', ADJUST: 'Correction', VOID: 'Returned (canceled invoice)' };
const STATUS_LABEL = { ok: 'In stock', low: 'Low', out: 'Out of stock' };

function Stat({ label, value, tone }) {
  return <div className="stat"><div className="stat-label">{label}</div><div className={`stat-value ${tone || ''}`}>{value}</div></div>;
}

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const pct = (part, whole) => (whole > 0 ? `${((part / whole) * 100).toFixed(1)}%` : '-');

// Ready-made date ranges, counted back from the shop's "today".
function presetRange(key, today) {
  const end = new Date(`${today}T12:00:00`);
  const start = new Date(end);
  if (key === 'week') start.setDate(end.getDate() - 6);
  if (key === 'month') start.setDate(1);
  if (key === 'last-month') {
    start.setMonth(end.getMonth() - 1, 1);
    end.setDate(0); // last day of the previous month
  }
  if (key === 'year') start.setMonth(0, 1);
  return { from: iso(start), to: iso(end) };
}

const PRESETS = [
  { key: 'week', label: 'Last 7 days' },
  { key: 'month', label: 'This month' },
  { key: 'last-month', label: 'Last month' },
  { key: 'year', label: 'This year' },
];

// Saves rows as a .csv file that opens in Excel.
function downloadCsv(filename, header, rows) {
  const cell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const text = [header, ...rows].map((r) => r.map(cell).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([`\ufeff${text}`], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function ExportPrint({ onExport, disabled, children }) {
  return (
    <div className="actions">
      {children}
      <button className="btn" onClick={onExport} disabled={disabled}><Icon name="download" size={15} /> Export</button>
      <button className="btn btn-primary" onClick={() => window.print()}>Print</button>
    </div>
  );
}

// A from/to date range with quick choices. The shop's own "today" comes from the server,
// so ranges are right whatever this computer's clock says.
function useRange(initial = 'month') {
  const [range, setRange] = useState(null);
  const [preset, setPreset] = useState(initial);
  const [error, setError] = useState('');
  const choose = (key) => {
    setPreset(key);
    api('/reports/daily').then((d) => setRange(presetRange(key, d.date))).catch((err) => setError(err.message));
  };
  useEffect(() => { choose(initial); }, []);
  return {
    range, preset, error, choose,
    ready: Boolean(range?.from && range?.to),
    custom: (patch) => { setPreset(''); setRange({ ...range, ...patch }); },
  };
}

function RangeBar({ r }) {
  return (
    <div className="filters">
      <div className="chips">
        {PRESETS.map((p) => <button key={p.key} className={`chip ${r.preset === p.key ? 'on' : ''}`} onClick={() => r.choose(p.key)}>{p.label}</button>)}
      </div>
      <label className="field">From <input type="date" value={r.range?.from || ''} onChange={(e) => r.custom({ from: e.target.value })} /></label>
      <label className="field">To <input type="date" value={r.range?.to || ''} onChange={(e) => r.custom({ to: e.target.value })} /></label>
    </div>
  );
}

// Loads /reports/range for the chosen dates.
function useRangeReport(r) {
  const [report, setReport] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!r.ready) return;
    setError('');
    api(`/reports/range${query(r.range)}`).then(setReport).catch((err) => setError(err.message));
  }, [r.range]);
  return { report, error: error || r.error };
}

function Payments({ rows, fmt }) {
  if (!rows.length) return null;
  return (
    <section className="card">
      <h2>By payment method</h2>
      <table>
        <thead><tr><th>Payment</th><th className="num">Invoices</th><th className="num">Total</th></tr></thead>
        <tbody>{rows.map((p) => <tr key={p.payment_method}><td>{p.label}</td><td className="num">{p.invoice_count}</td><td className="num">{fmt(p.total)}</td></tr>)}</tbody>
      </table>
    </section>
  );
}

/* ------------------------------ Daily sales ------------------------------ */
function Daily() {
  const { fmt } = useAuth();
  const [params, setParams] = useSearchParams();
  const date = params.get('date') || '';
  const [report, setReport] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    setError('');
    setNotice('');
    api(`/reports/daily${query({ date })}`).then(setReport).catch((err) => setError(err.message));
  }, [date]);

  async function sendNow() {
    setNotice('Sending…');
    try {
      const result = await api('/reports/daily/send', { method: 'POST', body: { date: report.date } });
      setNotice(result.status === 'sent' ? 'Report emailed.' : `Report not emailed: ${result.error}`);
    } catch (err) {
      setNotice(err.message);
    }
  }

  const exportCsv = () => downloadCsv(
    `daily-sales-${report.date}.csv`,
    ['Item', 'Colour', 'Size', 'Pairs sold', 'Amount', 'Cost', 'Profit'],
    report.items.map((it) => [it.product_name, it.color, it.size, it.quantity, it.revenue, it.cost, (it.revenue - it.cost).toFixed(2)])
  );

  const s = report?.summary;
  return (
    <>
      <div className="toolbar no-print">
        <div className="filters">
          <label className="field">Day <input type="date" value={report?.date || date} onChange={(e) => setParams(e.target.value ? { view: 'daily', date: e.target.value } : { view: 'daily' })} /></label>
        </div>
        <ExportPrint onExport={exportCsv} disabled={!report?.items.length}>
          <button className="btn" onClick={sendNow} disabled={!report}>Email this report</button>
        </ExportPrint>
      </div>
      <p className="muted small no-print">This report is emailed automatically every day at 23:59. The figures below are always up to date.</p>
      {error && <div className="alert alert-error">{error}</div>}
      {notice && <div className="alert alert-info no-print">{notice}</div>}

      {report && (
        <>
          <p className="print-only">Daily sales report for {report.date}</p>
          <div className="stats">
            <Stat label="Total sold" value={fmt(s.total)} />
            <Stat label="Invoices" value={s.invoice_count} />
            <Stat label="Pairs sold" value={s.items_sold} />
            <Stat label="Cost of pairs sold" value={fmt(s.cost)} />
            <Stat label="Profit" value={fmt(s.profit)} />
            {s.voided_count > 0 && <Stat label="Canceled invoices" value={s.voided_count} />}
          </div>

          <section className="card">
            <h2>What was sold</h2>
            <div className="table-wrap">
              <table>
                <thead><tr><th>Item</th><th>Size</th><th className="num">Pairs sold</th><th className="num">Price each</th><th className="num">Amount</th><th className="num">Cost</th><th className="num">Profit</th></tr></thead>
                <tbody>
                  {report.items.map((it, i) => (
                    <tr key={i}>
                      <td>{it.product_name}{it.color && <span className="muted"> · {it.color}</span>}</td>
                      <td>{it.size}</td>
                      <td className="num">{it.quantity}</td>
                      <td className="num">{it.min_price === it.max_price ? fmt(it.min_price) : `${fmt(it.min_price)} to ${fmt(it.max_price)}`}</td>
                      <td className="num">{fmt(it.revenue)}</td>
                      <td className="num">{fmt(it.cost)}</td>
                      <td className="num">{fmt(it.revenue - it.cost)}</td>
                    </tr>
                  ))}
                  {!report.items.length && <tr><td colSpan="7" className="muted">Nothing was sold on this day.</td></tr>}
                </tbody>
                {report.items.length > 0 && (
                  <tfoot><tr><td colSpan="2">Total</td><td className="num">{s.items_sold}</td><td /><td className="num">{fmt(s.total)}</td><td className="num">{fmt(s.cost)}</td><td className="num">{fmt(s.profit)}</td></tr></tfoot>
                )}
              </table>
            </div>
          </section>

          <div className="two-col">
            <Payments rows={report.payments} fmt={fmt} />
            {report.cashiers.length > 0 && (
              <section className="card">
                <h2>By seller</h2>
                <table>
                  <thead><tr><th>Seller</th><th className="num">Invoices</th><th className="num">Total sold</th></tr></thead>
                  <tbody>{report.cashiers.map((c) => <tr key={c.name}><td>{c.name}</td><td className="num">{c.invoice_count}</td><td className="num">{fmt(c.total)}</td></tr>)}</tbody>
                </table>
              </section>
            )}
          </div>

          {report.invoices.length > 0 && (
            <section className="card">
              <h2>Invoices of the day</h2>
              <table>
                <thead><tr><th>Invoice</th><th>Time</th><th>Sold by</th><th>Customer</th><th>Payment</th><th className="num">Total</th></tr></thead>
                <tbody>
                  {report.invoices.map((inv) => (
                    <tr key={inv.id} className={inv.status === 'VOID' ? 'voided' : ''}>
                      <td><Link to={`/invoices/${inv.id}`}>{inv.invoice_number}</Link>{inv.status === 'VOID' && <span className="badge badge-red"> Canceled</span>}</td>
                      <td>{inv.created_at.slice(11, 16)}</td>
                      <td>{inv.cashier_name}</td>
                      <td>{inv.customer_name || '-'}</td>
                      <td>{inv.payment_label}</td>
                      <td className="num">{fmt(inv.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}
        </>
      )}
    </>
  );
}

/* ------------------------------ Monthly sales ------------------------------ */
function Monthly() {
  const { fmt } = useAuth();
  const [year, setYear] = useState('');
  const [report, setReport] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    setError('');
    api(`/reports/monthly${query({ year })}`).then(setReport).catch((err) => setError(err.message));
  }, [year]);

  const exportCsv = () => downloadCsv(
    `monthly-sales-${report.year}.csv`,
    ['Month', 'Invoices', 'Pairs sold', 'Total sold', 'Cost', 'Profit'],
    report.months.map((m, i) => [`${MONTH_NAMES[i]} ${report.year}`, m.invoice_count, m.items_sold, m.total, m.cost, (m.total - m.cost).toFixed(2)])
  );

  const s = report?.summary;
  const years = report ? Array.from({ length: 6 }, (_, i) => report.this_year - i) : [];
  const best = report ? report.months.reduce((a, b) => (b.total > a.total ? b : a)) : null;

  return (
    <>
      <div className="toolbar no-print">
        <div className="filters">
          <label className="field">Year
            <select value={report?.year || ''} onChange={(e) => setYear(e.target.value)}>
              {years.map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
          </label>
        </div>
        <ExportPrint onExport={exportCsv} disabled={!s?.invoice_count} />
      </div>
      {error && <div className="alert alert-error">{error}</div>}

      {report && (
        <>
          <p className="print-only">Monthly sales report for {report.year}</p>
          <div className="stats">
            <Stat label={`Total sold in ${report.year}`} value={fmt(s.total)} />
            <Stat label="Invoices" value={s.invoice_count} />
            <Stat label="Pairs sold" value={s.items_sold} />
            <Stat label="Profit" value={fmt(s.profit)} />
            <Stat label="Best month" value={best.total > 0 ? MONTH_NAMES[Number(best.month.slice(5)) - 1] : '-'} />
          </div>

          <section className="card no-print">
            <h2>Sales per month</h2>
            <LineChart
              caption={`Sales per month in ${report.year}`}
              labels={MONTH_NAMES.map((m) => m.slice(0, 3))}
              series={[{ name: 'Total sold', color: '#257de0', values: report.months.map((m) => m.total) }]}
              format={fmt}
            />
          </section>

          <section className="card">
            <h2>Month by month</h2>
            <div className="table-wrap">
              <table>
                <thead><tr><th>Month</th><th className="num">Invoices</th><th className="num">Pairs sold</th><th className="num">Total sold</th><th className="num">Cost</th><th className="num">Profit</th></tr></thead>
                <tbody>
                  {report.months.map((m, i) => (
                    <tr key={m.month} className={m.invoice_count ? '' : 'voided'}>
                      <td>{MONTH_NAMES[i]}</td>
                      <td className="num">{m.invoice_count}</td><td className="num">{m.items_sold}</td>
                      <td className="num">{fmt(m.total)}</td><td className="num">{fmt(m.cost)}</td><td className="num">{fmt(m.total - m.cost)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot><tr><td>Total</td><td className="num">{s.invoice_count}</td><td className="num">{s.items_sold}</td><td className="num">{fmt(s.total)}</td><td className="num">{fmt(s.cost)}</td><td className="num">{fmt(s.profit)}</td></tr></tfoot>
              </table>
            </div>
          </section>
        </>
      )}
    </>
  );
}

/* ------------------------------ Profit & loss ------------------------------ */
function ProfitLoss() {
  const { fmt } = useAuth();
  const r = useRange('month');
  const { report, error } = useRangeReport(r);

  const exportCsv = () => downloadCsv(
    `profit-${report.from}-to-${report.to}.csv`,
    ['Product', 'Pairs sold', 'Sales', 'Cost', 'Profit', 'Margin'],
    report.best_sellers.map((b) => [b.product_name, b.quantity, b.revenue, b.cost, (b.revenue - b.cost).toFixed(2), pct(b.revenue - b.cost, b.revenue)])
  );

  const s = report?.summary;
  const products = report ? [...report.best_sellers].sort((a, b) => (b.revenue - b.cost) - (a.revenue - a.cost)) : [];

  return (
    <>
      <div className="toolbar no-print">
        <RangeBar r={r} />
        <ExportPrint onExport={exportCsv} disabled={!products.length} />
      </div>
      {error && <div className="alert alert-error">{error}</div>}

      {report && (
        <>
          <p className="print-only">Profit &amp; loss from {report.from} to {report.to}</p>
          <div className="stats">
            <Stat label="Sales" value={fmt(s.total)} />
            <Stat label="Cost of pairs sold" value={fmt(s.cost)} />
            <Stat label={s.profit < 0 ? 'Loss' : 'Profit'} value={fmt(s.profit)} tone={s.profit < 0 ? 'text-danger' : 'text-ok'} />
            <Stat label="Profit margin" value={pct(s.profit, s.total)} />
          </div>
          <p className="muted small">Profit here is sales minus what the sold pairs cost you. Other expenses such as rent, salaries and transport are not recorded in the system, so they are not deducted.</p>

          <section className="card">
            <h2>Profit by product</h2>
            <div className="table-wrap">
              <table>
                <thead><tr><th>Product</th><th className="num">Pairs sold</th><th className="num">Sales</th><th className="num">Cost</th><th className="num">Profit</th><th className="num">Margin</th></tr></thead>
                <tbody>
                  {products.map((b) => (
                    <tr key={b.product_name}>
                      <td>{b.product_name}</td><td className="num">{b.quantity}</td>
                      <td className="num">{fmt(b.revenue)}</td><td className="num">{fmt(b.cost)}</td>
                      <td className={`num ${b.revenue - b.cost < 0 ? 'text-danger' : ''}`}>{fmt(b.revenue - b.cost)}</td>
                      <td className="num">{pct(b.revenue - b.cost, b.revenue)}</td>
                    </tr>
                  ))}
                  {!products.length && <tr><td colSpan="6" className="muted">No sales in this period.</td></tr>}
                </tbody>
                {products.length > 0 && (
                  <tfoot><tr><td>Total</td><td className="num">{s.items_sold}</td><td className="num">{fmt(s.total)}</td><td className="num">{fmt(s.cost)}</td><td className="num">{fmt(s.profit)}</td><td className="num">{pct(s.profit, s.total)}</td></tr></tfoot>
                )}
              </table>
            </div>
          </section>

          {report.days.length > 0 && (
            <section className="card">
              <h2>Profit by day</h2>
              <div className="table-wrap">
                <table>
                  <thead><tr><th>Day</th><th className="num">Invoices</th><th className="num">Sales</th><th className="num">Cost</th><th className="num">Profit</th></tr></thead>
                  <tbody>
                    {report.days.map((d) => (
                      <tr key={d.day}>
                        <td><Link to={`/reports?view=daily&date=${d.day}`}>{d.day}</Link></td>
                        <td className="num">{d.invoice_count}</td>
                        <td className="num">{fmt(d.total)}</td><td className="num">{fmt(d.cost)}</td><td className="num">{fmt(d.total - d.cost)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </>
      )}
    </>
  );
}

/* ------------------------------ Best sellers ------------------------------ */
function BestSellers() {
  const { fmt } = useAuth();
  const r = useRange('month');
  const { report, error } = useRangeReport(r);

  const exportCsv = () => downloadCsv(
    `best-sellers-${report.from}-to-${report.to}.csv`,
    ['Rank', 'Product', 'Pairs sold', 'Amount'],
    report.best_sellers.map((b, i) => [i + 1, b.product_name, b.quantity, b.revenue])
  );

  const top = report?.best_sellers[0];
  const totalPairs = report?.summary.items_sold || 0;

  return (
    <>
      <div className="toolbar no-print">
        <RangeBar r={r} />
        <ExportPrint onExport={exportCsv} disabled={!report?.best_sellers.length} />
      </div>
      {error && <div className="alert alert-error">{error}</div>}

      {report && (
        <>
          <p className="print-only">Best sellers from {report.from} to {report.to}</p>
          <div className="stats">
            <Stat label="Best seller" value={top ? top.product_name : '-'} />
            <Stat label="Pairs sold" value={totalPairs} />
            <Stat label="Products sold" value={report.best_sellers.length} />
            <Stat label="Total sold" value={fmt(report.summary.total)} />
          </div>

          <div className="two-col">
            <section className="card">
              <h2>Top products</h2>
              <div className="table-wrap">
                <table>
                  <thead><tr><th>#</th><th>Product</th><th className="num">Pairs sold</th><th className="num">Share</th><th className="num">Amount</th></tr></thead>
                  <tbody>
                    {report.best_sellers.map((b, i) => (
                      <tr key={b.product_name}><td>{i + 1}</td><td>{b.product_name}</td><td className="num">{b.quantity}</td><td className="num">{pct(b.quantity, totalPairs)}</td><td className="num">{fmt(b.revenue)}</td></tr>
                    ))}
                    {!report.best_sellers.length && <tr><td colSpan="5" className="muted">No sales in this period.</td></tr>}
                  </tbody>
                </table>
              </div>
            </section>
            {report.best_sizes.length > 0 && (
              <section className="card">
                <h2>Top sizes</h2>
                <p className="muted small">Which sizes sell fastest, to help decide what to reorder.</p>
                <div className="table-wrap">
                  <table>
                    <thead><tr><th>Product</th><th>Size</th><th className="num">Pairs sold</th><th className="num">Amount</th></tr></thead>
                    <tbody>
                      {report.best_sizes.slice(0, 30).map((b, i) => (
                        <tr key={i}><td>{b.product_name}{b.color && <span className="muted"> · {b.color}</span>}</td><td><strong>{b.size}</strong></td><td className="num">{b.quantity}</td><td className="num">{fmt(b.revenue)}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}
          </div>
        </>
      )}
    </>
  );
}

/* ------------------------------ Stock report ------------------------------ */
function StockReport() {
  const { fmt } = useAuth();
  const [report, setReport] = useState(null);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');

  useEffect(() => { api('/reports/stock').then(setReport).catch((err) => setError(err.message)); }, []);

  const rows = report ? report.rows.filter((x) => !status || x.status === status) : [];
  const exportCsv = () => downloadCsv(
    'stock-report.csv',
    ['Product', 'Brand', 'Category', 'Colour', 'Size', 'Quantity', 'Cost each', 'Value at cost', 'Selling price', 'Status'],
    rows.map((x) => [x.product_name, x.brand, x.category, x.color, x.size, x.quantity, x.unit_cost, (x.quantity * x.unit_cost).toFixed(2), x.selling_price ?? '', STATUS_LABEL[x.status]])
  );

  const s = report?.summary;
  return (
    <>
      <div className="toolbar no-print">
        <div className="chips">
          {[['', 'All'], ['low', 'Low'], ['out', 'Out of stock'], ['ok', 'In stock']].map(([key, label]) => (
            <button key={key} className={`chip ${status === key ? 'on' : ''}`} onClick={() => setStatus(key)}>{label}</button>
          ))}
        </div>
        <ExportPrint onExport={exportCsv} disabled={!rows.length} />
      </div>
      {error && <div className="alert alert-error">{error}</div>}

      {report && (
        <>
          <p className="print-only">Stock report</p>
          <div className="stats">
            <Stat label="Products" value={s.products} />
            <Stat label="Pairs in stock" value={s.pairs.toLocaleString('en-US')} />
            <Stat label="Value at cost" value={fmt(s.cost_value)} />
            <Stat label="Value at selling price" value={s.sale_value > 0 ? fmt(s.sale_value) : '-'} />
            <Stat label="Sizes low" value={s.low} tone={s.low ? 'text-warn' : ''} />
            <Stat label="Sizes out of stock" value={s.out} tone={s.out ? 'text-danger' : ''} />
          </div>
          {s.sale_value > 0 && <p className="muted small">“Value at selling price” only counts products that have a selling price set.</p>}

          <section className="card">
            <div className="table-wrap">
              <table>
                <thead><tr><th>Product</th><th>Colour</th><th>Size</th><th className="num">Quantity</th><th className="num">Cost each</th><th className="num">Value at cost</th><th className="num">Selling price</th><th>Status</th></tr></thead>
                <tbody>
                  {rows.map((x) => (
                    <tr key={x.id}>
                      <td>{x.product_name}{(x.brand || x.category) && <div className="muted small">{[x.brand, x.category].filter(Boolean).join(' · ')}</div>}</td>
                      <td>{x.color || '-'}</td>
                      <td><strong>{x.size}</strong></td>
                      <td className="num">{x.quantity}</td>
                      <td className="num">{fmt(x.unit_cost)}</td>
                      <td className="num">{fmt(x.quantity * x.unit_cost)}</td>
                      <td className="num">{x.selling_price ? fmt(x.selling_price) : <span className="muted">Not set</span>}</td>
                      <td><span className={`badge ${x.status === 'ok' ? 'badge-green' : x.status === 'low' ? 'badge-amber' : 'badge-red'}`}>{STATUS_LABEL[x.status]}</span></td>
                    </tr>
                  ))}
                  {!rows.length && <tr><td colSpan="8" className="muted">Nothing to show.</td></tr>}
                </tbody>
                {rows.length > 0 && (
                  <tfoot><tr><td colSpan="3">Total</td><td className="num">{rows.reduce((a, x) => a + x.quantity, 0)}</td><td /><td className="num">{fmt(rows.reduce((a, x) => a + x.quantity * x.unit_cost, 0))}</td><td /><td /></tr></tfoot>
                )}
              </table>
            </div>
          </section>
        </>
      )}
    </>
  );
}

/* ------------------------------ Stock movement ------------------------------ */
function StockMovement() {
  const r = useRange('month');
  const [type, setType] = useState('');
  const [report, setReport] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!r.ready) return;
    setError('');
    api(`/reports/movements${query({ ...r.range, type })}`).then(setReport).catch((err) => setError(err.message));
  }, [r.range, type]);

  const exportCsv = () => downloadCsv(
    `stock-movement-${report.from}-to-${report.to}.csv`,
    ['When', 'What', 'Product', 'Colour', 'Size', 'Change', 'Invoice', 'By', 'Note'],
    report.rows.map((m) => [m.created_at, MOVE_LABEL[m.type], m.product_name, m.color, m.size, m.quantity_change, m.invoice_number || '', m.user_name, m.note])
  );

  const s = report?.summary;
  const signed = (n) => (n > 0 ? `+${n}` : String(n));
  return (
    <>
      <div className="toolbar no-print">
        <RangeBar r={r} />
        <ExportPrint onExport={exportCsv} disabled={!report?.rows.length} />
      </div>
      <div className="chips no-print">
        {[['', 'All'], ['IN', 'Stock entered'], ['SALE', 'Sold'], ['ADJUST', 'Corrections'], ['VOID', 'Returned']].map(([key, label]) => (
          <button key={key} className={`chip ${type === key ? 'on' : ''}`} onClick={() => setType(key)}>{label}</button>
        ))}
      </div>
      {(error || r.error) && <div className="alert alert-error">{error || r.error}</div>}

      {report && (
        <>
          <p className="print-only">Stock movement from {report.from} to {report.to}</p>
          <div className="stats">
            <Stat label="Pairs entered" value={signed(s.IN.pairs)} />
            <Stat label="Pairs sold" value={signed(s.SALE.pairs)} />
            <Stat label="Corrections" value={signed(s.ADJUST.pairs)} />
            <Stat label="Returned (canceled)" value={signed(s.VOID.pairs)} />
            <Stat label="Net change" value={signed(s.IN.pairs + s.SALE.pairs + s.ADJUST.pairs + s.VOID.pairs)} />
          </div>
          {report.truncated && <div className="alert alert-info">Only the latest 2,000 changes are shown. Choose a shorter period to see the rest.</div>}

          <section className="card">
            <div className="table-wrap">
              <table>
                <thead><tr><th>When</th><th>What</th><th>Product</th><th>Size</th><th className="num">Change</th><th>Invoice</th><th>By</th><th>Note</th></tr></thead>
                <tbody>
                  {report.rows.map((m) => (
                    <tr key={m.id}>
                      <td>{m.created_at.slice(0, 16)}</td>
                      <td>{MOVE_LABEL[m.type]}</td>
                      <td>{m.product_name}{m.color && <span className="muted"> · {m.color}</span>}</td>
                      <td><strong>{m.size}</strong></td>
                      <td className={`num ${m.quantity_change > 0 ? 'text-ok' : 'text-danger'}`}>{signed(m.quantity_change)}</td>
                      <td>{m.invoice_id ? <Link to={`/invoices/${m.invoice_id}`}>{m.invoice_number}</Link> : '-'}</td>
                      <td>{m.user_name}</td>
                      <td>{m.note}</td>
                    </tr>
                  ))}
                  {!report.rows.length && <tr><td colSpan="8" className="muted">No stock changes in this period.</td></tr>}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </>
  );
}

const SCREENS = { daily: Daily, monthly: Monthly, profit: ProfitLoss, best: BestSellers, stock: StockReport, movement: StockMovement };

export default function Reports() {
  const [params, setParams] = useSearchParams();
  // /reports?date=2026-12-29 (links from emails and the dashboard) opens that day's report.
  const view = SCREENS[params.get('view')] ? params.get('view') : 'daily';
  const Screen = SCREENS[view];
  const current = REPORTS.find((x) => x.key === view);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Reports</h1>
          <p className="page-sub">Business reports and analytics</p>
        </div>
      </div>
      <div className="report-tiles no-print">
        {REPORTS.map((x) => (
          <button key={x.key} className={`report-tile ${view === x.key ? 'on' : ''}`} onClick={() => setParams({ view: x.key })}>
            <span className={`stat-icon tone-${x.tone}`}><Icon name={x.icon} size={20} /></span>
            <span><strong>{x.title}</strong><span className="muted small">{x.sub}</span></span>
          </button>
        ))}
      </div>
      <h2 className="report-title">{current.title}</h2>
      <Screen key={view} />
    </>
  );
}
