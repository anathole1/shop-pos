const config = require('./config');

if (config.jwtSecret.length < 32) {
  console.error('JWT_SECRET is missing in backend/.env. Run "npm run setup" first.');
  process.exit(1);
}

const app = require('./app');
const { pool } = require('./db');
const { startScheduler } = require('./cron');
const { emailEnabled } = require('./services/mailer');

pool
  .query('SELECT COUNT(*) AS n FROM users')
  .then(() => {
    app.listen(config.port, () => {
      console.log(`Feza business API running on http://localhost:${config.port}`);
      console.log(`Daily report is sent at 23:59 (${config.timezone}). Email sending is ${emailEnabled ? 'ON' : 'OFF (SMTP_HOST is empty)'}.`);
    });
    startScheduler();
  })
  .catch((err) => {
    console.error(`Cannot use the database: ${err.message}`);
    console.error('Check the DB_ values in backend/.env and run "npm run setup".');
    process.exit(1);
  });
