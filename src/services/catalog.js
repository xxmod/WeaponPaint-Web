'use strict';

const fs = require('fs');
const path = require('path');
const { CATALOG_DIR, MEDIA_DIR } = require('../config/settings');
const { CATEGORIES, SUBCATEGORIES, RARITIES, WEAR_TIERS, WEAPONS } = require('../config/constants');

const CATALOG_FILE = path.join(CATALOG_DIR, 'catalog.json');
const STICKERS_FILE = path.join(CATALOG_DIR, 'stickers.json');
const KEYCHAINS_FILE = path.join(CATALOG_DIR, 'keychains.json');
const META_FILE = path.join(CATALOG_DIR, 'meta.json');
const MEDIA_INDEX_FILE = path.join(CATALOG_DIR, 'media-index.json');

let store = {
  synced: false,
  meta: null,
  skins: [],
  agents: [],
  music: [],
  pins: [],
  stickers: [],
  keychains: [],
  mediaIndex: {}, // key: `${type}/${filename}` -> remoteUrl
  maps: {
    skins: new Map(),
    agents: new Map(),
    music: new Map(),
    pins: new Map(),
    stickers: new Map(),
    keychains: new Map(),
  },
};

function readJsonSafe(filePath, fallback) {
  try {
    if (fs.existsSync(filePath)) {
      return JSON.parse(fs.readFileSync(filePath, 'utf8'));
    }
  } catch (err) {
    console.warn(`[catalog] 读取 ${path.basename(filePath)} 失败:`, err.message);
  }
  return fallback;
}

function reloadCatalog() {
  const cat = readJsonSafe(CATALOG_FILE, null);
  const stickers = readJsonSafe(STICKERS_FILE, []);
  const keychains = readJsonSafe(KEYCHAINS_FILE, []);
  const meta = readJsonSafe(META_FILE, null);
  const mediaIndex = readJsonSafe(MEDIA_INDEX_FILE, {});

  const skins = (cat && Array.isArray(cat.skins)) ? cat.skins : [];
  const agents = (cat && Array.isArray(cat.agents)) ? cat.agents : [];
  const music = (cat && Array.isArray(cat.music)) ? cat.music : [];
  const pins = (cat && Array.isArray(cat.pins)) ? cat.pins : [];

  store = {
    synced: Boolean(cat && skins.length > 0),
    meta,
    skins,
    agents,
    music,
    pins,
    stickers: Array.isArray(stickers) ? stickers : [],
    keychains: Array.isArray(keychains) ? keychains : [],
    mediaIndex: mediaIndex && typeof mediaIndex === 'object' ? mediaIndex : {},
    maps: {
      skins: new Map(skins.map((s) => [`${s.weaponDefindex}:${s.paintId}`, s])),
      agents: new Map(agents.map((a) => [a.id, a])),
      music: new Map(music.map((m) => [Number(m.id), m])),
      pins: new Map(pins.map((p) => [Number(p.id), p])),
      stickers: new Map((Array.isArray(stickers) ? stickers : []).map((s) => [Number(s.id), s])),
      keychains: new Map((Array.isArray(keychains) ? keychains : []).map((k) => [Number(k.id), k])),
    },
  };
  return store;
}

function getCatalogPayload() {
  return {
    synced: store.synced,
    meta: store.meta,
    categories: CATEGORIES,
    subcategories: SUBCATEGORIES,
    rarities: RARITIES,
    wearTiers: WEAR_TIERS,
    weapons: WEAPONS,
    skins: store.skins,
    agents: store.agents,
    music: store.music,
    pins: store.pins,
    stickerCount: store.stickers.length,
    keychainCount: store.keychains.length,
  };
}

function getStickers() {
  return store.stickers;
}

function getKeychains() {
  return store.keychains;
}

function searchStickers(q, limit = 80, offset = 0) {
  const kw = String(q || '').trim().toLowerCase();
  const list = kw
    ? store.stickers.filter((s) =>
        (s.nameZh && s.nameZh.toLowerCase().includes(kw)) ||
        (s.nameEn && s.nameEn.toLowerCase().includes(kw)) ||
        String(s.id) === kw
      )
    : store.stickers;
  return {
    total: list.length,
    items: list.slice(offset, offset + limit),
  };
}

function searchKeychains(q, limit = 80, offset = 0) {
  const kw = String(q || '').trim().toLowerCase();
  const list = kw
    ? store.keychains.filter((k) =>
        (k.nameZh && k.nameZh.toLowerCase().includes(kw)) ||
        (k.nameEn && k.nameEn.toLowerCase().includes(kw)) ||
        String(k.id) === kw
      )
    : store.keychains;
  return {
    total: list.length,
    items: list.slice(offset, offset + limit),
  };
}

function getStickersByIds(ids) {
  const out = {};
  for (const rawId of ids) {
    const id = Number(rawId);
    const item = store.maps.stickers.get(id);
    if (item) out[id] = item;
  }
  return out;
}

function getKeychainsByIds(ids) {
  const out = {};
  for (const rawId of ids) {
    const id = Number(rawId);
    const item = store.maps.keychains.get(id);
    if (item) out[id] = item;
  }
  return out;
}

function getRemoteUrlForMedia(type, filename) {
  return store.mediaIndex[`${type}/${filename}`] || null;
}

function getMediaStats() {
  const types = ['skins', 'agents', 'music', 'pins', 'stickers', 'keychains'];
  const counts = {};
  let totalFiles = 0;
  let totalBytes = 0;

  for (const t of types) {
    const dir = path.join(MEDIA_DIR, t);
    let c = 0;
    if (fs.existsSync(dir)) {
      const files = fs.readdirSync(dir);
      for (const f of files) {
        if (f.endsWith('.tmp')) continue;
        try {
          const st = fs.statSync(path.join(dir, f));
          if (st.isFile() && st.size > 0) {
            c++;
            totalFiles++;
            totalBytes += st.size;
          }
        } catch (_) {}
      }
    }
    counts[t] = c;
  }

  return {
    counts,
    totalFiles,
    totalBytes,
    catalogCounts: {
      skins: store.skins.length,
      agents: store.agents.length,
      music: store.music.length,
      pins: store.pins.length,
      stickers: store.stickers.length,
      keychains: store.keychains.length,
    },
    synced: store.synced,
    meta: store.meta,
  };
}

reloadCatalog();

module.exports = {
  CATALOG_FILE,
  STICKERS_FILE,
  KEYCHAINS_FILE,
  META_FILE,
  MEDIA_INDEX_FILE,
  reloadCatalog,
  getCatalogPayload,
  getStickers,
  getKeychains,
  searchStickers,
  searchKeychains,
  getStickersByIds,
  getKeychainsByIds,
  getRemoteUrlForMedia,
  getMediaStats,
};
