const mysql = require('mysql2/promise');
const config = require('./config');

const pool = mysql.createPool({
  ...config.db,
  connectionLimit: 10,
  dateStrings: true, // dates come back as 'YYYY-MM-DD HH:MM:SS' in shop-local time
  decimalNumbers: true, // DECIMAL columns come back as JS numbers
});

// Every connection works in the shop's time zone.
pool.on('connection', (conn) => {
  conn.query('SET time_zone = ?', [config.utcOffset()]);
});

async function withTransaction(work) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const result = await work(conn);
    await conn.commit();
    return result;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

module.exports = { pool, withTransaction };
