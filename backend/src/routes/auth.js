const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { rateLimit } = require('express-rate-limit');
const config = require('../config');
const { pool } = require('../db');
const { authenticate, loadUser, publicUser } = require('../middleware/auth');
const { HttpError, cleanStr } = require('../utils');
const { getSettings } = require('../services/settings');

const router = express.Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many sign-in attempts. Please wait a few minutes and try again.' },
});

router.post('/login', loginLimiter, async (req, res) => {
  const email = cleanStr(req.body?.email, 190).toLowerCase();
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const [[row]] = await pool.query('SELECT id, password_hash, is_active FROM users WHERE email = ?', [email]);
  const ok = row ? await bcrypt.compare(password, row.password_hash) : false;
  if (!ok) throw new HttpError(401, 'Wrong email or password');
  if (!row.is_active) throw new HttpError(403, 'This account has been deactivated');
  const user = await loadUser(row.id);
  const token = jwt.sign({ sub: row.id }, config.jwtSecret, { expiresIn: '12h' });
  res.json({ token, user: publicUser(user) });
});

// The sign-in page shows the shop's name and logo before anyone is signed in. Nothing else is public.
router.get('/shop', async (req, res) => {
  const { shop_name, shop_logo } = await getSettings();
  res.json({ shop_name, shop_logo });
});

router.get('/me', authenticate, (req, res) => {
  res.json({ user: publicUser(req.user) });
});

router.post('/change-password', authenticate, async (req, res) => {
  const current = typeof req.body?.current_password === 'string' ? req.body.current_password : '';
  const next = typeof req.body?.new_password === 'string' ? req.body.new_password : '';
  if (next.length < 8) throw new HttpError(400, 'The new password must be at least 8 characters');
  const [[row]] = await pool.query('SELECT password_hash FROM users WHERE id = ?', [req.user.id]);
  if (!(await bcrypt.compare(current, row.password_hash))) throw new HttpError(400, 'The current password is wrong');
  await pool.query('UPDATE users SET password_hash = ? WHERE id = ?', [await bcrypt.hash(next, 10), req.user.id]);
  res.json({ ok: true });
});

module.exports = router;
