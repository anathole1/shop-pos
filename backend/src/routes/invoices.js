const express = require('express');
const { pool, withTransaction } = require('../db');
const { requirePermission } = require('../middleware/auth');
const { HttpError, toCents, fromCents, cleanStr, isEmail, isDate, toId } = require('../utils');
const { getInvoice, sendInvoiceEmail } = require('../services/invoices');
const { PAYMENT_METHODS, paymentLabel } = require('../payments');

const router = express.Router();

function forUser(invoice, user) {
  if (!user.permissions.has('reports.view')) invoice.items.forEach((it) => delete it.unit_cost);
  invoice.payment_label = paymentLabel(invoice.payment_method);
  return invoice;
}

// Make a sale. The price of each line is typed in by the seller; stock is checked and reduced atomically.
router.post('/', requirePermission('sales.create'), async (req, res) => {
  const b = req.body || {};
  const rawItems = Array.isArray(b.items) ? b.items : [];
  if (!rawItems.length) throw new HttpError(400, 'Add at least one item to sell');
  if (rawItems.length > 100) throw new HttpError(400, 'Too many lines on one invoice');
  const customerEmail = cleanStr(b.customer_email, 190).toLowerCase();
  if (customerEmail && !isEmail(customerEmail)) throw new HttpError(400, 'The customer email address is not valid');

  const paymentMethod = b.payment_method == null || b.payment_method === '' ? 'CASH' : String(b.payment_method);
  if (!PAYMENT_METHODS.some((m) => m.key === paymentMethod)) throw new HttpError(400, 'Choose how the customer is paying');

  const lines = rawItems.map((it, i) => {
    const variantId = toId(it?.variant_id);
    const quantity = Number(it?.quantity);
    const priceCents = toCents(it?.unit_price);
    if (!variantId) throw new HttpError(400, `Line ${i + 1}: choose an item`);
    if (!Number.isInteger(quantity) || quantity <= 0) throw new HttpError(400, `Line ${i + 1}: quantity must be a whole number above 0`);
    if (!(priceCents > 0) || priceCents > 1e11) throw new HttpError(400, `Line ${i + 1}: enter the selling price`);
    return { variantId, quantity, priceCents };
  });

  const invoiceId = await withTransaction(async (conn) => {
    // Lock the stock rows (in id order, to avoid deadlocks) so two cashiers cannot sell the same last pair.
    const ids = [...new Set(lines.map((l) => l.variantId))].sort((a, c) => a - c);
    const [variants] = await conn.query(
      `SELECT v.id, v.quantity, v.unit_cost, v.size, v.color, p.name AS product_name
         FROM product_variants v JOIN products p ON p.id = v.product_id
        WHERE v.id IN (?) ORDER BY v.id FOR UPDATE OF v`,
      [ids]
    );
    const byId = new Map(variants.map((v) => [v.id, v]));
    const needed = new Map();
    for (const line of lines) {
      if (!byId.has(line.variantId)) throw new HttpError(400, 'One of the items no longer exists');
      needed.set(line.variantId, (needed.get(line.variantId) || 0) + line.quantity);
    }
    for (const [id, qty] of needed) {
      const v = byId.get(id);
      if (qty > v.quantity) {
        throw new HttpError(409, `Not enough stock for ${v.product_name} size ${v.size}: ${v.quantity} available, ${qty} requested`);
      }
    }

    const totalCents = lines.reduce((sum, l) => sum + l.quantity * l.priceCents, 0);
    const [inv] = await conn.query('INSERT INTO invoices (customer_name, customer_email, note, payment_method, total, created_by) VALUES (?, ?, ?, ?, ?, ?)', [
      cleanStr(b.customer_name, 120), customerEmail, cleanStr(b.note, 255), paymentMethod, fromCents(totalCents), req.user.id,
    ]);
    const id = inv.insertId;
    await conn.query('UPDATE invoices SET invoice_number = ? WHERE id = ?', [`INV-${String(id).padStart(6, '0')}`, id]);

    await conn.query(
      'INSERT INTO invoice_items (invoice_id, variant_id, product_name, size, color, quantity, unit_price, unit_cost, line_total) VALUES ?',
      [lines.map((l) => {
        const v = byId.get(l.variantId);
        return [id, v.id, v.product_name, v.size, v.color, l.quantity, fromCents(l.priceCents), v.unit_cost, fromCents(l.quantity * l.priceCents)];
      })]
    );
    for (const [variantId, qty] of needed) {
      await conn.query('UPDATE product_variants SET quantity = quantity - ? WHERE id = ?', [qty, variantId]);
      await conn.query("INSERT INTO stock_movements (variant_id, type, quantity_change, invoice_id, user_id) VALUES (?, 'SALE', ?, ?, ?)", [
        variantId, -qty, id, req.user.id,
      ]);
    }
    return id;
  });

  // The email is sent in the background so the cashier is never kept waiting by the mail server.
  sendInvoiceEmail(invoiceId).catch((err) => console.error('[mail] invoice email error:', err.message));

  res.status(201).json(forUser(await getInvoice(invoiceId), req.user));
});

router.get('/', requirePermission('invoices.view'), async (req, res) => {
  const where = [];
  const params = [];
  if (isDate(req.query.from)) { where.push('i.created_at >= ?'); params.push(req.query.from); }
  if (isDate(req.query.to)) { where.push('i.created_at < ? + INTERVAL 1 DAY'); params.push(req.query.to); }
  if (req.query.status === 'PAID' || req.query.status === 'VOID') { where.push('i.status = ?'); params.push(req.query.status); }
  if (PAYMENT_METHODS.some((m) => m.key === req.query.payment)) { where.push('i.payment_method = ?'); params.push(req.query.payment); }
  const q = cleanStr(req.query.q, 100);
  if (q) {
    where.push('(i.invoice_number LIKE ? OR i.customer_name LIKE ? OR u.name LIKE ?)');
    params.push(`%${q}%`, `%${q}%`, `%${q}%`);
  }
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const limit = 50;
  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);

  const [[stats]] = await pool.query(
    `SELECT COUNT(*) AS count, COALESCE(SUM(CASE WHEN i.status = 'PAID' THEN i.total ELSE 0 END), 0) AS total
       FROM invoices i JOIN users u ON u.id = i.created_by ${clause}`,
    params
  );
  const [rows] = await pool.query(
    `SELECT i.id, i.invoice_number, i.created_at, i.customer_name, i.total, i.status, i.payment_method, i.email_status, u.name AS cashier_name,
            (SELECT COALESCE(SUM(quantity), 0) FROM invoice_items WHERE invoice_id = i.id) AS item_count
       FROM invoices i JOIN users u ON u.id = i.created_by ${clause}
      ORDER BY i.id DESC LIMIT ? OFFSET ?`,
    [...params, limit, (page - 1) * limit]
  );
  rows.forEach((r) => { r.payment_label = paymentLabel(r.payment_method); });
  res.json({ rows, count: stats.count, total: stats.total, page, pages: Math.max(1, Math.ceil(stats.count / limit)) });
});

// Anyone with "view all invoices" can open any invoice; a seller can always open their own.
async function loadVisible(req) {
  const id = toId(req.params.id);
  const invoice = id ? await getInvoice(id) : null;
  if (!invoice) throw new HttpError(404, 'Invoice not found');
  if (!req.user.permissions.has('invoices.view') && invoice.created_by !== req.user.id) {
    throw new HttpError(403, 'You do not have permission to see this invoice');
  }
  return invoice;
}

router.get('/:id', async (req, res) => {
  res.json(forUser(await loadVisible(req), req.user));
});

router.post('/:id/email', async (req, res) => {
  const invoice = await loadVisible(req);
  res.json(await sendInvoiceEmail(invoice.id));
});

// Cancel an invoice: the items go back into stock and it no longer counts in reports.
router.post('/:id/void', requirePermission('invoices.void'), async (req, res) => {
  const id = toId(req.params.id);
  const reason = cleanStr(req.body?.reason, 255);
  if (!id) throw new HttpError(404, 'Invoice not found');
  if (!reason) throw new HttpError(400, 'Please write the reason for canceling this invoice');

  await withTransaction(async (conn) => {
    const [[invoice]] = await conn.query('SELECT status FROM invoices WHERE id = ? FOR UPDATE', [id]);
    if (!invoice) throw new HttpError(404, 'Invoice not found');
    if (invoice.status === 'VOID') throw new HttpError(409, 'This invoice is already canceled');
    const [items] = await conn.query(
      'SELECT variant_id, SUM(quantity) AS quantity FROM invoice_items WHERE invoice_id = ? GROUP BY variant_id ORDER BY variant_id',
      [id]
    );
    for (const it of items) {
      await conn.query('UPDATE product_variants SET quantity = quantity + ? WHERE id = ?', [it.quantity, it.variant_id]);
      await conn.query("INSERT INTO stock_movements (variant_id, type, quantity_change, invoice_id, note, user_id) VALUES (?, 'VOID', ?, ?, ?, ?)", [
        it.variant_id, it.quantity, id, reason, req.user.id,
      ]);
    }
    await conn.query("UPDATE invoices SET status = 'VOID', voided_by = ?, voided_at = NOW(), void_reason = ? WHERE id = ?", [req.user.id, reason, id]);
  });
  res.json(forUser(await getInvoice(id), req.user));
});

module.exports = router;
