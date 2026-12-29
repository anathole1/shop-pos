const nodemailer = require('nodemailer');
const config = require('../config');

let transporter = null;
if (config.smtp.host) {
  transporter = nodemailer.createTransport({
    host: config.smtp.host,
    port: config.smtp.port,
    secure: config.smtp.secure,
    auth: config.smtp.user ? { user: config.smtp.user, pass: config.smtp.pass } : undefined,
  });
}

// Never throws: returns { status: 'sent' | 'skipped' | 'failed', error }.
async function sendMail({ to, subject, html }) {
  const recipients = [...new Set(to.filter(Boolean))];
  if (!transporter) return { status: 'skipped', error: 'Email is not configured (SMTP_HOST is empty)' };
  if (!recipients.length) return { status: 'skipped', error: 'No recipient email address' };
  try {
    await transporter.sendMail({ from: config.smtp.from, to: recipients.join(', '), subject, html });
    return { status: 'sent', error: '' };
  } catch (err) {
    console.error(`[mail] failed to send "${subject}":`, err.message);
    return { status: 'failed', error: String(err.message).slice(0, 255) };
  }
}

module.exports = { sendMail, emailEnabled: Boolean(transporter) };
