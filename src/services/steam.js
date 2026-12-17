'use strict';

const fs = require('fs');
const path = require('path');
const { getSettings, ensureDir, DATA_DIR, MEDIA_DIR, STEAM_CACHE_PATH } = require('../config/settings');
const { colorForSteamId } = require('../config/constants');
const { fetchJson, downloadFile } = require('./http');

const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 小时
const AVATAR_DIR = path.join(MEDIA_DIR, 'avatars');

let cache = null;

function loadCache() {
  if (cache !== null) return cache;
  try {
    if (fs.existsSync(STEAM_CACHE_PATH)) {
      cache = JSON.parse(fs.readFileSync(STEAM_CACHE_PATH, 'utf8')) || {};
      return cache;
    }
  } catch (_) {}
  cache = {};
  return cache;
}

function saveCache() {
  try {
    ensureDir(DATA_DIR);
    fs.writeFileSync(STEAM_CACHE_PATH, JSON.stringify(cache || {}, null, 2), 'utf8');
  } catch (err) {
    console.warn('[steam] 保存缓存失败:', err.message);
  }
}

function clearSteamCache() {
  cache = {};
  try {
    if (fs.existsSync(STEAM_CACHE_PATH)) fs.unlinkSync(STEAM_CACHE_PATH);
  } catch (_) {}
}

function fallbackProfile(steamid) {
  const sid = String(steamid);
  return {
    steamid: sid,
    name: sid,
    avatar: '',
    avatarColor: colorForSteamId(sid),
    cached: false,
  };
}

async function cacheAvatarLocally(steamid, avatarUrl) {
  if (!avatarUrl) return '';
  const filename = `${steamid}.jpg`;
  const dest = path.join(AVATAR_DIR, filename);
  try {
    await downloadFile(avatarUrl, dest, { timeoutMs: 10000 });
    return `/media/avatars/${filename}`;
  } catch (_) {
    return '';
  }
}

async function fetchProfilesBatch(steamids) {
  const { steam } = getSettings();
  const apiKey = steam.apiKey;
  if (!apiKey || !steamids.length) return {};

  const result = {};
  const chunks = [];
  for (let i = 0; i < steamids.length; i += 100) {
    chunks.push(steamids.slice(i, i + 100));
  }

  for (const chunk of chunks) {
    try {
      const url = `https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v0002/?key=${encodeURIComponent(apiKey)}&steamids=${chunk.join(',')}`;
      const data = await fetchJson(url, { timeoutMs: 10000 });
      const players = (data && data.response && data.response.players) || [];
      for (const p of players) {
        const sid = String(p.steamid);
        const localAvatar = await cacheAvatarLocally(sid, p.avatarmedium || p.avatar);
        result[sid] = {
          steamid: sid,
          name: p.personaname || sid,
          avatar: localAvatar,
          avatarColor: colorForSteamId(sid),
          updatedAt: Date.now(),
        };
      }
    } catch (err) {
      console.warn('[steam] 拉取 Steam 玩家信息失败（已自动降级）:', err.message);
    }
  }
  return result;
}

async function resolveProfiles(steamids) {
  const store = loadCache();
  const now = Date.now();
  const uniqueIds = [...new Set(steamids.map((s) => String(s).trim()).filter(Boolean))];
  const toFetch = [];

  for (const sid of uniqueIds) {
    const entry = store[sid];
    if (!entry || !entry.updatedAt || now - entry.updatedAt > CACHE_TTL_MS) {
      toFetch.push(sid);
    }
  }

  if (toFetch.length && getSettings().steam.apiKey) {
    const fetched = await fetchProfilesBatch(toFetch);
    let dirty = false;
    for (const sid of toFetch) {
      if (fetched[sid]) {
        store[sid] = fetched[sid];
        dirty = true;
      } else if (!store[sid]) {
        // 避免短时间内重复请求失败的 ID，记录 10 分钟短期缓存
        store[sid] = Object.assign(fallbackProfile(sid), { updatedAt: now - CACHE_TTL_MS + 10 * 60 * 1000 });
        dirty = true;
      }
    }
    if (dirty) saveCache();
  }

  const out = {};
  for (const sid of uniqueIds) {
    const entry = store[sid];
    if (entry) {
      out[sid] = {
        steamid: sid,
        name: entry.name || sid,
        avatar: entry.avatar || '',
        avatarColor: entry.avatarColor || colorForSteamId(sid),
      };
    } else {
      out[sid] = fallbackProfile(sid);
    }
  }
  return out;
}

function getSteamCacheCount() {
  return Object.keys(loadCache()).length;
}

module.exports = {
  resolveProfiles,
  clearSteamCache,
  getSteamCacheCount,
};
