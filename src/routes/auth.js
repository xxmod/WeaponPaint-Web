'use strict';

const express = require('express');
const { listPlayers, isValidSteamId } = require('../db/repository');
const { resolveProfiles } = require('../services/steam');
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
  return res.json({
    mode: 'player',
    player: {
      steamid: input,
      name: (prof && prof.name) || input,
      avatar: (prof && prof.avatar) || '',
      avatarColor: (prof && prof.avatarColor) || '#0D9488',
    },
  });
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
