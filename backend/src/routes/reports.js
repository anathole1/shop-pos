const express = require('express');
const { requirePermission } = require('../middleware/auth');
const { HttpError, isDate } = require('../utils');
const {
  shopToday, buildDailyReport, buildRangeReport, buildMonthlyReport, buildStockReport, buildMovementReport, buildDashboard, sendDailyReport,
} = require('../services/reports');

const router = express.Router();
router.use(requirePermission('reports.view'));

async function dateOrToday(value) {
  if (value === undefined || value === '') return (await shopToday()).today;
  if (!isDate(value)) throw new HttpError(400, 'Date must look like 2026-12-31');
  return value;
}

router.get('/dashboard', async (req, res) => {
  res.json(await buildDashboard(req.query.period));
});

router.get('/daily', async (req, res) => {
  res.json(await buildDailyReport(await dateOrToday(req.query.date)));
});

router.get('/range', async (req, res) => {
  const to = await dateOrToday(req.query.to);
  const from = await dateOrToday(req.query.from);
  if (from > to) throw new HttpError(400, 'The start date must be before the end date');
  res.json(await buildRangeReport(from, to));
});

router.get('/monthly', async (req, res) => {
  const thisYear = Number((await shopToday()).today.slice(0, 4));
  const year = req.query.year === undefined || req.query.year === '' ? thisYear : Number(req.query.year);
  if (!Number.isInteger(year) || year < 2000 || year > thisYear + 1) throw new HttpError(400, 'Choose a valid year');
  res.json({ ...(await buildMonthlyReport(year)), this_year: thisYear });
});

router.get('/stock', async (req, res) => {
  res.json(await buildStockReport());
});

router.get('/movements', async (req, res) => {
  const to = await dateOrToday(req.query.to);
  const from = await dateOrToday(req.query.from);
  if (from > to) throw new HttpError(400, 'The start date must be before the end date');
  res.json(await buildMovementReport(from, to, req.query.type));
});

// Email the report for a day right now (the scheduler also does this automatically at 23:59).
router.post('/daily/send', async (req, res) => {
  const { email } = await sendDailyReport(await dateOrToday(req.body?.date));
  res.json(email);
});

module.exports = router;
