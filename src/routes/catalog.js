'use strict';

const fs = require('fs');
const path = require('path');
const express = require('express');
const { MEDIA_DIR } = require('../config/settings');
const {
  getCatalogPayload,
  searchStickers,
  searchKeychains,
  getStickersByIds,
  getKeychainsByIds,
} = require('../services/catalog');
const { ensureLocalMedia } = require('../services/sync');

const router = express.Router();

router.get('/api/catalog', (req, res) => {
  res.json(getCatalogPayload());
});

router.get('/api/catalog/stickers', (req, res) => {
  if (req.query.ids) {
    const ids = String(req.query.ids).split(',').map((s) => Number(s.trim())).filter(Boolean);
    return res.json({ byId: getStickersByIds(ids) });
  }
  const q = String(req.query.q || '');
  const limit = Math.max(1, Math.min(200, Number(req.query.limit) || 80));
  const offset = Math.max(0, Number(req.query.offset) || 0);
  return res.json(searchStickers(q, limit, offset));
});

router.get('/api/catalog/keychains', (req, res) => {
  if (req.query.ids) {
    const ids = String(req.query.ids).split(',').map((s) => Number(s.trim())).filter(Boolean);
    return res.json({ byId: getKeychainsByIds(ids) });
  }
  const q = String(req.query.q || '');
  const limit = Math.max(1, Math.min(200, Number(req.query.limit) || 80));
  const offset = Math.max(0, Number(req.query.offset) || 0);
  return res.json(searchKeychains(q, limit, offset));
});

// 服务端本地图片路由（用户只访问服务端，绝不访问第三方图床）
router.get('/media/:type/:filename', async (req, res) => {
  const { type, filename } = req.params;
  if (!/^[a-zA-Z0-9._-]+$/.test(filename)) {
    return res.status(400).end();
  }

  if (type === 'avatars') {
    const avatarPath = path.join(MEDIA_DIR, 'avatars', filename);
    if (fs.existsSync(avatarPath)) {
      res.set('Cache-Control', 'public, max-age=86400');
      return res.sendFile(avatarPath);
    }
    return res.status(404).end();
  }

  const localPath = await ensureLocalMedia(type, filename);
  if (!localPath) {
    return res.status(404).end();
  }

  res.set('Cache-Control', 'public, max-age=604800, immutable');
  return res.sendFile(localPath);
});

module.exports = router;
