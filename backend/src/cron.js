const cron = require('node-cron');
const config = require('./config');
const { pool } = require('./db');
const { shopToday, sendDailyReport } = require('./services/reports');
const { sendInvoiceEmail } = require('./services/invoices');
const { emailEnabled } = require('./services/mailer');

// Invoice emails that could not be sent (no internet, mail server down) are tried again every 2 minutes,
// oldest first, for up to 7 days. "pending" for over 2 minutes means the server stopped in the middle of sending.
let retrying = false;
async function retryInvoiceEmails() {
  if (retrying) return;
  retrying = true;
  try {
    const [rows] = await pool.query(
      `SELECT id FROM invoices
        WHERE created_at >= NOW() - INTERVAL 7 DAY
          AND (email_status = 'failed' OR (email_status = 'pending' AND created_at < NOW() - INTERVAL 2 MINUTE))
        ORDER BY id LIMIT 25`
    );
    for (const row of rows) {
      const result = await sendInvoiceEmail(row.id);
      if (!result || result.status !== 'sent') break; // still not working: try again at the next round
      console.log(`[mail] invoice ${row.id}: email sent on retry`);
    }
  } catch (err) {
    console.error('[mail] retry failed:', err.message);
  } finally {
    retrying = false;
  }
}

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

  if (emailEnabled) {
    cron.schedule('*/2 * * * *', retryInvoiceEmails);
    retryInvoiceEmails();
  }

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
