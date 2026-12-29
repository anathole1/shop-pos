const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const { pool, withTransaction } = require('../db');
const { requirePermission } = require('../middleware/auth');
const { HttpError, toCents, fromCents, cleanStr, toId } = require('../utils');

const router = express.Router();

const canSeeCost = (user) => user.permissions.has('stock.manage') || user.permissions.has('reports.view');

// Shoe sizes are numbers (EU style: 36, 42, 44...), half sizes allowed (42.5).
function normalizeSize(value) {
  const text = String(value ?? '').trim().replace(',', '.');
  if (!/^\d{1,2}(\.5)?$/.test(text) || Number(text) < 10) return null;
  return String(Number(text));
}

// Every size of every product with its quantity. Cashiers need it to sell, but do not see cost prices.
router.get('/', requirePermission('stock.view', 'stock.manage', 'sales.create'), async (req, res) => {
  const [rows] = await pool.query(
    `SELECT v.id, v.product_id, p.name AS product_name, p.brand, p.category, p.selling_price, p.image, v.size, v.color, v.quantity, v.unit_cost
       FROM product_variants v JOIN products p ON p.id = v.product_id
      ORDER BY p.name, v.color, CAST(v.size AS DECIMAL(6,1)), v.size`
  );
  if (!canSeeCost(req.user)) rows.forEach((r) => delete r.unit_cost);
  res.json(rows);
});

// The usual selling price is optional: it only pre-fills the price at the till, the seller can still change it.
function readSellingPrice(value) {
  if (value === '' || value == null) return null;
  const cents = toCents(value);
  if (!(cents > 0) || cents > 1e11) throw new HttpError(400, 'Selling price must be above 0 (or left empty)');
  return fromCents(cents);
}

// Enter stock for one product, several sizes at once (the way a delivery arrives:
// one model, a run of sizes). Creates the product / size if new, otherwise adds to the quantity.
router.post('/receive', requirePermission('stock.manage'), async (req, res) => {
  const b = req.body || {};
  const name = cleanStr(b.product_name, 120);
  const color = cleanStr(b.color, 40);
  const costCents = toCents(b.unit_cost === '' || b.unit_cost == null ? 0 : b.unit_cost);
  if (!name) throw new HttpError(400, 'Product name is required');
  if (!(costCents >= 0) || costCents > 1e11) throw new HttpError(400, 'Cost per pair must be 0 or more');
  const sellingPrice = readSellingPrice(b.selling_price);

  const rawSizes = Array.isArray(b.sizes) ? b.sizes : [{ size: b.size, quantity: b.quantity }];
  const bySize = new Map();
  for (const line of rawSizes) {
    const size = normalizeSize(line?.size);
    const quantity = Number(line?.quantity);
    if (!size) throw new HttpError(400, `"${line?.size ?? ''}" is not a shoe size. Use numbers like 42 or 42.5`);
    if (!Number.isInteger(quantity) || quantity <= 0 || quantity > 100000) throw new HttpError(400, `Size ${size}: quantity must be a whole number above 0`);
    bySize.set(size, (bySize.get(size) || 0) + quantity);
  }
  if (!bySize.size) throw new HttpError(400, 'Enter a quantity for at least one size');
  if (bySize.size > 60) throw new HttpError(400, 'Too many sizes in one entry');

  const result = await withTransaction(async (conn) => {
    let [[product]] = await conn.query('SELECT id FROM products WHERE name = ?', [name]);
    if (!product) {
      const [r] = await conn.query('INSERT INTO products (name, brand, category, selling_price) VALUES (?, ?, ?, ?)', [
        name, cleanStr(b.brand, 80), cleanStr(b.category, 80), sellingPrice,
      ]);
      product = { id: r.insertId };
    } else if (sellingPrice !== null) {
      await conn.query('UPDATE products SET selling_price = ? WHERE id = ?', [sellingPrice, product.id]);
    }
    let total = 0;
    for (const [size, quantity] of [...bySize].sort((x, y) => Number(x[0]) - Number(y[0]))) {
      const [[variant]] = await conn.query(
        'SELECT id, quantity, unit_cost FROM product_variants WHERE product_id = ? AND size = ? AND color = ? FOR UPDATE',
        [product.id, size, color]
      );
      let id;
      if (variant) {
        // Cost becomes the weighted average of what was in stock and what just arrived.
        const avg = Math.round((variant.quantity * toCents(variant.unit_cost) + quantity * costCents) / (variant.quantity + quantity));
        await conn.query('UPDATE product_variants SET quantity = quantity + ?, unit_cost = ? WHERE id = ?', [quantity, fromCents(avg), variant.id]);
        id = variant.id;
      } else {
        const [r] = await conn.query('INSERT INTO product_variants (product_id, size, color, quantity, unit_cost) VALUES (?, ?, ?, ?, ?)', [
          product.id, size, color, quantity, fromCents(costCents),
        ]);
        id = r.insertId;
      }
      await conn.query("INSERT INTO stock_movements (variant_id, type, quantity_change, unit_cost, note, user_id) VALUES (?, 'IN', ?, ?, ?, ?)", [
        id, quantity, fromCents(costCents), cleanStr(b.note, 255), req.user.id,
      ]);
      total += quantity;
    }
    return { pairs: total, product_id: product.id };
  });
  res.status(201).json({ ...result, sizes: bySize.size });
});

// Correct a quantity (damaged, lost, miscounted). A note is required so there is always a reason on record.
router.post('/variants/:id/adjust', requirePermission('stock.manage'), async (req, res) => {
  const id = toId(req.params.id);
  const change = Number(req.body?.quantity_change);
  const note = cleanStr(req.body?.note, 255);
  if (!id) throw new HttpError(404, 'Item not found');
  if (!Number.isInteger(change) || change === 0 || Math.abs(change) > 1000000) throw new HttpError(400, 'Change must be a whole number, not 0');
  if (!note) throw new HttpError(400, 'Please write the reason for this correction');

  await withTransaction(async (conn) => {
    const [[variant]] = await conn.query('SELECT quantity FROM product_variants WHERE id = ? FOR UPDATE', [id]);
    if (!variant) throw new HttpError(404, 'Item not found');
    if (variant.quantity + change < 0) throw new HttpError(409, `Only ${variant.quantity} in stock, cannot remove ${-change}`);
    await conn.query('UPDATE product_variants SET quantity = quantity + ? WHERE id = ?', [change, id]);
    await conn.query("INSERT INTO stock_movements (variant_id, type, quantity_change, note, user_id) VALUES (?, 'ADJUST', ?, ?, ?)", [id, change, note, req.user.id]);
  });
  res.json({ ok: true });
});

router.put('/products/:id', requirePermission('stock.manage'), async (req, res) => {
  const id = toId(req.params.id);
  const name = cleanStr(req.body?.name, 120);
  if (!id) throw new HttpError(404, 'Product not found');
  if (!name) throw new HttpError(400, 'Product name is required');
  const sellingPrice = readSellingPrice(req.body?.selling_price);
  // Optional colour change: renames the colour on every size of this product that has the old colour.
  const changeColor = typeof req.body?.color_from === 'string' && typeof req.body?.color_to === 'string';
  const colorFrom = cleanStr(req.body?.color_from, 40);
  const colorTo = cleanStr(req.body?.color_to, 40);

  await withTransaction(async (conn) => {
    const [[exists]] = await conn.query('SELECT id FROM products WHERE id = ? FOR UPDATE', [id]);
    if (!exists) throw new HttpError(404, 'Product not found');
    await conn.query('UPDATE products SET name = ?, brand = ?, category = ?, selling_price = ? WHERE id = ?', [
      name, cleanStr(req.body?.brand, 80), cleanStr(req.body?.category, 80), sellingPrice, id,
    ]);
    if (changeColor && colorFrom !== colorTo) {
      // The same product cannot have the same size twice in one colour.
      const [clash] = await conn.query(
        `SELECT a.size FROM product_variants a JOIN product_variants b
            ON b.product_id = a.product_id AND b.size = a.size AND b.id <> a.id
          WHERE a.product_id = ? AND a.color = ? AND b.color = ?`,
        [id, colorFrom, colorTo]
      );
      if (clash.length) {
        throw new HttpError(409, `This product already has size ${clash.map((c) => c.size).join(', ')} in ${colorTo || 'no colour'}. Use a different colour name.`);
      }
      await conn.query('UPDATE product_variants SET color = ? WHERE product_id = ? AND color = ?', [colorTo, id, colorFrom]);
    }
  });
  res.json({ ok: true });
});

// Remove a product entered by mistake. Refused once it has been sold, because invoices must keep their items.
router.delete('/products/:id', requirePermission('stock.manage'), async (req, res) => {
  const id = toId(req.params.id);
  let image = null;
  await withTransaction(async (conn) => {
    const [[product]] = await conn.query('SELECT id, image FROM products WHERE id = ? FOR UPDATE', [id]);
    if (!product) throw new HttpError(404, 'Product not found');
    image = product.image;
    const [[sold]] = await conn.query(
      'SELECT COUNT(*) AS n FROM invoice_items ii JOIN product_variants v ON v.id = ii.variant_id WHERE v.product_id = ?',
      [id]
    );
    if (sold.n) throw new HttpError(409, 'This product appears on invoices, so it cannot be deleted. Correct its quantities to 0 instead.');
    await conn.query('DELETE m FROM stock_movements m JOIN product_variants v ON v.id = m.variant_id WHERE v.product_id = ?', [id]);
    await conn.query('DELETE FROM product_variants WHERE product_id = ?', [id]);
    await conn.query('DELETE FROM products WHERE id = ?', [id]);
  });
  removeImage(image);
  res.json({ ok: true });
});

// ---- Product photos ----
const UPLOAD_DIR = path.join(__dirname, '..', '..', 'uploads', 'products');

// The file type is decided by looking at the first bytes of the file, not by what the browser claims.
function imageExtension(buffer) {
  if (buffer.length > 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'jpg';
  if (buffer.length > 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buffer.length > 12 && buffer.toString('latin1', 0, 4) === 'RIFF' && buffer.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  return null;
}

function removeImage(name) {
  if (!name || !/^[\w-]+\.(jpg|png|webp)$/.test(name)) return;
  fs.promises.unlink(path.join(UPLOAD_DIR, name)).catch(() => {});
}

router.put(
  '/products/:id/image',
  requirePermission('stock.manage'),
  express.raw({ type: ['image/jpeg', 'image/png', 'image/webp'], limit: '4mb' }),
  async (req, res) => {
    const id = toId(req.params.id);
    const extension = Buffer.isBuffer(req.body) ? imageExtension(req.body) : null;
    if (!extension) throw new HttpError(400, 'Choose a JPG, PNG or WebP picture');
    const [[product]] = await pool.query('SELECT id, image FROM products WHERE id = ?', [id]);
    if (!product) throw new HttpError(404, 'Product not found');

    await fs.promises.mkdir(UPLOAD_DIR, { recursive: true });
    const name = `${id}-${crypto.randomBytes(8).toString('hex')}.${extension}`;
    await fs.promises.writeFile(path.join(UPLOAD_DIR, name), req.body);
    await pool.query('UPDATE products SET image = ? WHERE id = ?', [name, id]);
    removeImage(product.image);
    res.json({ image: name });
  }
);

router.delete('/products/:id/image', requirePermission('stock.manage'), async (req, res) => {
  const id = toId(req.params.id);
  const [[product]] = await pool.query('SELECT id, image FROM products WHERE id = ?', [id]);
  if (!product) throw new HttpError(404, 'Product not found');
  await pool.query('UPDATE products SET image = NULL WHERE id = ?', [id]);
  removeImage(product.image);
  res.json({ ok: true });
});

// Remove one size entered by mistake. Refused once that size has been sold, because invoices must keep their items.
// When it was the last size of the product, the product itself goes too.
router.delete('/variants/:id', requirePermission('stock.manage'), async (req, res) => {
  const id = toId(req.params.id);
  let image = null;
  await withTransaction(async (conn) => {
    const [[variant]] = await conn.query('SELECT id, product_id FROM product_variants WHERE id = ? FOR UPDATE', [id]);
    if (!variant) throw new HttpError(404, 'Item not found');
    const [[sold]] = await conn.query('SELECT COUNT(*) AS n FROM invoice_items WHERE variant_id = ?', [id]);
    if (sold.n) throw new HttpError(409, 'This size appears on invoices, so it cannot be deleted. Correct its quantity to 0 instead.');
    await conn.query('DELETE FROM stock_movements WHERE variant_id = ?', [id]);
    await conn.query('DELETE FROM product_variants WHERE id = ?', [id]);
    const [[left]] = await conn.query('SELECT COUNT(*) AS n FROM product_variants WHERE product_id = ?', [variant.product_id]);
    if (!left.n) {
      const [[product]] = await conn.query('SELECT image FROM products WHERE id = ?', [variant.product_id]);
      image = product?.image;
      await conn.query('DELETE FROM products WHERE id = ?', [variant.product_id]);
    }
  });
  removeImage(image);
  res.json({ ok: true });
});

router.get('/movements', requirePermission('stock.manage'), async (req, res) => {
  const [rows] = await pool.query(
    `SELECT m.id, m.type, m.quantity_change, m.unit_cost, m.invoice_id, m.note, m.created_at,
            p.name AS product_name, v.size, v.color, u.name AS user_name
       FROM stock_movements m
       JOIN product_variants v ON v.id = m.variant_id
       JOIN products p ON p.id = v.product_id
       JOIN users u ON u.id = m.user_id
      ORDER BY m.id DESC LIMIT 200`
  );
  res.json(rows);
});

module.exports = router;
