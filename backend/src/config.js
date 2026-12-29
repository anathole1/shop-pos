const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });

const env = process.env;

const config = {
  port: Number(env.PORT) || 4000,
  appUrl: (env.APP_URL || 'http://localhost:5173').replace(/\/+$/, ''),
  db: {
    host: env.DB_HOST || '127.0.0.1',
    port: Number(env.DB_PORT) || 3306,
    user: env.DB_USER || 'root',
    password: env.DB_PASSWORD || '',
    database: env.DB_NAME || 'shoes_shop',
  },
  jwtSecret: env.JWT_SECRET || '',
  timezone: env.SHOP_TIMEZONE || 'Africa/Kigali',
  admin: {
    name: env.ADMIN_NAME || 'Administrator',
    email: (env.ADMIN_EMAIL || 'admin@shoesshop.local').toLowerCase(),
    password: env.ADMIN_PASSWORD || '',
  },
  smtp: {
    host: env.SMTP_HOST || '',
    port: Number(env.SMTP_PORT) || 587,
    secure: env.SMTP_SECURE === 'true',
    user: env.SMTP_USER || '',
    pass: env.SMTP_PASS || '',
    from: env.SMTP_FROM || 'Feza business <no-reply@example.com>',
  },
};

// Current UTC offset of the shop's time zone, e.g. "+02:00" for Africa/Kigali.
// MySQL sessions run in this offset so that dates and "today" mean shop-local time.
// MySQL 8 logs in with "caching_sha2_password". After the MySQL service restarts, the first login needs either
// an encrypted connection or the server's public key. On this same computer nobody can sit in between, so
// fetching the key is safe. For a database on another machine, set DB_SSL=true to encrypt the connection instead.
if (env.DB_SSL === 'true') {
  config.db.ssl = { rejectUnauthorized: env.DB_SSL_VERIFY !== 'false' };
} else if (['127.0.0.1', 'localhost', '::1'].includes(config.db.host)) {
  config.db.allowPublicKeyRetrieval = true;
}

config.utcOffset = function utcOffset() {
  const part = new Intl.DateTimeFormat('en-US', { timeZone: config.timezone, timeZoneName: 'longOffset' })
    .formatToParts(new Date())
    .find((p) => p.type === 'timeZoneName');
  const match = part && part.value.match(/GMT([+-]\d{2}:\d{2})/);
  return match ? match[1] : '+00:00';
};

module.exports = config;
