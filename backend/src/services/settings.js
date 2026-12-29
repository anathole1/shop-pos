const { pool } = require('../db');

const DEFAULTS = {
  shop_name: 'Feza business',
  shop_address: '',
  shop_phone: '',
  shop_logo: '', // file name inside backend/uploads/shop, set by the logo upload
  currency: '$',
  decimals: '2', // '0' for currencies without cents, like RWF
  invoice_footer: 'Thank you for your purchase.',
  notification_emails: '',
};

async function getSettings() {
  const [rows] = await pool.query('SELECT name, value FROM settings');
  const settings = { ...DEFAULTS };
  for (const row of rows) if (row.name in DEFAULTS) settings[row.name] = row.value;
  return settings;
}

async function saveSettings(values) {
  for (const [name, value] of Object.entries(values)) {
    if (!(name in DEFAULTS)) continue;
    await pool.query('INSERT INTO settings (name, value) VALUES (?, ?) ON DUPLICATE KEY UPDATE value = VALUES(value)', [name, value]);
  }
}

function emailList(text) {
  return String(text || '')
    .split(/[,;\s]+/)
    .map((e) => e.trim())
    .filter(Boolean);
}

// "$1,234.50" for symbols, "RWF 1,234" for currency codes.
function formatMoney(settings, value) {
  const digits = settings.decimals === '0' ? 0 : 2;
  const number = Number(value || 0).toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
  return /^[A-Za-z]/.test(settings.currency) ? `${settings.currency} ${number}` : `${settings.currency}${number}`;
}

module.exports = { DEFAULTS, getSettings, saveSettings, emailList, formatMoney };
