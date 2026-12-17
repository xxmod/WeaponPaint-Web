'use strict';

const crypto = require('crypto');
const { getSettings } = require('../config/settings');

const COOKIE_NAME = 'wp_admin_sid';
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const sessions = new Map();

function safeEqual(a, b) {
  const ba = Buffer.from(String(a || ''), 'utf8');
  const bb = Buffer.from(String(b || ''), 'utf8');
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

function cleanupSessions() {
  const now = Date.now();
  for (const [token, sess] of sessions.entries()) {
    if (sess.expiresAt <= now) sessions.delete(token);
  }
}

function createAdminSession(account) {
  cleanupSessions();
  const token = crypto.randomBytes(32).toString('hex');
  sessions.set(token, {
    account,
    createdAt: Date.now(),
    expiresAt: Date.now() + SESSION_TTL_MS,
  });
  return token;
}

function getAdminSession(req) {
  const token = req.cookies && req.cookies[COOKIE_NAME];
  if (!token) return null;
  const sess = sessions.get(token);
  if (!sess) return null;
  if (sess.expiresAt <= Date.now()) {
    sessions.delete(token);
    return null;
  }
  return sess;
}

function destroyAdminSession(req) {
  const token = req.cookies && req.cookies[COOKIE_NAME];
  if (token) sessions.delete(token);
}

function verifyAdminCredentials(account, password) {
  const { admin } = getSettings();
  if (!admin.account) {
    return { ok: false, message: '服务端未配置 ADMIN_ACCOUNT' };
  }
  if (!admin.password) {
    return { ok: false, message: '服务端未在 .env 中配置 ADMIN_PASSWORD，禁止登录管理员设置页' };
  }
  if (!safeEqual(String(account || '').trim(), admin.account) || !safeEqual(password, admin.password)) {
    return { ok: false, message: '管理员账号或密码错误' };
  }
  return { ok: true, account: admin.account };
}

function isAdminAccountInput(input) {
  const { admin } = getSettings();
  const val = String(input || '').trim();
  return Boolean(admin.account && val && safeEqual(val, admin.account));
}

function requireAdmin(req, res, next) {
  const sess = getAdminSession(req);
  if (!sess) {
    return res.status(401).json({ error: '管理员未登录或会话已过期' });
  }
  req.adminSession = sess;
  return next();
}

module.exports = {
  COOKIE_NAME,
  SESSION_TTL_MS,
  createAdminSession,
  getAdminSession,
  destroyAdminSession,
  verifyAdminCredentials,
  isAdminAccountInput,
  requireAdmin,
};
