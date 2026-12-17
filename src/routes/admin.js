'use strict';

const express = require('express');
const cron = require('node-cron');
const { requireAdmin } = require('../middleware/adminAuth');
const { getSettings, getPublicSettings, saveRuntimeSettings } = require('../config/settings');
const { testConnection, resetPool } = require('../db/pool');
const { getMediaStats } = require('../services/catalog');
const { runSync, getSyncState } = require('../services/sync');
const { reloadScheduler, getSchedulerInfo } = require('../services/scheduler');
const { clearSteamCache, getSteamCacheCount } = require('../services/steam');

const router = express.Router();

router.use(requireAdmin);

router.get('/status', async (req, res) => {
  let dbStatus;
  try {
    dbStatus = await testConnection();
  } catch (err) {
    dbStatus = { ok: false, error: err.message };
  }

  res.json({
    account: req.adminSession.account,
    settings: getPublicSettings(),
    dbStatus,
    media: getMediaStats(),
    sync: getSyncState(),
    scheduler: getSchedulerInfo(),
    steamCacheCount: getSteamCacheCount(),
  });
});

router.post('/db/test', async (req, res) => {
  const body = req.body || {};
  const current = getSettings().db;
  const candidate = {
    host: typeof body.host === 'string' && body.host.trim() ? body.host.trim() : current.host,
    port: body.port != null && body.port !== '' ? Number(body.port) : current.port,
    user: typeof body.user === 'string' && body.user.trim() ? body.user.trim() : current.user,
    database: typeof body.database === 'string' && body.database.trim() ? body.database.trim() : current.database,
    password: body.clearPassword
      ? ''
      : (typeof body.password === 'string' && body.password !== '' ? body.password : current.password),
  };

  try {
    const result = await testConnection(candidate);
    res.json(result);
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

router.put('/settings', async (req, res) => {
  const patch = req.body || {};
  if (patch.sync && typeof patch.sync.cron === 'string' && patch.sync.cron.trim()) {
    if (!cron.validate(patch.sync.cron.trim())) {
      return res.status(400).json({ error: `无效的 Cron 表达式：${patch.sync.cron}` });
    }
  }

  try {
    saveRuntimeSettings(patch);
    if (patch.db) {
      await resetPool();
    }
    const scheduler = reloadScheduler();
    res.json({
      ok: true,
      settings: getPublicSettings(),
      scheduler,
    });
  } catch (err) {
    res.status(500).json({ error: `保存配置失败：${err.message}` });
  }
});

router.post('/sync/start', (req, res) => {
  if (getSyncState().running) {
    return res.status(409).json({ error: '同步任务已在运行中' });
  }
  const allStickers = Boolean(req.body && req.body.allStickers);
  runSync({ allStickers }).catch(() => {});
  return res.json({ ok: true, sync: getSyncState() });
});

router.get('/sync/status', (req, res) => {
  res.json({
    sync: getSyncState(),
    media: getMediaStats(),
  });
});

router.post('/cache/clear-steam', (req, res) => {
  clearSteamCache();
  res.json({ ok: true, steamCacheCount: getSteamCacheCount() });
});

module.exports = router;
