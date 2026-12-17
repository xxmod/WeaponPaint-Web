'use strict';

const fs = require('fs');
const path = require('path');
const { fetch, ProxyAgent } = require('undici');
const { getSettings, ensureDir } = require('../config/settings');

let cachedProxyUrl = '';
let cachedAgent = null;

function getDispatcher(overrideProxyUrl) {
  const proxyUrl = typeof overrideProxyUrl === 'string'
    ? overrideProxyUrl.trim()
    : getSettings().sync.proxyUrl;
  if (!proxyUrl) return undefined;
  if (cachedAgent && cachedProxyUrl === proxyUrl) {
    return cachedAgent;
  }
  cachedProxyUrl = proxyUrl;
  cachedAgent = new ProxyAgent(proxyUrl);
  return cachedAgent;
}

async function fetchWithTimeout(url, options = {}) {
  const timeoutMs = options.timeoutMs || 30000;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const dispatcher = getDispatcher(options.proxyUrl);
    const res = await fetch(url, {
      method: options.method || 'GET',
      headers: Object.assign({ 'User-Agent': 'CS2-WeaponPaints-Web/1.0' }, options.headers || {}),
      signal: controller.signal,
      dispatcher,
      redirect: 'follow',
    });
    return res;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchJson(url, options = {}) {
  const res = await fetchWithTimeout(url, options);
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} fetching ${url}`);
  }
  return res.json();
}

async function downloadFile(url, destPath, options = {}) {
  const res = await fetchWithTimeout(url, Object.assign({ timeoutMs: 25000 }, options));
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} downloading ${url}`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  if (!buf.length) {
    throw new Error(`Empty response body for ${url}`);
  }
  ensureDir(path.dirname(destPath));
  const tmpPath = `${destPath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, buf);
  fs.renameSync(tmpPath, destPath);
  return buf.length;
}

module.exports = {
  fetchWithTimeout,
  fetchJson,
  downloadFile,
};
