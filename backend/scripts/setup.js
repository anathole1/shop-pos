// Creates the database, tables, default roles and the first administrator.
// Safe to run again at any time: it never deletes or overwrites existing data.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const envPath = path.join(__dirname, '..', '.env');
if (!fs.existsSync(envPath)) {
  fs.copyFileSync(path.join(__dirname, '..', '.env.example'), envPath);
  console.log('Created backend/.env from .env.example');
}
let envText = fs.readFileSync(envPath, 'utf8');
if (/^JWT_SECRET=\s*$/m.test(envText)) {
  envText = envText.replace(/^JWT_SECRET=\s*$/m, `JWT_SECRET=${crypto.randomBytes(48).toString('hex')}`);
  fs.writeFileSync(envPath, envText);
  console.log('Generated JWT_SECRET in backend/.env');
}

const mysql = require('mysql2/promise');
const bcrypt = require('bcryptjs');
const config = require('../src/config');
const { DEFAULT_ROLES, ALL_KEYS } = require('../src/permissions');
const { DEFAULTS } = require('../src/services/settings');

async function main() {
  const { database, ...server } = config.db;
  if (!/^[A-Za-z0-9_]+$/.test(database)) throw new Error('DB_NAME may only contain letters, numbers and _');

  let conn;
  try {
    conn = await mysql.createConnection({ ...server, multipleStatements: true });
  } catch (err) {
    if (err.code === 'ER_ACCESS_DENIED_ERROR') {
      throw new Error(`MySQL refused the login for user "${server.user}". Put the correct DB_USER / DB_PASSWORD in backend/.env and run setup again.`);
    }
    throw err;
  }

  await conn.query(`CREATE DATABASE IF NOT EXISTS \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  await conn.query(`USE \`${database}\``);
  await conn.query(fs.readFileSync(path.join(__dirname, '..', 'src', 'schema.sql'), 'utf8'));
  // Columns added after the first version: add them to databases created earlier.
  const addColumn = async (table, column, definition) => {
    const [[found]] = await conn.query(
      'SELECT COUNT(*) AS n FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = ? AND column_name = ?',
      [table, column]
    );
    if (found.n) return;
    await conn.query(`ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` ${definition}`);
    console.log(`Added column ${table}.${column}`);
  };
  await addColumn('products', 'selling_price', 'DECIMAL(12,2) NULL AFTER category');
  await addColumn('products', 'image', 'VARCHAR(120) NULL AFTER selling_price');
  await addColumn('invoices', 'payment_method', "VARCHAR(20) NOT NULL DEFAULT 'CASH' AFTER note");
  console.log(`Database "${database}" and tables are ready`);

  for (const role of DEFAULT_ROLES) {
    const [[existing]] = await conn.query('SELECT id FROM roles WHERE name = ?', [role.name]);
    if (existing) continue;
    const [r] = await conn.query('INSERT INTO roles (name, description, is_system) VALUES (?, ?, ?)', [role.name, role.description, role.is_system]);
    await conn.query('INSERT INTO role_permissions (role_id, permission) VALUES ?', [role.permissions.map((p) => [r.insertId, p])]);
    console.log(`Created role: ${role.name}`);
  }
  // Admin always holds every permission, including ones added in later versions.
  const [[admin]] = await conn.query("SELECT id FROM roles WHERE name = 'Admin' AND is_system = 1");
  await conn.query('INSERT IGNORE INTO role_permissions (role_id, permission) VALUES ?', [ALL_KEYS.map((p) => [admin.id, p])]);

  for (const [name, value] of Object.entries(DEFAULTS)) {
    await conn.query('INSERT IGNORE INTO settings (name, value) VALUES (?, ?)', [name, value]);
  }

  const [[users]] = await conn.query('SELECT COUNT(*) AS n FROM users');
  if (users.n === 0) {
    const generated = !config.admin.password;
    const password = config.admin.password || crypto.randomBytes(9).toString('base64url');
    if (password.length < 8) throw new Error('ADMIN_PASSWORD must be at least 8 characters');
    await conn.query('INSERT INTO users (name, email, password_hash, role_id) VALUES (?, ?, ?, ?)', [
      config.admin.name, config.admin.email, await bcrypt.hash(password, 10), admin.id,
    ]);
    console.log('\nFirst administrator created:');
    console.log(`  Email:    ${config.admin.email}`);
    console.log(`  Password: ${generated ? password : '(the ADMIN_PASSWORD from backend/.env)'}`);
    if (generated) console.log('  Write this password down now. It is not stored anywhere and will not be shown again.');
  } else {
    console.log('Users already exist, no administrator was created');
  }

  await conn.end();
  console.log('\nSetup complete. Start the system with: npm run dev');
}

main().catch((err) => {
  console.error(`\nSetup failed: ${err.message}`);
  process.exit(1);
});
