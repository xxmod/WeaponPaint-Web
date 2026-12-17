'use strict';

require('dotenv').config();

const path = require('path');
const express = require('express');
const cookieParser = require('cookie-parser');
const { getSettings, ensureDir, CATALOG_DIR, MEDIA_DIR } = require('./config/settings');
const { reloadScheduler } = require('./services/scheduler');

const authRoutes = require('./routes/auth');
const catalogRoutes = require('./routes/catalog');
const loadoutRoutes = require('./routes/loadout');
const adminRoutes = require('./routes/admin');

ensureDir(CATALOG_DIR);
ensureDir(MEDIA_DIR);

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '2mb' }));
app.use(cookieParser());

// 路由
app.use('/api', authRoutes);
app.use('/api', loadoutRoutes);
app.use('/api/admin', adminRoutes);
app.use('/', catalogRoutes);

// 静态前端（使用协商缓存，更新后刷新即生效）
const PUBLIC_DIR = path.join(__dirname, '..', 'public');
app.use(express.static(PUBLIC_DIR, {
  etag: true,
  setHeaders: (res) => {
    res.setHeader('Cache-Control', 'no-cache');
  },
}));

app.get('/api/health', (req, res) => {
  res.json({ ok: true, uptime: process.uptime() });
});

// SPA 回退
app.get('*', (req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, 'index.html'));
});

// 全局错误处理
app.use((err, req, res, _next) => {
  console.error('[server] 未捕获错误:', err);
  res.status(500).json({ error: '服务器内部错误' });
});

const { server } = getSettings();
const srv = app.listen(server.port, server.host, () => {
  console.log(`[server] CS2 WeaponPaints Web 已启动: http://${server.host === '0.0.0.0' ? 'localhost' : server.host}:${server.port}`);
  reloadScheduler();
});

process.on('SIGINT', () => {
  srv.close(() => process.exit(0));
});
process.on('SIGTERM', () => {
  srv.close(() => process.exit(0));
});
