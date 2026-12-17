'use strict';

const express = require('express');
const { listPlayers, isValidSteamId } = require('../db/repository');
const { resolveProfiles } = require('../services/steam');
const {
  hasPassword,
  verifyPassword,
  setPassword,
  clearPassword,
  signPlayerCookie,
  verifyPlayerCookie,
} = require('../services/playerAuth');
const {
  COOKIE_NAME,
  SESSION_TTL_MS,
  createAdminSession,
  getAdminSession,
  destroyAdminSession,
  verifyAdminCredentials,
  isAdminAccountInput,
} = require('../middleware/adminAuth');

const router = express.Router();
const PLAYER_COOKIE_NAME = 'wp_player_sid';
const PLAYER_COOKIE_TTL_MS = 400 * 24 * 60 * 60 * 1000; // 400 天

function setPlayerCookie(res, steamid) {
  res.cookie(PLAYER_COOKIE_NAME, signPlayerCookie(steamid), {
    httpOnly: true,
    sameSite: 'lax',
    maxAge: PLAYER_COOKIE_TTL_MS,
    path: '/',
  });
}

// 获取已有玩家列表（若数据库暂未配置/不可达，仍优雅返回空列表以便管理员登录配置）
router.get('/players', async (req, res) => {
  try {
    const rawPlayers = await listPlayers();
    const profiles = await resolveProfiles(rawPlayers.map((p) => p.steamid));
    const players = rawPlayers.map((p) => {
      const prof = profiles[p.steamid] || {};
      return {
        steamid: p.steamid,
        itemCount: p.itemCount,
        name: prof.name || p.steamid,
        avatar: prof.avatar || '',
        avatarColor: prof.avatarColor || '#0D9488',
        hasPassword: hasPassword(p.steamid),
      };
    });
    res.json({ players, dbError: null });
  } catch (err) {
    res.json({
      players: [],
      dbError: `数据库连接失败：${err.message}`,
    });
  }
});

// 识别登录输入：管理员账号 or SteamID64
router.post('/auth/identify', async (req, res) => {
  const input = String((req.body && req.body.account) || '').trim();
  if (!input) {
    return res.status(400).json({ error: '请选择玩家或输入 SteamID64' });
  }

  if (isAdminAccountInput(input)) {
    return res.json({
      mode: 'admin',
      account: input,
      requirePassword: true,
    });
  }

  if (!isValidSteamId(input)) {
    return res.status(400).json({ error: '请输入有效的 17 位 SteamID64，或输入管理员账号' });
  }

  const profiles = await resolveProfiles([input]);
  const prof = profiles[input];
  const protectedAcc = hasPassword(input);
  const playerObj = {
    steamid: input,
    name: (prof && prof.name) || input,
    avatar: (prof && prof.avatar) || '',
    avatarColor: (prof && prof.avatarColor) || '#0D9488',
    hasPassword: protectedAcc,
  };

  if (protectedAcc) {
    return res.json({
      mode: 'player_password',
      requirePassword: true,
      player: playerObj,
    });
  }

  setPlayerCookie(res, input);
  return res.json({
    mode: 'player',
    player: playerObj,
  });
});

// 玩家密码登录
router.post('/auth/player/login', async (req, res) => {
  const sid = String((req.body && req.body.steamid) || '').trim();
  const password = String((req.body && req.body.password) || '');
  if (!isValidSteamId(sid)) {
    return res.status(400).json({ error: '无效的 SteamID64' });
  }
  if (hasPassword(sid) && !verifyPassword(sid, password)) {
    return res.status(401).json({ error: '登录密码错误' });
  }
  const profiles = await resolveProfiles([sid]);
  const prof = profiles[sid];
  setPlayerCookie(res, sid);
  return res.json({
    ok: true,
    player: {
      steamid: sid,
      name: (prof && prof.name) || sid,
      avatar: (prof && prof.avatar) || '',
      avatarColor: (prof && prof.avatarColor) || '#0D9488',
      hasPassword: hasPassword(sid),
    },
  });
});

// 读取已记忆的玩家 Cookie 会话
router.get('/auth/player/session', async (req, res) => {
  const sid = verifyPlayerCookie(req.cookies && req.cookies[PLAYER_COOKIE_NAME]);
  if (!sid) {
    return res.json({ authenticated: false });
  }
  const profiles = await resolveProfiles([sid]);
  const prof = profiles[sid];
  // 顺便刷新为最新签名 Cookie（兼容旧版未签名 Cookie 平滑升级）
  setPlayerCookie(res, sid);
  return res.json({
    authenticated: true,
    player: {
      steamid: sid,
      name: (prof && prof.name) || sid,
      avatar: (prof && prof.avatar) || '',
      avatarColor: (prof && prof.avatarColor) || '#0D9488',
      hasPassword: hasPassword(sid),
    },
  });
});

// 设置 / 修改 / 清除当前已登录玩家的密码
router.put('/auth/player/password', (req, res) => {
  const sid = verifyPlayerCookie(req.cookies && req.cookies[PLAYER_COOKIE_NAME]);
  if (!sid) {
    return res.status(401).json({ error: '请先登录玩家账号' });
  }
  const { currentPassword, newPassword, clear } = req.body || {};
  const alreadySet = hasPassword(sid);

  if (alreadySet && !verifyPassword(sid, currentPassword || '')) {
    return res.status(400).json({ error: '当前密码不正确' });
  }

  try {
    if (clear) {
      clearPassword(sid);
    } else {
      setPassword(sid, newPassword);
    }
    setPlayerCookie(res, sid);
    return res.json({ ok: true, hasPassword: hasPassword(sid) });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

// 玩家退出并清除记忆 Cookie
router.post('/auth/player/logout', (req, res) => {
  res.clearCookie(PLAYER_COOKIE_NAME, { path: '/' });
  res.json({ ok: true });
});

// 管理员密码校验登录
router.post('/auth/admin/login', (req, res) => {
  const account = String((req.body && req.body.account) || '').trim();
  const password = String((req.body && req.body.password) || '');
  const check = verifyAdminCredentials(account, password);
  if (!check.ok) {
    return res.status(401).json({ error: check.message });
  }

  const token = createAdminSession(check.account);
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    maxAge: SESSION_TTL_MS,
    path: '/',
  });
  return res.json({ ok: true, account: check.account });
});

router.post('/auth/admin/logout', (req, res) => {
  destroyAdminSession(req);
  res.clearCookie(COOKIE_NAME, { path: '/' });
  res.json({ ok: true });
});

router.get('/auth/admin/session', (req, res) => {
  const sess = getAdminSession(req);
  if (!sess) return res.json({ authenticated: false });
  return res.json({ authenticated: true, account: sess.account });
});

module.exports = router;
