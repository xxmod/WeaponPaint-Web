'use strict';

const fs = require('fs');
const path = require('path');
const { getSettings, ensureDir, CATALOG_DIR, MEDIA_DIR } = require('../config/settings');
const { WEAPON_BY_SLUG, normalizeRarity } = require('../config/constants');
const { fetchJson, downloadFile } = require('./http');
const {
  CATALOG_FILE,
  STICKERS_FILE,
  KEYCHAINS_FILE,
  META_FILE,
  MEDIA_INDEX_FILE,
  reloadCatalog,
  getRemoteUrlForMedia,
} = require('./catalog');

const syncState = {
  running: false,
  stage: 'idle',
  startedAt: null,
  finishedAt: null,
  lastError: null,
  progress: {
    done: 0,
    total: 0,
    downloaded: 0,
    skipped: 0,
    failed: 0,
  },
  logs: [],
};

function pushLog(msg) {
  const line = `[${new Date().toISOString()}] ${msg}`;
  syncState.logs.push(line);
  if (syncState.logs.length > 200) {
    syncState.logs.splice(0, syncState.logs.length - 200);
  }
  console.log('[sync]', msg);
}

function getSyncState() {
  return {
    running: syncState.running,
    stage: syncState.stage,
    startedAt: syncState.startedAt,
    finishedAt: syncState.finishedAt,
    lastError: syncState.lastError,
    progress: Object.assign({}, syncState.progress),
    logs: syncState.logs.slice(-80),
  };
}

function extractTrailingInt(idStr) {
  const m = String(idStr || '').match(/(\d+)$/);
  return m ? Number(m[1]) : 0;
}

function safeSlugFile(str) {
  return String(str || '').replace(/[^a-zA-Z0-9._-]+/g, '_');
}

function extractSkinTitle(item) {
  if (item && item.pattern && item.pattern.name) return item.pattern.name;
  const full = String((item && item.name) || '');
  const idx = full.indexOf('|');
  return idx >= 0 ? full.slice(idx + 1).trim() : full.trim();
}

function normalizeAgentModel(modelPlayer) {
  let s = String(modelPlayer || '').trim().replace(/\\/g, '/');
  s = s.replace(/^characters\/models\//i, '').replace(/\.vmdl$/i, '');
  return s;
}

function indexById(arr) {
  const map = new Map();
  if (Array.isArray(arr)) {
    for (const item of arr) {
      if (item && item.id != null) map.set(String(item.id), item);
    }
  }
  return map;
}

async function runPool(items, concurrency, worker) {
  let index = 0;
  const runners = [];
  const count = Math.min(concurrency, items.length);
  for (let i = 0; i < count; i++) {
    runners.push((async () => {
      while (index < items.length) {
        const cur = index++;
        await worker(items[cur], cur);
      }
    })());
  }
  await Promise.all(runners);
}

async function runSync(options = {}) {
  if (syncState.running) {
    throw new Error('同步任务已在运行中，请等待当前任务完成');
  }

  const settings = getSettings();
  const apiBase = settings.sync.apiBase;
  const allStickers = Boolean(options.allStickers || settings.sync.prefetchStickers);
  const concurrency = settings.sync.concurrency || 12;

  syncState.running = true;
  syncState.stage = 'fetching_metadata';
  syncState.startedAt = new Date().toISOString();
  syncState.finishedAt = null;
  syncState.lastError = null;
  syncState.progress = { done: 0, total: 0, downloaded: 0, skipped: 0, failed: 0 };
  syncState.logs = [];

  try {
    ensureDir(CATALOG_DIR);
    ensureDir(MEDIA_DIR);

    pushLog(`开始同步 CS2 数据源: ${apiBase}${settings.sync.proxyUrl ? ` (代理: ${settings.sync.proxyUrl})` : ' (直连)'}`);

    const endpoints = [
      'skins.json',
      'agents.json',
      'music_kits.json',
      'collectibles.json',
      'stickers.json',
      'keychains.json',
    ];

    const zhData = {};
    const enData = {};

    for (const ep of endpoints) {
      pushLog(`拉取中英文元数据: ${ep}`);
      const [zh, en] = await Promise.all([
        fetchJson(`${apiBase}/zh-CN/${ep}`, { timeoutMs: 45000 }),
        fetchJson(`${apiBase}/en/${ep}`, { timeoutMs: 45000 }),
      ]);
      zhData[ep] = zh;
      enData[ep] = en;
    }

    syncState.stage = 'transforming';
    pushLog('正在解析并规范化全量 CS2 数据...');

    const mediaIndex = {};
    const downloadQueue = [];

    // 1. Skins (Weapons + Knives + Gloves)
    const enSkinsMap = indexById(enData['skins.json']);
    const seenSkinKey = new Set();
    const skins = [];

    for (const item of zhData['skins.json'] || []) {
      const slug = item && item.weapon && item.weapon.id;
      const weapon = WEAPON_BY_SLUG.get(slug);
      if (!weapon) continue;
      const paintId = Number(item.paint_index);
      if (!Number.isFinite(paintId) || paintId <= 0) continue;

      const key = `${weapon.defindex}:${paintId}`;
      if (seenSkinKey.has(key)) continue;
      seenSkinKey.add(key);

      const enItem = enSkinsMap.get(String(item.id)) || item;
      const filename = `${weapon.defindex}_${paintId}.png`;
      if (item.image) {
        mediaIndex[`skins/${filename}`] = item.image;
        downloadQueue.push({ type: 'skins', filename, url: item.image });
      }

      skins.push({
        weaponDefindex: weapon.defindex,
        weaponSlug: weapon.slug,
        weaponNameZh: weapon.nameZh,
        weaponNameEn: weapon.nameEn,
        category: weapon.category,
        subcategory: weapon.subcategory,
        side: weapon.side,
        paintId,
        nameZh: extractSkinTitle(item),
        nameEn: extractSkinTitle(enItem),
        rarity: normalizeRarity(item.rarity),
        minFloat: typeof item.min_float === 'number' ? item.min_float : 0,
        maxFloat: typeof item.max_float === 'number' ? item.max_float : 1,
        image: `/media/skins/${filename}`,
      });
    }

    // 2. Agents
    const enAgentsMap = indexById(enData['agents.json']);
    const seenAgent = new Set();
    const agents = [];

    for (const item of zhData['agents.json'] || []) {
      const modelId = normalizeAgentModel(item.model_player);
      if (!modelId || seenAgent.has(modelId)) continue;
      seenAgent.add(modelId);

      const enItem = enAgentsMap.get(String(item.id)) || item;
      const teamId = String((item.team && item.team.id) || '').toLowerCase();
      const side = teamId.includes('counter') ? 'ct' : 't';
      const filename = `${safeSlugFile(modelId)}.png`;

      if (item.image) {
        mediaIndex[`agents/${filename}`] = item.image;
        downloadQueue.push({ type: 'agents', filename, url: item.image });
      }

      agents.push({
        id: modelId,
        nameZh: item.name || modelId,
        nameEn: enItem.name || modelId,
        side,
        rarity: normalizeRarity(item.rarity),
        image: `/media/agents/${filename}`,
      });
    }

    // 3. Music Kits (过滤掉 _st 重复项，只保留基础整数 music_id)
    const enMusicMap = indexById(enData['music_kits.json']);
    const seenMusic = new Set();
    const music = [];

    for (const item of zhData['music_kits.json'] || []) {
      const rawId = String(item.id || '');
      if (rawId.endsWith('_st')) continue;
      const id = extractTrailingInt(rawId);
      if (!id || seenMusic.has(id)) continue;
      seenMusic.add(id);

      const enItem = enMusicMap.get(rawId) || item;
      const filename = `${id}.png`;
      if (item.image) {
        mediaIndex[`music/${filename}`] = item.image;
        downloadQueue.push({ type: 'music', filename, url: item.image });
      }

      music.push({
        id,
        nameZh: item.name || `Music Kit #${id}`,
        nameEn: enItem.name || `Music Kit #${id}`,
        rarity: normalizeRarity(item.rarity || 'restricted'),
        image: `/media/music/${filename}`,
      });
    }

    // 4. Pins / Collectibles
    const enPinsMap = indexById(enData['collectibles.json']);
    const seenPins = new Set();
    const pins = [];

    for (const item of zhData['collectibles.json'] || []) {
      const id = extractTrailingInt(item.id);
      if (!id || seenPins.has(id)) continue;
      // 保留所有 Pin 和可佩戴纪念章，Pin 排在前面
      const isPin = String(item.type || '').toLowerCase() === 'pin';
      seenPins.add(id);

      const enItem = enPinsMap.get(String(item.id)) || item;
      const filename = `${id}.png`;
      if (item.image) {
        mediaIndex[`pins/${filename}`] = item.image;
        downloadQueue.push({ type: 'pins', filename, url: item.image });
      }

      pins.push({
        id,
        nameZh: item.name || `Pin #${id}`,
        nameEn: enItem.name || `Pin #${id}`,
        rarity: normalizeRarity(item.rarity || 'restricted'),
        isPin,
        image: `/media/pins/${filename}`,
      });
    }
    pins.sort((a, b) => Number(b.isPin) - Number(a.isPin) || a.id - b.id);

    // 5. Keychains (Charms)
    const enKeychainsMap = indexById(enData['keychains.json']);
    const seenKeychains = new Set();
    const keychains = [];

    for (const item of zhData['keychains.json'] || []) {
      const id = extractTrailingInt(item.id);
      if (!id || seenKeychains.has(id)) continue;
      seenKeychains.add(id);

      const enItem = enKeychainsMap.get(String(item.id)) || item;
      const filename = `${id}.png`;
      if (item.image) {
        mediaIndex[`keychains/${filename}`] = item.image;
        downloadQueue.push({ type: 'keychains', filename, url: item.image });
      }

      keychains.push({
        id,
        nameZh: item.name || `Charm #${id}`,
        nameEn: enItem.name || `Charm #${id}`,
        rarity: normalizeRarity(item.rarity || 'milspec'),
        image: `/media/keychains/${filename}`,
      });
    }

    // 6. Stickers (默认按需落盘缓存，若 allStickers=true 则加入预下载队列)
    const enStickersMap = indexById(enData['stickers.json']);
    const seenStickers = new Set();
    const stickers = [];

    for (const item of zhData['stickers.json'] || []) {
      const id = extractTrailingInt(item.id);
      if (!id || seenStickers.has(id)) continue;
      seenStickers.add(id);

      const enItem = enStickersMap.get(String(item.id)) || item;
      const filename = `${id}.png`;
      if (item.image) {
        mediaIndex[`stickers/${filename}`] = item.image;
        if (allStickers) {
          downloadQueue.push({ type: 'stickers', filename, url: item.image });
        }
      }

      stickers.push({
        id,
        nameZh: item.name || `Sticker #${id}`,
        nameEn: enItem.name || `Sticker #${id}`,
        rarity: normalizeRarity(item.rarity || 'milspec'),
        image: `/media/stickers/${filename}`,
      });
    }

    // 先写入元数据文件，这样即便图片还在下载，服务也能立即可用
    const meta = {
      updatedAt: new Date().toISOString(),
      apiBase,
      counts: {
        skins: skins.length,
        agents: agents.length,
        music: music.length,
        pins: pins.length,
        keychains: keychains.length,
        stickers: stickers.length,
      },
    };

    fs.writeFileSync(CATALOG_FILE, JSON.stringify({ skins, agents, music, pins }), 'utf8');
    fs.writeFileSync(STICKERS_FILE, JSON.stringify(stickers), 'utf8');
    fs.writeFileSync(KEYCHAINS_FILE, JSON.stringify(keychains), 'utf8');
    fs.writeFileSync(MEDIA_INDEX_FILE, JSON.stringify(mediaIndex), 'utf8');
    fs.writeFileSync(META_FILE, JSON.stringify(meta, null, 2), 'utf8');
    reloadCatalog();

    pushLog(`元数据已保存：皮肤 ${skins.length}、探员 ${agents.length}、音乐盒 ${music.length}、胸章 ${pins.length}、挂件 ${keychains.length}、贴纸 ${stickers.length}`);

    // 下载队列
    syncState.stage = 'downloading_images';
    syncState.progress.total = downloadQueue.length;
    pushLog(`开始校验并增量下载本地图片（共 ${downloadQueue.length} 项，并发 ${concurrency}${allStickers ? '，含全量贴纸' : '，贴纸按需缓存'}）`);

    await runPool(downloadQueue, concurrency, async (job) => {
      const dest = path.join(MEDIA_DIR, job.type, job.filename);
      try {
        if (fs.existsSync(dest) && fs.statSync(dest).size > 0) {
          syncState.progress.skipped++;
        } else {
          await downloadFile(job.url, dest);
          syncState.progress.downloaded++;
        }
      } catch (err) {
        syncState.progress.failed++;
        if (syncState.progress.failed <= 15) {
          pushLog(`图片下载失败 ${job.type}/${job.filename}: ${err.message}`);
        }
      } finally {
        syncState.progress.done++;
        if (syncState.progress.done % 300 === 0 || syncState.progress.done === syncState.progress.total) {
          pushLog(`进度 ${syncState.progress.done}/${syncState.progress.total}（新增 ${syncState.progress.downloaded}，跳过 ${syncState.progress.skipped}，失败 ${syncState.progress.failed}）`);
        }
      }
    });

    syncState.stage = 'done';
    syncState.finishedAt = new Date().toISOString();
    pushLog(`同步完成！新增图片 ${syncState.progress.downloaded}，跳过已存在 ${syncState.progress.skipped}，失败 ${syncState.progress.failed}`);
    return getSyncState();
  } catch (err) {
    syncState.stage = 'error';
    syncState.lastError = err.message;
    syncState.finishedAt = new Date().toISOString();
    pushLog(`同步异常终止: ${err.message}`);
    throw err;
  } finally {
    syncState.running = false;
  }
}

/* ==================== 按需图片拉取与永久落盘（防并发重复下载） ==================== */

const inflightDownloads = new Map();

async function ensureLocalMedia(type, filename) {
  const allowed = ['skins', 'agents', 'music', 'pins', 'stickers', 'keychains'];
  if (!allowed.includes(type)) return null;
  if (!/^[a-zA-Z0-9._-]+$/.test(filename)) return null;

  const dest = path.join(MEDIA_DIR, type, filename);
  if (fs.existsSync(dest)) {
    try {
      if (fs.statSync(dest).size > 0) return dest;
    } catch (_) {}
  }

  const remoteUrl = getRemoteUrlForMedia(type, filename);
  if (!remoteUrl) return null;

  const key = `${type}/${filename}`;
  if (!inflightDownloads.has(key)) {
    const promise = downloadFile(remoteUrl, dest)
      .then(() => dest)
      .catch((err) => {
        console.warn(`[media] 按需拉取 ${key} 失败:`, err.message);
        return null;
      })
      .finally(() => {
        inflightDownloads.delete(key);
      });
    inflightDownloads.set(key, promise);
  }
  return inflightDownloads.get(key);
}

module.exports = {
  runSync,
  getSyncState,
  ensureLocalMedia,
};
