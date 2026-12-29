class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// Money is calculated in whole cents to avoid floating point mistakes.
function toCents(value) {
  if (value === '' || value === null || value === undefined) return NaN;
  const n = Number(value);
  return Number.isFinite(n) ? Math.round(n * 100) : NaN;
}

function fromCents(cents) {
  return (cents / 100).toFixed(2);
}

function cleanStr(value, max = 255) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function isEmail(value) {
  return typeof value === 'string' && value.length <= 190 && /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(value);
}

function isDate(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));
}

function toId(value) {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : null;
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

module.exports = { HttpError, toCents, fromCents, cleanStr, isEmail, isDate, toId, escapeHtml };
