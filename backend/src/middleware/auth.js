const jwt = require('jsonwebtoken');
const config = require('../config');
const { pool } = require('../db');
const { HttpError } = require('../utils');

async function loadUser(id) {
  const [[user]] = await pool.query(
    `SELECT u.id, u.name, u.email, u.is_active, u.role_id, r.name AS role
       FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = ?`,
    [id]
  );
  if (!user || !user.is_active) return null;
  const [rows] = await pool.query('SELECT permission FROM role_permissions WHERE role_id = ?', [user.role_id]);
  user.permissions = new Set(rows.map((r) => r.permission));
  return user;
}

// Permissions are read from the database on every request, so changing a role
// or deactivating a user takes effect immediately.
async function authenticate(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token) throw new HttpError(401, 'Please sign in');
  let payload;
  try {
    payload = jwt.verify(token, config.jwtSecret);
  } catch {
    throw new HttpError(401, 'Your session has expired, please sign in again');
  }
  const user = await loadUser(payload.sub);
  if (!user) throw new HttpError(401, 'This account is not active');
  req.user = user;
  next();
}

// Allows the request when the user has at least one of the listed permissions.
function requirePermission(...keys) {
  return (req, res, next) => {
    if (keys.some((k) => req.user.permissions.has(k))) return next();
    throw new HttpError(403, 'You do not have permission to do this');
  };
}

function publicUser(user) {
  return { id: user.id, name: user.name, email: user.email, role: user.role, permissions: [...user.permissions] };
}

module.exports = { authenticate, requirePermission, loadUser, publicUser };
