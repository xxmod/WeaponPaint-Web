'use strict';

const express = require('express');
const {
  isValidSteamId,
  getPlayerLoadout,
  saveSkin,
  deleteSkin,
  saveAgent,
  saveMusic,
  savePin,
  syncSide,
  batchDeleteItems,
  batchCopyItems,
} = require('../db/repository');
const { getStickersByIds, getKeychainsByIds } = require('../services/catalog');
const { hasPassword, verifyPlayerCookie } = require('../services/playerAuth');

const router = express.Router();

function normalizeSide(raw) {
  return raw === 't' ? 't' : 'ct';
}

function collectEquippedExtras(loadout) {
  const stickerIds = new Set();
  const keychainIds = new Set();
  for (const side of ['ct', 't']) {
    const skins = (loadout[side] && loadout[side].skins) || {};
    for (const cfg of Object.values(skins)) {
      if (Array.isArray(cfg.stickers)) {
        for (const s of cfg.stickers) {
          if (s && Number(s.id) > 0) stickerIds.add(Number(s.id));
        }
      }
      if (cfg.keychain && Number(cfg.keychain.id) > 0) {
        keychainIds.add(Number(cfg.keychain.id));
      }
    }
  }
  return {
    stickers: getStickersByIds([...stickerIds]),
    keychains: getKeychainsByIds([...keychainIds]),
  };
}

router.param('steamid', (req, res, next, val) => {
  if (!isValidSteamId(val)) {
    return res.status(400).json({ error: '无效的 SteamID64' });
  }
  if (hasPassword(val)) {
    const authedSid = verifyPlayerCookie(req.cookies && req.cookies.wp_player_sid);
    if (authedSid !== String(val).trim()) {
      return res.status(401).json({ error: '该账号已设置密码，请先验证登录后操作' });
    }
  }
  return next();
});

router.get('/players/:steamid/loadout', async (req, res) => {
  try {
    const loadout = await getPlayerLoadout(req.params.steamid);
    const extras = collectEquippedExtras(loadout);
    res.json({ loadout, extras });
  } catch (err) {
    res.status(500).json({ error: `读取玩家配置失败：${err.message}` });
  }
});

router.put('/players/:steamid/skins', async (req, res) => {
  try {
    const { side, applyBoth, cfg } = req.body || {};
    if (!cfg || !Number(cfg.weaponDefindex)) {
      return res.status(400).json({ error: '缺少武器配置参数' });
    }
    await saveSkin(req.params.steamid, normalizeSide(side), cfg, Boolean(applyBoth));
    const loadout = await getPlayerLoadout(req.params.steamid);
    res.json({ ok: true, loadout, extras: collectEquippedExtras(loadout) });
  } catch (err) {
    res.status(500).json({ error: `保存皮肤失败：${err.message}` });
  }
});

router.delete('/players/:steamid/skins/:weaponDefindex', async (req, res) => {
  try {
    const side = normalizeSide(req.query.side || (req.body && req.body.side));
    const defindex = Number(req.params.weaponDefindex);
    if (!defindex) {
      return res.status(400).json({ error: '无效的武器编号' });
    }
    await deleteSkin(req.params.steamid, side, defindex);
    const loadout = await getPlayerLoadout(req.params.steamid);
    res.json({ ok: true, loadout, extras: collectEquippedExtras(loadout) });
  } catch (err) {
    res.status(500).json({ error: `删除皮肤失败：${err.message}` });
  }
});

router.put('/players/:steamid/agent', async (req, res) => {
  try {
    const { side, agentId } = req.body || {};
    await saveAgent(req.params.steamid, normalizeSide(side), agentId || '');
    const loadout = await getPlayerLoadout(req.params.steamid);
    res.json({ ok: true, loadout, extras: collectEquippedExtras(loadout) });
  } catch (err) {
    res.status(500).json({ error: `保存探员失败：${err.message}` });
  }
});

router.put('/players/:steamid/music', async (req, res) => {
  try {
    const { side, musicId, applyBoth } = req.body || {};
    await saveMusic(req.params.steamid, normalizeSide(side), Number(musicId) || 0, Boolean(applyBoth));
    const loadout = await getPlayerLoadout(req.params.steamid);
    res.json({ ok: true, loadout, extras: collectEquippedExtras(loadout) });
  } catch (err) {
    res.status(500).json({ error: `保存音乐盒失败：${err.message}` });
  }
});

router.put('/players/:steamid/pin', async (req, res) => {
  try {
    const { side, pinId, applyBoth } = req.body || {};
    await savePin(req.params.steamid, normalizeSide(side), Number(pinId) || 0, Boolean(applyBoth));
    const loadout = await getPlayerLoadout(req.params.steamid);
    res.json({ ok: true, loadout, extras: collectEquippedExtras(loadout) });
  } catch (err) {
    res.status(500).json({ error: `保存胸章失败：${err.message}` });
  }
});

router.post('/players/:steamid/sync-side', async (req, res) => {
  try {
    const fromSide = normalizeSide(req.body && req.body.fromSide);
    const result = await syncSide(req.params.steamid, fromSide);
    const loadout = await getPlayerLoadout(req.params.steamid);
    res.json({ ok: true, result, loadout, extras: collectEquippedExtras(loadout) });
  } catch (err) {
    res.status(500).json({ error: `同步阵营失败：${err.message}` });
  }
});

router.post('/players/:steamid/batch-delete', async (req, res) => {
  try {
    const { side, items } = req.body || {};
    if (!Array.isArray(items) || !items.length) {
      return res.status(400).json({ error: '请先选择要删除的配置项' });
    }
    const result = await batchDeleteItems(req.params.steamid, normalizeSide(side), items);
    const loadout = await getPlayerLoadout(req.params.steamid);
    res.json({ ok: true, result, loadout, extras: collectEquippedExtras(loadout) });
  } catch (err) {
    res.status(500).json({ error: `批量删除失败：${err.message}` });
  }
});

router.post('/players/:steamid/batch-copy', async (req, res) => {
  try {
    const { fromSide, items } = req.body || {};
    if (!Array.isArray(items) || !items.length) {
      return res.status(400).json({ error: '请先选择要复制的配置项' });
    }
    const result = await batchCopyItems(req.params.steamid, normalizeSide(fromSide), items);
    const loadout = await getPlayerLoadout(req.params.steamid);
    res.json({ ok: true, result, loadout, extras: collectEquippedExtras(loadout) });
  } catch (err) {
    res.status(500).json({ error: `批量复制失败：${err.message}` });
  }
});

module.exports = router;
