const cron = require('node-cron');
const config = require('./config');
const { pool } = require('./db');
const { shopToday, sendDailyReport } = require('./services/reports');

async function run(date, why) {
  try {
    const { report, email } = await sendDailyReport(date);
    console.log(`[report] ${date} (${why}): ${report.summary.invoice_count} invoices, total ${report.summary.total}, email ${email.status}`);
  } catch (err) {
    console.error(`[report] ${date} failed:`, err.message);
  }
}

function startScheduler() {
  // Every day at 23:59 shop time: email the day's report.
  cron.schedule('59 23 * * *', async () => run((await shopToday()).today, 'end of day'), { timezone: config.timezone });

  // If the server was off at 23:59 yesterday and there were sales, send that report now.
  (async () => {
    const { yesterday } = await shopToday();
    const [[logged]] = await pool.query('SELECT 1 AS ok FROM daily_report_log WHERE report_date = ?', [yesterday]);
    const [[sales]] = await pool.query(
      "SELECT COUNT(*) AS n FROM invoices WHERE status = 'PAID' AND created_at >= ? AND created_at < ? + INTERVAL 1 DAY",
      [yesterday, yesterday]
    );
    if (!logged && sales.n > 0) await run(yesterday, 'missed while server was off');
  })().catch((err) => console.error('[report] catch-up check failed:', err.message));
}

module.exports = { startScheduler };
