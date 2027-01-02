const config = require('../config');
const { pool } = require('../db');
const { escapeHtml } = require('../utils');
const { getSettings, emailList, formatMoney } = require('./settings');
const { paymentLabel } = require('../payments');
const { sendMail } = require('./mailer');
const { money } = require('./invoices');

const DAY = `i.created_at >= ? AND i.created_at < ? + INTERVAL 1 DAY`;

async function shopToday() {
  const [[row]] = await pool.query("SELECT DATE_FORMAT(CURDATE(), '%Y-%m-%d') AS today, DATE_FORMAT(CURDATE() - INTERVAL 1 DAY, '%Y-%m-%d') AS yesterday");
  return row;
}

// Everything sold on one day (shop-local time). Voided invoices are excluded.
async function buildDailyReport(date) {
  const day = [date, date];
  const [[totals]] = await pool.query(
    `SELECT COUNT(*) AS invoice_count, COALESCE(SUM(i.total), 0) AS total FROM invoices i WHERE i.status = 'PAID' AND ${DAY}`,
    day
  );
  const [[itemTotals]] = await pool.query(
    `SELECT COALESCE(SUM(ii.quantity), 0) AS items_sold, COALESCE(SUM(ii.quantity * ii.unit_cost), 0) AS cost
       FROM invoice_items ii JOIN invoices i ON i.id = ii.invoice_id WHERE i.status = 'PAID' AND ${DAY}`,
    day
  );
  const [[voided]] = await pool.query(`SELECT COUNT(*) AS voided_count FROM invoices i WHERE i.status = 'VOID' AND ${DAY}`, day);
  const [items] = await pool.query(
    `SELECT ii.product_name, ii.size, ii.color, SUM(ii.quantity) AS quantity,
            MIN(ii.unit_price) AS min_price, MAX(ii.unit_price) AS max_price,
            SUM(ii.line_total) AS revenue, SUM(ii.quantity * ii.unit_cost) AS cost
       FROM invoice_items ii JOIN invoices i ON i.id = ii.invoice_id
      WHERE i.status = 'PAID' AND ${DAY}
      GROUP BY ii.product_name, ii.size, ii.color
      ORDER BY revenue DESC`,
    day
  );
  const [cashiers] = await pool.query(
    `SELECT u.name, COUNT(*) AS invoice_count, SUM(i.total) AS total
       FROM invoices i JOIN users u ON u.id = i.created_by
      WHERE i.status = 'PAID' AND ${DAY}
      GROUP BY u.id, u.name ORDER BY total DESC`,
    day
  );
  const [invoices] = await pool.query(
    `SELECT i.id, i.invoice_number, i.created_at, i.customer_name, i.total, i.status, i.payment_method, u.name AS cashier_name
       FROM invoices i JOIN users u ON u.id = i.created_by
      WHERE ${DAY} ORDER BY i.id`,
    day
  );
  invoices.forEach((r) => { r.payment_label = paymentLabel(r.payment_method); });
  const payments = await paymentBreakdown(date, date);
  return {
    date,
    summary: {
      invoice_count: totals.invoice_count,
      items_sold: itemTotals.items_sold,
      total: totals.total,
      cost: itemTotals.cost,
      profit: Math.round((totals.total - itemTotals.cost) * 100) / 100,
      voided_count: voided.voided_count,
    },
    items,
    cashiers,
    payments,
    invoices,
  };
}

// How much was taken by each way of paying, between two dates (inclusive).
async function paymentBreakdown(from, to) {
  const [rows] = await pool.query(
    `SELECT payment_method, COUNT(*) AS invoice_count, SUM(total) AS total
       FROM invoices WHERE status = 'PAID' AND created_at >= ? AND created_at < ? + INTERVAL 1 DAY
      GROUP BY payment_method ORDER BY total DESC`,
    [from, to]
  );
  return rows.map((r) => ({ ...r, label: paymentLabel(r.payment_method) }));
}

async function buildRangeReport(from, to) {
  const [days] = await pool.query(
    `SELECT DATE_FORMAT(i.created_at, '%Y-%m-%d') AS day, COUNT(DISTINCT i.id) AS invoice_count,
            SUM(ii.quantity) AS items_sold, SUM(ii.line_total) AS total, SUM(ii.quantity * ii.unit_cost) AS cost
       FROM invoices i JOIN invoice_items ii ON ii.invoice_id = i.id
      WHERE i.status = 'PAID' AND i.created_at >= ? AND i.created_at < ? + INTERVAL 1 DAY
      GROUP BY day ORDER BY day`,
    [from, to]
  );
  const [best] = await pool.query(
    `SELECT ii.product_name, SUM(ii.quantity) AS quantity, SUM(ii.line_total) AS revenue, SUM(ii.quantity * ii.unit_cost) AS cost
       FROM invoice_items ii JOIN invoices i ON i.id = ii.invoice_id
      WHERE i.status = 'PAID' AND i.created_at >= ? AND i.created_at < ? + INTERVAL 1 DAY
      GROUP BY ii.product_name ORDER BY quantity DESC, revenue DESC LIMIT 200`,
    [from, to]
  );
  // Which sizes sell: useful when deciding what to reorder.
  const [bestSizes] = await pool.query(
    `SELECT ii.product_name, ii.color, ii.size, SUM(ii.quantity) AS quantity, SUM(ii.line_total) AS revenue
       FROM invoice_items ii JOIN invoices i ON i.id = ii.invoice_id
      WHERE i.status = 'PAID' AND i.created_at >= ? AND i.created_at < ? + INTERVAL 1 DAY
      GROUP BY ii.product_name, ii.color, ii.size ORDER BY quantity DESC, revenue DESC LIMIT 200`,
    [from, to]
  );
  const payments = await paymentBreakdown(from, to);
  const sum = (key) => Math.round(days.reduce((acc, d) => acc + Number(d[key]), 0) * 100) / 100;
  return {
    from,
    to,
    days,
    best_sellers: best,
    best_sizes: bestSizes,
    payments,
    summary: { invoice_count: sum('invoice_count'), items_sold: sum('items_sold'), total: sum('total'), cost: sum('cost'), profit: Math.round((sum('total') - sum('cost')) * 100) / 100 },
  };
}

const addDays = (date, n) => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

const LOW_STOCK = 2; // a size with this many pairs or fewer shows as an alert

// Everything the dashboard shows, in one call.
async function buildDashboard(period) {
  const [[now]] = await pool.query("SELECT DATE_FORMAT(CURDATE(), '%Y-%m-%d') AS today, HOUR(NOW()) AS hour");
  const today = now.today;
  const weekStart = addDays(today, -6);
  const previousStart = addDays(today, -13);

  // Sales per day for the last 14 days: this week and the week before it.
  const [dayRows] = await pool.query(
    `SELECT DATE_FORMAT(i.created_at, '%Y-%m-%d') AS day, COUNT(DISTINCT i.id) AS invoice_count,
            SUM(ii.quantity) AS items_sold, SUM(ii.line_total) AS total
       FROM invoices i JOIN invoice_items ii ON ii.invoice_id = i.id
      WHERE i.status = 'PAID' AND i.created_at >= ?
      GROUP BY day`,
    [previousStart]
  );
  const byDay = new Map(dayRows.map((r) => [r.day, r]));
  const day = (date) => {
    const r = byDay.get(date);
    return { date, invoice_count: r ? r.invoice_count : 0, items_sold: r ? r.items_sold : 0, total: r ? r.total : 0 };
  };
  const span = (start) => Array.from({ length: 7 }, (_, i) => day(addDays(start, i)));

  // Sales per hour, today and yesterday.
  const yesterday = addDays(today, -1);
  const [hourRows] = await pool.query(
    `SELECT DATE_FORMAT(created_at, '%Y-%m-%d') AS day, HOUR(created_at) AS hour, SUM(total) AS total
       FROM invoices WHERE status = 'PAID' AND created_at >= ? GROUP BY day, hour`,
    [yesterday]
  );
  const hours = (date) => {
    const totals = Array(24).fill(0);
    for (const r of hourRows) if (r.day === date) totals[r.hour] = r.total;
    return totals;
  };

  const [top] = await pool.query(
    `SELECT ii.product_name,
            SUM(CASE WHEN i.created_at >= ? THEN ii.quantity ELSE 0 END) AS quantity,
            SUM(CASE WHEN i.created_at >= ? THEN ii.line_total ELSE 0 END) AS revenue,
            SUM(CASE WHEN i.created_at < ? THEN ii.line_total ELSE 0 END) AS previous
       FROM invoice_items ii JOIN invoices i ON i.id = ii.invoice_id
      WHERE i.status = 'PAID' AND i.created_at >= ?
      GROUP BY ii.product_name HAVING revenue > 0
      ORDER BY revenue DESC LIMIT 5`,
    [weekStart, weekStart, weekStart, previousStart]
  );
  const [recent] = await pool.query(
    `SELECT i.id, i.invoice_number, i.created_at, i.customer_name, i.total, i.status, i.payment_method, u.name AS cashier_name
       FROM invoices i JOIN users u ON u.id = i.created_by ORDER BY i.id DESC LIMIT 6`
  );
  recent.forEach((r) => { r.payment_label = paymentLabel(r.payment_method); });

  // The headline cards: sales and profit for the chosen period, compared with the period just before it.
  const periodDays = period === 'today' ? 1 : period === 'week' ? 7 : 30;
  const periodStart = addDays(today, -(periodDays - 1));
  const [[p]] = await pool.query(
    `SELECT COALESCE(SUM(CASE WHEN i.created_at >= ? THEN ii.line_total END), 0) AS total,
            COALESCE(SUM(CASE WHEN i.created_at >= ? THEN ii.quantity * ii.unit_cost END), 0) AS cost,
            COALESCE(SUM(CASE WHEN i.created_at < ? THEN ii.line_total END), 0) AS previous_total,
            COALESCE(SUM(CASE WHEN i.created_at < ? THEN ii.quantity * ii.unit_cost END), 0) AS previous_cost
       FROM invoices i JOIN invoice_items ii ON ii.invoice_id = i.id
      WHERE i.status = 'PAID' AND i.created_at >= ?`,
    [periodStart, periodStart, periodStart, periodStart, addDays(today, -(2 * periodDays - 1))]
  );
  const [[inventory]] = await pool.query(
    'SELECT (SELECT COUNT(*) FROM products) AS products, COALESCE(SUM(quantity), 0) AS pairs FROM product_variants'
  );
  const [alerts] = await pool.query(
    `SELECT v.id, p.name AS product_name, v.size, v.color, v.quantity
       FROM product_variants v JOIN products p ON p.id = v.product_id
      WHERE v.quantity <= ? ORDER BY v.quantity, p.name, CAST(v.size AS DECIMAL(6,1)) LIMIT 6`,
    [LOW_STOCK]
  );
  const [[alertCount]] = await pool.query('SELECT COUNT(*) AS n FROM product_variants WHERE quantity <= ?', [LOW_STOCK]);

  return {
    today,
    hour: now.hour,
    period: {
      key: periodDays === 1 ? 'today' : periodDays === 7 ? 'week' : 'month',
      total: p.total,
      profit: Math.round((p.total - p.cost) * 100) / 100,
      previous_total: p.previous_total,
      previous_profit: Math.round((p.previous_total - p.previous_cost) * 100) / 100,
    },
    inventory,
    today_summary: day(today),
    yesterday_summary: day(yesterday),
    week: span(weekStart),
    previous_week: span(previousStart),
    hours_today: hours(today),
    hours_yesterday: hours(yesterday),
    top_products: top,
    recent_invoices: recent,
    stock_alerts: alerts,
    stock_alert_count: alertCount.n,
  };
}

const cell = 'padding:8px 10px;border-bottom:1px solid #e5e7eb;';

function reportHtml(report, settings) {
  const c = settings;
  const s = report.summary;
  const rows = report.items.length
    ? report.items
        .map(
          (it) => `<tr>
            <td style="${cell}">${escapeHtml(it.product_name)}${it.color ? ` (${escapeHtml(it.color)})` : ''}</td>
            <td style="${cell}">${escapeHtml(it.size)}</td>
            <td style="${cell}text-align:right">${it.quantity}</td>
            <td style="${cell}text-align:right">${money(c, it.revenue)}</td>
          </tr>`
        )
        .join('')
    : `<tr><td colspan="4" style="${cell}color:#6b7280">Nothing was sold on this day.</td></tr>`;
  return `<div style="font-family:Arial,sans-serif;color:#111827;max-width:640px">
    <h2 style="margin:0 0 4px">${escapeHtml(settings.shop_name)}: daily report</h2>
    <p style="margin:0 0 16px;color:#6b7280">${escapeHtml(report.date)}</p>
    <table style="border-collapse:collapse;margin-bottom:16px">
      <tr><td style="padding:4px 16px 4px 0">Total sold</td><td style="font-weight:bold">${money(c, s.total)}</td></tr>
      <tr><td style="padding:4px 16px 4px 0">Invoices</td><td>${s.invoice_count}</td></tr>
      <tr><td style="padding:4px 16px 4px 0">Items sold</td><td>${s.items_sold}</td></tr>
      <tr><td style="padding:4px 16px 4px 0">Cost of items sold</td><td>${money(c, s.cost)}</td></tr>
      <tr><td style="padding:4px 16px 4px 0">Profit</td><td>${money(c, s.profit)}</td></tr>
      ${s.voided_count ? `<tr><td style="padding:4px 16px 4px 0">Canceled invoices</td><td>${s.voided_count}</td></tr>` : ''}
    </table>
    <table style="border-collapse:collapse;width:100%">
      <thead><tr style="background:#f3f4f6;text-align:left">
        <th style="${cell}">Item</th><th style="${cell}">Size</th>
        <th style="${cell}text-align:right">Qty sold</th><th style="${cell}text-align:right">Amount</th>
      </tr></thead>
      <tbody>${rows}</tbody>
      <tfoot><tr>
        <td colspan="3" style="padding:10px;text-align:right;font-weight:bold">Total</td>
        <td style="padding:10px;text-align:right;font-weight:bold">${money(c, s.total)}</td>
      </tr></tfoot>
    </table>
    <p style="margin-top:16px"><a href="${escapeHtml(config.appUrl)}/reports?date=${escapeHtml(report.date)}">Open the full report</a></p>
  </div>`;
}

// Builds the report for a day, emails it to the notification addresses and records that it ran.
async function sendDailyReport(date) {
  const report = await buildDailyReport(date);
  const settings = await getSettings();
  const result = await sendMail({
    to: emailList(settings.notification_emails),
    subject: `${settings.shop_name}: daily report ${date} - ${formatMoney(settings, report.summary.total)}`,
    html: reportHtml(report, settings),
  });
  await pool.query(
    `INSERT INTO daily_report_log (report_date, invoice_count, items_sold, total, email_status, email_error, generated_at)
     VALUES (?, ?, ?, ?, ?, ?, NOW())
     ON DUPLICATE KEY UPDATE invoice_count = VALUES(invoice_count), items_sold = VALUES(items_sold), total = VALUES(total),
       email_status = VALUES(email_status), email_error = VALUES(email_error), generated_at = VALUES(generated_at)`,
    [date, report.summary.invoice_count, report.summary.items_sold, report.summary.total, result.status, result.error]
  );
  return { report, email: result };
}

const round2 = (n) => Math.round(n * 100) / 100;

// Sales for each of the 12 months of a year.
async function buildMonthlyReport(year) {
  const [rows] = await pool.query(
    `SELECT DATE_FORMAT(i.created_at, '%Y-%m') AS month, COUNT(DISTINCT i.id) AS invoice_count,
            SUM(ii.quantity) AS items_sold, SUM(ii.line_total) AS total, SUM(ii.quantity * ii.unit_cost) AS cost
       FROM invoices i JOIN invoice_items ii ON ii.invoice_id = i.id
      WHERE i.status = 'PAID' AND i.created_at >= ? AND i.created_at < ?
      GROUP BY month`,
    [`${year}-01-01`, `${year + 1}-01-01`]
  );
  const byMonth = new Map(rows.map((r) => [r.month, r]));
  const months = Array.from({ length: 12 }, (_, i) => {
    const month = `${year}-${String(i + 1).padStart(2, '0')}`;
    const r = byMonth.get(month);
    return { month, invoice_count: r ? r.invoice_count : 0, items_sold: r ? r.items_sold : 0, total: r ? r.total : 0, cost: r ? r.cost : 0 };
  });
  const sum = (key) => round2(months.reduce((acc, m) => acc + Number(m[key]), 0));
  return {
    year,
    months,
    summary: { invoice_count: sum('invoice_count'), items_sold: sum('items_sold'), total: sum('total'), cost: sum('cost'), profit: round2(sum('total') - sum('cost')) },
  };
}

// What is in stock right now, size by size, with its value at cost and at the usual selling price.
async function buildStockReport() {
  const [rows] = await pool.query(
    `SELECT v.id, p.name AS product_name, p.brand, p.category, v.color, v.size, v.quantity, v.unit_cost, p.selling_price
       FROM product_variants v JOIN products p ON p.id = v.product_id
      ORDER BY p.name, v.color, CAST(v.size AS DECIMAL(6,1)), v.size`
  );
  for (const r of rows) r.status = r.quantity === 0 ? 'out' : r.quantity <= LOW_STOCK ? 'low' : 'ok';
  return {
    rows,
    summary: {
      products: new Set(rows.map((r) => r.product_name)).size,
      sizes: rows.length,
      pairs: rows.reduce((acc, r) => acc + r.quantity, 0),
      cost_value: round2(rows.reduce((acc, r) => acc + r.quantity * r.unit_cost, 0)),
      sale_value: round2(rows.reduce((acc, r) => acc + r.quantity * (r.selling_price || 0), 0)),
      low: rows.filter((r) => r.status === 'low').length,
      out: rows.filter((r) => r.status === 'out').length,
    },
  };
}

const MOVEMENT_TYPES = ['IN', 'SALE', 'ADJUST', 'VOID'];

// Every change to stock between two dates: deliveries, sales, corrections and returns from voided invoices.
async function buildMovementReport(from, to, type) {
  const filter = MOVEMENT_TYPES.includes(type) ? 'AND m.type = ?' : '';
  const params = MOVEMENT_TYPES.includes(type) ? [from, to, type] : [from, to];
  const [rows] = await pool.query(
    `SELECT m.id, m.type, m.quantity_change, m.unit_cost, m.invoice_id, m.note, m.created_at,
            p.name AS product_name, v.size, v.color, u.name AS user_name, i.invoice_number
       FROM stock_movements m
       JOIN product_variants v ON v.id = m.variant_id
       JOIN products p ON p.id = v.product_id
       JOIN users u ON u.id = m.user_id
       LEFT JOIN invoices i ON i.id = m.invoice_id
      WHERE m.created_at >= ? AND m.created_at < ? + INTERVAL 1 DAY ${filter}
      ORDER BY m.id DESC LIMIT 2000`,
    params
  );
  const [totals] = await pool.query(
    `SELECT m.type, COUNT(*) AS movements, SUM(m.quantity_change) AS pairs
       FROM stock_movements m WHERE m.created_at >= ? AND m.created_at < ? + INTERVAL 1 DAY GROUP BY m.type`,
    [from, to]
  );
  const summary = Object.fromEntries(MOVEMENT_TYPES.map((t) => [t, { movements: 0, pairs: 0 }]));
  for (const t of totals) summary[t.type] = { movements: t.movements, pairs: t.pairs };
  return { from, to, type: MOVEMENT_TYPES.includes(type) ? type : '', rows, summary, truncated: rows.length === 2000 };
}

module.exports = {
  shopToday, buildDailyReport, buildRangeReport, buildMonthlyReport, buildStockReport, buildMovementReport, buildDashboard, sendDailyReport,
};
