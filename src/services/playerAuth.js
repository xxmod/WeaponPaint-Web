'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { DATA_DIR, ensureDir } = require('../config/settings');

const PASSWORDS_FILE = path.join(DATA_DIR, 'player-passwords.json');
const SECRET_FILE = path.join(DATA_DIR, 'session-secret.key');

let cachedSecret = null;
let cachedPasswords = null;

function getSessionSecret() {
  if (cachedSecret) return cachedSecret;
  ensureDir(DATA_DIR);
  try {
    if (fs.existsSync(SECRET_FILE)) {
      const s = fs.readFileSync(SECRET_FILE, 'utf8').trim();
      if (s.length >= 32) {
        cachedSecret = s;
        return cachedSecret;
      }
    }
  } catch (_) {}
  cachedSecret = crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(SECRET_FILE, cachedSecret, { encoding: 'utf8', mode: 0o600 });
  return cachedSecret;
}

function loadPasswords() {
  if (cachedPasswords !== null) return cachedPasswords;
  try {
    if (fs.existsSync(PASSWORDS_FILE)) {
      cachedPasswords = JSON.parse(fs.readFileSync(PASSWORDS_FILE, 'utf8')) || {};
      return cachedPasswords;
    }
  } catch (err) {
    console.warn('[playerAuth] 读取 player-passwords.json 失败:', err.message);
  }
  cachedPasswords = {};
  return cachedPasswords;
}

function savePasswords(map) {
  ensureDir(DATA_DIR);
  fs.writeFileSync(PASSWORDS_FILE, JSON.stringify(map, null, 2), { encoding: 'utf8', mode: 0o600 });
  cachedPasswords = map;
}

function hashPassword(password, saltHex) {
  const salt = saltHex || crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return { salt, hash };
}

function safeEqualHex(a, b) {
  try {
    const ba = Buffer.from(String(a || ''), 'hex');
    const bb = Buffer.from(String(b || ''), 'hex');
    if (ba.length !== bb.length || ba.length === 0) return false;
    return crypto.timingSafeEqual(ba, bb);
  } catch (_) {
    return false;
  }
}

function hasPassword(steamid) {
  const sid = String(steamid || '').trim();
  const map = loadPasswords();
  return Boolean(map[sid] && map[sid].hash);
}

function getPasswordVersion(steamid) {
  const sid = String(steamid || '').trim();
  const map = loadPasswords();
  return (map[sid] && map[sid].updatedAt) ? String(map[sid].updatedAt) : '0';
}

function verifyPassword(steamid, password) {
  const sid = String(steamid || '').trim();
  const map = loadPasswords();
  const entry = map[sid];
  if (!entry || !entry.hash || !entry.salt) return false;
  const { hash } = hashPassword(password, entry.salt);
  return safeEqualHex(hash, entry.hash);
}

function setPassword(steamid, newPassword) {
  const sid = String(steamid || '').trim();
  const pw = String(newPassword || '');
  if (pw.length < 4 || pw.length > 64) {
    throw new Error('密码长度需在 4 到 64 位之间');
  }
  const map = Object.assign({}, loadPasswords());
  const { salt, hash } = hashPassword(pw);
  map[sid] = {
    salt,
    hash,
    updatedAt: Date.now(),
  };
  savePasswords(map);
}

function clearPassword(steamid) {
  const sid = String(steamid || '').trim();
  const map = Object.assign({}, loadPasswords());
  if (map[sid]) {
    delete map[sid];
    savePasswords(map);
  }
}

function signPayload(payload) {
  return crypto.createHmac('sha256', getSessionSecret()).update(payload).digest('hex');
}

function signPlayerCookie(steamid) {
  const sid = String(steamid || '').trim();
  const ver = getPasswordVersion(sid);
  const payload = `${sid}.${ver}`;
  const sig = signPayload(payload);
  return `${payload}.${sig}`;
}

function verifyPlayerCookie(cookieVal) {
  const raw = String(cookieVal || '').trim();
  if (!raw) return null;

  // 兼容旧版未签名 cookie（仅当该账号未设置密码时放行）
  if (/^\d{17}$/.test(raw)) {
    return hasPassword(raw) ? null : raw;
  }

  const parts = raw.split('.');
  if (parts.length !== 3) return null;
  const [sid, ver, sig] = parts;
  if (!/^\d{17}$/.test(sid)) return null;

  const expectedSig = signPayload(`${sid}.${ver}`);
  if (!safeEqualHex(sig, expectedSig)) return null;

  // 若密码已变更，旧 Cookie 自动失效
  if (ver !== getPasswordVersion(sid)) return null;

  return sid;
}

module.exports = {
  hasPassword,
  verifyPassword,
  setPassword,
  clearPassword,
  signPlayerCookie,
  verifyPlayerCookie,
};
