const express = require('express');
const bcrypt = require('bcryptjs');
const { pool } = require('../db');
const { requirePermission } = require('../middleware/auth');
const { HttpError, cleanStr, isEmail, toId } = require('../utils');

const router = express.Router();
router.use(requirePermission('users.manage'));

// A user manager may only hand out roles whose permissions they hold themselves,
// otherwise they could create an Admin account and give themselves everything.
async function assertCanAssign(actor, roleId) {
  const [[role]] = await pool.query('SELECT id FROM roles WHERE id = ?', [roleId]);
  if (!role) throw new HttpError(400, 'Choose a role');
  const [perms] = await pool.query('SELECT permission FROM role_permissions WHERE role_id = ?', [roleId]);
  if (perms.some((p) => !actor.permissions.has(p.permission))) {
    throw new HttpError(403, 'You cannot give a role that has more permissions than your own');
  }
}

router.get('/', async (req, res) => {
  const [rows] = await pool.query(
    `SELECT u.id, u.name, u.email, u.role_id, r.name AS role, u.is_active, u.created_at
       FROM users u JOIN roles r ON r.id = u.role_id ORDER BY u.name`
  );
  res.json(rows);
});

router.post('/', async (req, res) => {
  const b = req.body || {};
  const name = cleanStr(b.name, 100);
  const email = cleanStr(b.email, 190).toLowerCase();
  const password = typeof b.password === 'string' ? b.password : '';
  const roleId = toId(b.role_id);
  if (!name) throw new HttpError(400, 'Name is required');
  if (!isEmail(email)) throw new HttpError(400, 'A valid email address is required');
  if (password.length < 8) throw new HttpError(400, 'Password must be at least 8 characters');
  await assertCanAssign(req.user, roleId);
  const [r] = await pool.query('INSERT INTO users (name, email, password_hash, role_id) VALUES (?, ?, ?, ?)', [
    name, email, await bcrypt.hash(password, 10), roleId,
  ]);
  res.status(201).json({ id: r.insertId });
});

router.put('/:id', async (req, res) => {
  const id = toId(req.params.id);
  const b = req.body || {};
  const [[target]] = await pool.query('SELECT id, role_id, is_active FROM users WHERE id = ?', [id]);
  if (!target) throw new HttpError(404, 'User not found');

  const name = cleanStr(b.name, 100);
  const email = cleanStr(b.email, 190).toLowerCase();
  const roleId = toId(b.role_id);
  const isActive = b.is_active ? 1 : 0;
  const password = typeof b.password === 'string' ? b.password : '';
  if (!name) throw new HttpError(400, 'Name is required');
  if (!isEmail(email)) throw new HttpError(400, 'A valid email address is required');
  if (password && password.length < 8) throw new HttpError(400, 'Password must be at least 8 characters');

  if (id === req.user.id && (roleId !== target.role_id || !isActive)) {
    throw new HttpError(400, 'You cannot change your own role or deactivate yourself');
  }
  // Editing someone (or moving them to a role) is only allowed within the actor's own permissions.
  await assertCanAssign(req.user, target.role_id);
  await assertCanAssign(req.user, roleId);

  await pool.query('UPDATE users SET name = ?, email = ?, role_id = ?, is_active = ? WHERE id = ?', [name, email, roleId, isActive, id]);
  if (password) await pool.query('UPDATE users SET password_hash = ? WHERE id = ?', [await bcrypt.hash(password, 10), id]);
  res.json({ ok: true });
});

module.exports = router;
