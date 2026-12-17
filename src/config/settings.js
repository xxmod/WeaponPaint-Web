'use strict';

const fs = require('fs');
const path = require('path');

const ROOT_DIR = path.resolve(__dirname, '../..');
const DATA_DIR = path.join(ROOT_DIR, 'data');
const CATALOG_DIR = path.join(DATA_DIR, 'catalog');
const MEDIA_DIR = path.join(DATA_DIR, 'media');
const RUNTIME_CONFIG_PATH = path.join(DATA_DIR, 'runtime-config.json');
const STEAM_CACHE_PATH = path.join(DATA_DIR, 'steam-profiles.json');

function ensureDir(dir) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function parseBool(v, fallback = false) {
  if (typeof v === 'boolean') return v;
  if (v == null || v === '') return fallback;
  const s = String(v).trim().toLowerCase();
  if (['1', 'true', 'yes', 'on'].includes(s)) return true;
  if (['0', 'false', 'no', 'off'].includes(s)) return false;
  return fallback;
}

function parseIntSafe(v, fallback) {
  const n = Number.parseInt(v, 10);
  return Number.isFinite(n) ? n : fallback;
}

function envDefaults() {
  return {
    server: {
      port: parseIntSafe(process.env.PORT, 3000),
      host: process.env.HOST || '0.0.0.0',
    },
    admin: {
      account: (process.env.ADMIN_ACCOUNT || 'admin').trim(),
      password: process.env.ADMIN_PASSWORD || '',
    },
    db: {
      host: (process.env.DB_HOST || '127.0.0.1').trim(),
      port: parseIntSafe(process.env.DB_PORT, 3306),
      user: (process.env.DB_USER || 'root').trim(),
      password: process.env.DB_PASSWORD || '',
      database: (process.env.DB_NAME || 'weaponpaints').trim(),
    },
    steam: {
      apiKey: (process.env.STEAM_API_KEY || '').trim(),
    },
    sync: {
      enabled: parseBool(process.env.SYNC_ENABLED, true),
      cron: (process.env.SYNC_CRON || '0 4 * * 1').trim(),
      proxyUrl: (process.env.SYNC_PROXY_URL || '').trim(),
      prefetchStickers: parseBool(process.env.SYNC_PREFETCH_STICKERS, false),
      concurrency: Math.max(1, Math.min(32, parseIntSafe(process.env.SYNC_CONCURRENCY, 12))),
      apiBase: (process.env.CSGO_API_BASE || 'https://raw.githubusercontent.com/ByMykel/CSGO-API/main/public/api').trim().replace(/\/+$/, ''),
    },
  };
}

let cachedOverride = null;

function loadRuntimeOverride() {
  if (cachedOverride !== null) return cachedOverride;
  try {
    if (fs.existsSync(RUNTIME_CONFIG_PATH)) {
      const raw = fs.readFileSync(RUNTIME_CONFIG_PATH, 'utf8');
      cachedOverride = JSON.parse(raw) || {};
      return cachedOverride;
    }
  } catch (err) {
    console.warn('[settings] 读取 runtime-config.json 失败，使用默认配置:', err.message);
  }
  cachedOverride = {};
  return cachedOverride;
}

function getSettings() {
  const base = envDefaults();
  const ov = loadRuntimeOverride();
  return {
    server: base.server,
    admin: base.admin,
    db: {
      host: ov.db && typeof ov.db.host === 'string' ? ov.db.host.trim() : base.db.host,
      port: ov.db && ov.db.port != null ? parseIntSafe(ov.db.port, base.db.port) : base.db.port,
      user: ov.db && typeof ov.db.user === 'string' ? ov.db.user.trim() : base.db.user,
      password: ov.db && typeof ov.db.password === 'string' ? ov.db.password : base.db.password,
      database: ov.db && typeof ov.db.database === 'string' ? ov.db.database.trim() : base.db.database,
    },
    steam: {
      apiKey: ov.steam && typeof ov.steam.apiKey === 'string' ? ov.steam.apiKey.trim() : base.steam.apiKey,
    },
    sync: {
      enabled: ov.sync && typeof ov.sync.enabled === 'boolean' ? ov.sync.enabled : base.sync.enabled,
      cron: ov.sync && typeof ov.sync.cron === 'string' ? ov.sync.cron.trim() : base.sync.cron,
      proxyUrl: ov.sync && typeof ov.sync.proxyUrl === 'string' ? ov.sync.proxyUrl.trim() : base.sync.proxyUrl,
      prefetchStickers: ov.sync && typeof ov.sync.prefetchStickers === 'boolean' ? ov.sync.prefetchStickers : base.sync.prefetchStickers,
      concurrency: ov.sync && ov.sync.concurrency != null
        ? Math.max(1, Math.min(32, parseIntSafe(ov.sync.concurrency, base.sync.concurrency)))
        : base.sync.concurrency,
      apiBase: ov.sync && typeof ov.sync.apiBase === 'string' && ov.sync.apiBase.trim()
        ? ov.sync.apiBase.trim().replace(/\/+$/, '')
        : base.sync.apiBase,
    },
  };
}

/**
 * 返回脱敏后的设置（绝不回传数据库密码或 Steam API Key 明文）
 */
function getPublicSettings() {
  const s = getSettings();
  return {
    db: {
      host: s.db.host,
      port: s.db.port,
      user: s.db.user,
      database: s.db.database,
      hasPassword: Boolean(s.db.password),
    },
    steam: {
      hasApiKey: Boolean(s.steam.apiKey),
    },
    sync: {
      enabled: s.sync.enabled,
      cron: s.sync.cron,
      proxyUrl: s.sync.proxyUrl,
      prefetchStickers: s.sync.prefetchStickers,
      concurrency: s.sync.concurrency,
      apiBase: s.sync.apiBase,
    },
  };
}

/**
 * 保存管理员在线修改的配置到 data/runtime-config.json
 */
function saveRuntimeSettings(patch) {
  ensureDir(DATA_DIR);
  const current = getSettings();
  const ov = Object.assign({}, loadRuntimeOverride());

  if (patch.db && typeof patch.db === 'object') {
    const nextDb = Object.assign({}, current.db);
    if (typeof patch.db.host === 'string') nextDb.host = patch.db.host.trim();
    if (patch.db.port != null) nextDb.port = parseIntSafe(patch.db.port, nextDb.port);
    if (typeof patch.db.user === 'string') nextDb.user = patch.db.user.trim();
    if (typeof patch.db.database === 'string') nextDb.database = patch.db.database.trim();
    // 密码只有在显式传入非空字符串或 clearPassword=true 时才更新
    if (patch.db.clearPassword === true) {
      nextDb.password = '';
    } else if (typeof patch.db.password === 'string' && patch.db.password !== '') {
      nextDb.password = patch.db.password;
    }
    ov.db = nextDb;
  }

  if (patch.steam && typeof patch.steam === 'object') {
    const nextSteam = Object.assign({}, current.steam);
    if (patch.steam.clearApiKey === true) {
      nextSteam.apiKey = '';
    } else if (typeof patch.steam.apiKey === 'string' && patch.steam.apiKey !== '') {
      nextSteam.apiKey = patch.steam.apiKey.trim();
    }
    ov.steam = nextSteam;
  }

  if (patch.sync && typeof patch.sync === 'object') {
    const nextSync = Object.assign({}, current.sync);
    if (typeof patch.sync.enabled === 'boolean') nextSync.enabled = patch.sync.enabled;
    if (typeof patch.sync.cron === 'string' && patch.sync.cron.trim()) nextSync.cron = patch.sync.cron.trim();
    if (typeof patch.sync.proxyUrl === 'string') nextSync.proxyUrl = patch.sync.proxyUrl.trim();
    if (typeof patch.sync.prefetchStickers === 'boolean') nextSync.prefetchStickers = patch.sync.prefetchStickers;
    if (patch.sync.concurrency != null) {
      nextSync.concurrency = Math.max(1, Math.min(32, parseIntSafe(patch.sync.concurrency, nextSync.concurrency)));
    }
    if (typeof patch.sync.apiBase === 'string' && patch.sync.apiBase.trim()) {
      nextSync.apiBase = patch.sync.apiBase.trim().replace(/\/+$/, '');
    }
    ov.sync = nextSync;
  }

  fs.writeFileSync(RUNTIME_CONFIG_PATH, JSON.stringify(ov, null, 2), { encoding: 'utf8', mode: 0o600 });
  cachedOverride = ov;
  return getSettings();
}

module.exports = {
  ROOT_DIR,
  DATA_DIR,
  CATALOG_DIR,
  MEDIA_DIR,
  RUNTIME_CONFIG_PATH,
  STEAM_CACHE_PATH,
  ensureDir,
  getSettings,
  getPublicSettings,
  saveRuntimeSettings,
};
