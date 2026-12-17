(function (g) {
  'use strict';

  async function request(url, options) {
    const opts = Object.assign({ credentials: 'same-origin' }, options || {});
    if (opts.body && typeof opts.body === 'object' && !(opts.body instanceof FormData)) {
      opts.headers = Object.assign({ 'Content-Type': 'application/json' }, opts.headers || {});
      opts.body = JSON.stringify(opts.body);
    }
    const res = await fetch(url, opts);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || `请求失败 (${res.status})`);
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  }

  g.WPApi = {
    getPlayers: () => request('/api/players'),
    identify: (account) => request('/api/auth/identify', { method: 'POST', body: { account } }),
    playerLogin: (steamid, password) => request('/api/auth/player/login', { method: 'POST', body: { steamid, password } }),
    playerSession: () => request('/api/auth/player/session'),
    playerLogout: () => request('/api/auth/player/logout', { method: 'POST' }),
    playerUpdatePassword: (payload) => request('/api/auth/player/password', { method: 'PUT', body: payload }),
    adminLogin: (account, password) => request('/api/auth/admin/login', { method: 'POST', body: { account, password } }),
    adminLogout: () => request('/api/auth/admin/logout', { method: 'POST' }),
    adminSession: () => request('/api/auth/admin/session'),

    getCatalog: () => request('/api/catalog'),
    searchStickers: (q, limit = 80, offset = 0) =>
      request(`/api/catalog/stickers?q=${encodeURIComponent(q || '')}&limit=${limit}&offset=${offset}`),
    searchKeychains: (q, limit = 80, offset = 0) =>
      request(`/api/catalog/keychains?q=${encodeURIComponent(q || '')}&limit=${limit}&offset=${offset}`),

    getLoadout: (steamid) => request(`/api/players/${encodeURIComponent(steamid)}/loadout`),
    saveSkin: (steamid, side, cfg, applyBoth) =>
      request(`/api/players/${encodeURIComponent(steamid)}/skins`, { method: 'PUT', body: { side, cfg, applyBoth } }),
    deleteSkin: (steamid, side, weaponDefindex) =>
      request(`/api/players/${encodeURIComponent(steamid)}/skins/${weaponDefindex}?side=${encodeURIComponent(side)}`, { method: 'DELETE' }),
    saveAgent: (steamid, side, agentId) =>
      request(`/api/players/${encodeURIComponent(steamid)}/agent`, { method: 'PUT', body: { side, agentId } }),
    saveMusic: (steamid, side, musicId, applyBoth) =>
      request(`/api/players/${encodeURIComponent(steamid)}/music`, { method: 'PUT', body: { side, musicId, applyBoth } }),
    savePin: (steamid, side, pinId, applyBoth) =>
      request(`/api/players/${encodeURIComponent(steamid)}/pin`, { method: 'PUT', body: { side, pinId, applyBoth } }),
    syncSide: (steamid, fromSide) =>
      request(`/api/players/${encodeURIComponent(steamid)}/sync-side`, { method: 'POST', body: { fromSide } }),
    batchDelete: (steamid, side, items) =>
      request(`/api/players/${encodeURIComponent(steamid)}/batch-delete`, { method: 'POST', body: { side, items } }),
    batchCopy: (steamid, fromSide, items) =>
      request(`/api/players/${encodeURIComponent(steamid)}/batch-copy`, { method: 'POST', body: { fromSide, items } }),

    adminStatus: () => request('/api/admin/status'),
    adminSaveSettings: (patch) => request('/api/admin/settings', { method: 'PUT', body: patch }),
    adminTestDb: (db) => request('/api/admin/db/test', { method: 'POST', body: db }),
    adminStartSync: (allStickers) => request('/api/admin/sync/start', { method: 'POST', body: { allStickers } }),
    adminSyncStatus: () => request('/api/admin/sync/status'),
    adminClearSteamCache: () => request('/api/admin/cache/clear-steam', { method: 'POST' }),
  };
})(window);
