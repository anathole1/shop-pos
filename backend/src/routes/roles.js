const express = require('express');
const { pool, withTransaction } = require('../db');
const { requirePermission } = require('../middleware/auth');
const { HttpError, cleanStr, toId } = require('../utils');
const { PERMISSIONS, ALL_KEYS } = require('../permissions');

const router = express.Router();

// The users screen needs the role list too, so both kinds of manager may read it.
router.get('/', requirePermission('roles.manage', 'users.manage'), async (req, res) => {
  const [roles] = await pool.query(
    `SELECT r.id, r.name, r.description, r.is_system, (SELECT COUNT(*) FROM users WHERE role_id = r.id) AS user_count
       FROM roles r ORDER BY r.is_system DESC, r.name`
  );
  const [perms] = await pool.query('SELECT role_id, permission FROM role_permissions');
  for (const role of roles) role.permissions = perms.filter((p) => p.role_id === role.id).map((p) => p.permission);
  res.json({ roles, permissions: PERMISSIONS });
});

function readBody(req) {
  const name = cleanStr(req.body?.name, 50);
  const description = cleanStr(req.body?.description, 255);
  const permissions = [...new Set(Array.isArray(req.body?.permissions) ? req.body.permissions : [])];
  if (!name) throw new HttpError(400, 'Role name is required');
  if (permissions.some((p) => !ALL_KEYS.includes(p))) throw new HttpError(400, 'Unknown permission');
  // Nobody can grant a permission they do not hold themselves.
  if (permissions.some((p) => !req.user.permissions.has(p))) throw new HttpError(403, 'You cannot grant a permission you do not have');
  return { name, description, permissions };
}

async function savePermissions(conn, roleId, permissions) {
  await conn.query('DELETE FROM role_permissions WHERE role_id = ?', [roleId]);
  if (permissions.length) {
    await conn.query('INSERT INTO role_permissions (role_id, permission) VALUES ?', [permissions.map((p) => [roleId, p])]);
  }
}

router.post('/', requirePermission('roles.manage'), async (req, res) => {
  const { name, description, permissions } = readBody(req);
  const id = await withTransaction(async (conn) => {
    const [r] = await conn.query('INSERT INTO roles (name, description) VALUES (?, ?)', [name, description]);
    await savePermissions(conn, r.insertId, permissions);
    return r.insertId;
  });
  res.status(201).json({ id });
});

async function editableRole(id) {
  const [[role]] = await pool.query('SELECT id, is_system FROM roles WHERE id = ?', [toId(id)]);
  if (!role) throw new HttpError(404, 'Role not found');
  if (role.is_system) throw new HttpError(400, 'The Admin role cannot be changed');
  return role;
}

router.put('/:id', requirePermission('roles.manage'), async (req, res) => {
  const role = await editableRole(req.params.id);
  if (role.id === req.user.role_id) throw new HttpError(400, 'You cannot change your own role');
  const { name, description, permissions } = readBody(req);
  await withTransaction(async (conn) => {
    await conn.query('UPDATE roles SET name = ?, description = ? WHERE id = ?', [name, description, role.id]);
    await savePermissions(conn, role.id, permissions);
  });
  res.json({ ok: true });
});

router.delete('/:id', requirePermission('roles.manage'), async (req, res) => {
  const role = await editableRole(req.params.id);
  const [[used]] = await pool.query('SELECT COUNT(*) AS n FROM users WHERE role_id = ?', [role.id]);
  if (used.n) throw new HttpError(409, `${used.n} user(s) still have this role. Move them to another role first.`);
  await pool.query('DELETE FROM roles WHERE id = ?', [role.id]);
  res.json({ ok: true });
});

module.exports = router;
