'use strict';

const mysql = require('mysql2/promise');
const { getSettings } = require('../config/settings');

let pool = null;
let poolKey = '';

function makePoolKey(db) {
  return `${db.host}:${db.port}/${db.database}@${db.user}:${db.password ? '1' : '0'}:${db.password.length}`;
}

function getPool() {
  const { db } = getSettings();
  const nextKey = makePoolKey(db);
  if (pool && poolKey === nextKey) {
    return pool;
  }
  if (pool) {
    const old = pool;
    pool = null;
    old.end().catch(() => {});
  }
  pool = mysql.createPool({
    host: db.host,
    port: db.port,
    user: db.user,
    password: db.password,
    database: db.database,
    charset: 'utf8mb4',
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
    connectTimeout: 8000,
    enableKeepAlive: true,
  });
  poolKey = nextKey;
  return pool;
}

async function resetPool() {
  if (pool) {
    const old = pool;
    pool = null;
    poolKey = '';
    await old.end().catch(() => {});
  }
}

async function testConnection(customDb) {
  const db = customDb || getSettings().db;
  const conn = await mysql.createConnection({
    host: db.host,
    port: Number(db.port) || 3306,
    user: db.user,
    password: db.password,
    database: db.database,
    charset: 'utf8mb4',
    connectTimeout: 8000,
  });
  try {
    const [rows] = await conn.query('SELECT VERSION() AS version');
    const [tables] = await conn.query(
      `SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = ? AND TABLE_NAME LIKE 'wp_player_%'`,
      [db.database]
    );
    return {
      ok: true,
      version: rows[0] ? rows[0].version : 'unknown',
      tables: tables.map((t) => t.TABLE_NAME),
    };
  } finally {
    await conn.end().catch(() => {});
  }
}

module.exports = {
  getPool,
  resetPool,
  testConnection,
};
