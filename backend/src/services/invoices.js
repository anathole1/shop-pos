const config = require('../config');
const { pool } = require('../db');
const { escapeHtml } = require('../utils');
const { getSettings, emailList, formatMoney } = require('./settings');
const { paymentLabel } = require('../payments');
const { sendMail } = require('./mailer');

async function getInvoice(id) {
  const [[invoice]] = await pool.query(
    `SELECT i.*, u.name AS cashier_name, vu.name AS voided_by_name
       FROM invoices i
       JOIN users u ON u.id = i.created_by
       LEFT JOIN users vu ON vu.id = i.voided_by
      WHERE i.id = ?`,
    [id]
  );
  if (!invoice) return null;
  const [items] = await pool.query(
    `SELECT id, variant_id, product_name, size, color, quantity, unit_price, unit_cost, line_total
       FROM invoice_items WHERE invoice_id = ? ORDER BY id`,
    [id]
  );
  invoice.items = items;
  return invoice;
}

function money(settings, value) {
  return escapeHtml(formatMoney(settings, value));
}

const cell = 'padding:8px 10px;border-bottom:1px solid #e5e7eb;';

function invoiceHtml(invoice, settings) {
  const rows = invoice.items
    .map(
      (it) => `<tr>
        <td style="${cell}">${escapeHtml(it.product_name)}${it.color ? ` (${escapeHtml(it.color)})` : ''}</td>
        <td style="${cell}">${escapeHtml(it.size)}</td>
        <td style="${cell}text-align:right">${it.quantity}</td>
        <td style="${cell}text-align:right">${money(settings, it.unit_price)}</td>
        <td style="${cell}text-align:right">${money(settings, it.line_total)}</td>
      </tr>`
    )
    .join('');
  return `<div style="font-family:Arial,sans-serif;color:#111827;max-width:640px">
    <h2 style="margin:0 0 4px">${escapeHtml(settings.shop_name)}</h2>
    ${settings.shop_address || settings.shop_phone ? `<p style="margin:0 0 4px;color:#6b7280">${escapeHtml([settings.shop_address, settings.shop_phone].filter(Boolean).join(' · '))}</p>` : ''}
    <p style="margin:0 0 16px;color:#6b7280">Invoice <strong>${escapeHtml(invoice.invoice_number)}</strong> &middot; ${escapeHtml(invoice.created_at)}</p>
    <p style="margin:0 0 16px">Sold by: ${escapeHtml(invoice.cashier_name)}<br>Paid by: ${escapeHtml(paymentLabel(invoice.payment_method))}${
      invoice.customer_name ? `<br>Customer: ${escapeHtml(invoice.customer_name)}` : ''
    }</p>
    <table style="border-collapse:collapse;width:100%">
      <thead><tr style="background:#f3f4f6;text-align:left">
        <th style="${cell}">Item</th><th style="${cell}">Size</th>
        <th style="${cell}text-align:right">Qty</th><th style="${cell}text-align:right">Price</th><th style="${cell}text-align:right">Amount</th>
      </tr></thead>
      <tbody>${rows}</tbody>
      <tfoot><tr>
        <td colspan="4" style="padding:10px;text-align:right;font-weight:bold">Total</td>
        <td style="padding:10px;text-align:right;font-weight:bold">${money(settings, invoice.total)}</td>
      </tr></tfoot>
    </table>
    <p style="margin-top:16px"><a href="${escapeHtml(config.appUrl)}/invoices/${invoice.id}">Open this invoice</a></p>
  </div>`;
}

// Emails the invoice to the shop's notification addresses and to the customer (if an email was given).
async function sendInvoiceEmail(invoiceId) {
  const invoice = await getInvoice(invoiceId);
  if (!invoice) return null;
  const settings = await getSettings();
  const result = await sendMail({
    to: [...emailList(settings.notification_emails), invoice.customer_email],
    subject: `${settings.shop_name}: invoice ${invoice.invoice_number} - ${formatMoney(settings, invoice.total)}`,
    html: invoiceHtml(invoice, settings),
  });
  await pool.query('UPDATE invoices SET email_status = ?, email_error = ? WHERE id = ?', [result.status, result.error, invoiceId]);
  return result;
}

module.exports = { getInvoice, sendInvoiceEmail, money };
