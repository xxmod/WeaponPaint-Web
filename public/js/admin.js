(function (g) {
  'use strict';

  const { esc, toast } = g.WPCore;
  let pollTimer = null;
  let lastStatus = null;

  function formatBytes(bytes) {
    const b = Number(bytes) || 0;
    if (b < 1024) return `${b} B`;
    if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
    if (b < 1024 * 1024 * 1024) return `${(b / 1024 / 1024).toFixed(1)} MB`;
    return `${(b / 1024 / 1024 / 1024).toFixed(2)} GB`;
  }

  function stopPolling() {
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
  }

  function startPolling() {
    stopPolling();
    pollTimer = setInterval(async () => {
      try {
        const res = await g.WPApi.adminSyncStatus();
        if (lastStatus) {
          lastStatus.sync = res.sync;
          lastStatus.media = res.media;
          updateSyncPanel(res.sync, res.media);
        }
        if (!res.sync.running) {
          stopPolling();
          toast(res.sync.stage === 'done' ? '数据同步已完成' : '同步已结束', false);
        }
      } catch (_) {}
    }, 1500);
  }

  function updateSyncPanel(sync, media) {
    const progBar = document.getElementById('admSyncBar');
    const progText = document.getElementById('admSyncText');
    const logEl = document.getElementById('admSyncLog');
    const btnInc = document.getElementById('admSyncInc');
    const btnAll = document.getElementById('admSyncAll');
    const mediaStat = document.getElementById('admMediaStat');
    const mediaSub = document.getElementById('admMediaSub');

    const pct = sync.progress && sync.progress.total > 0
      ? Math.min(100, Math.round((sync.progress.done / sync.progress.total) * 100))
      : (sync.stage === 'done' ? 100 : 0);

    if (progBar) progBar.style.width = `${pct}%`;
    if (progText) {
      const stageMap = {
        idle: '空闲',
        fetching_metadata: '正在拉取 CS2 双语元数据…',
        transforming: '正在解析并规范化物品目录…',
        downloading_images: `正在下载本地图片 ${sync.progress.done}/${sync.progress.total}（新增 ${sync.progress.downloaded} / 跳过 ${sync.progress.skipped} / 失败 ${sync.progress.failed}）`,
        done: `已完成（新增 ${sync.progress.downloaded} / 跳过 ${sync.progress.skipped} / 失败 ${sync.progress.failed}）`,
        error: `同步出错：${sync.lastError || '未知错误'}`,
      };
      progText.textContent = stageMap[sync.stage] || sync.stage;
    }
    if (logEl) {
      logEl.textContent = (sync.logs && sync.logs.length) ? sync.logs.join('\n') : '暂无同步日志，点击上方按钮开始同步。';
      logEl.scrollTop = logEl.scrollHeight;
    }
    if (btnInc) btnInc.disabled = Boolean(sync.running);
    if (btnAll) btnAll.disabled = Boolean(sync.running);
    if (media && mediaStat && mediaSub) {
      mediaStat.textContent = `${media.totalFiles} 张`;
      mediaSub.textContent = `磁盘占用 ${formatBytes(media.totalBytes)} · 贴纸缓存 ${media.counts.stickers || 0} 张`;
    }
  }

  function render(data) {
    lastStatus = data;
    const { settings, dbStatus, media, sync, scheduler, steamCacheCount } = data;
    const root = document.getElementById('adminView');
    const accLabel = document.getElementById('adminAccountLabel');
    if (accLabel) accLabel.textContent = data.account || 'admin';

    const catTotal = (media.catalogCounts.skins || 0) + (media.catalogCounts.agents || 0) +
      (media.catalogCounts.music || 0) + (media.catalogCounts.pins || 0);

    root.innerHTML = `
      <div class="gal-hero" style="margin-bottom:0">
        <div>
          <h1><span>系统</span> 设置与同步控制台</h1>
          <p>管理 MySQL 连接、CS2 全量枪皮列表与本地图片缓存、代理及定时同步任务</p>
        </div>
        <div class="gal-hero-acts">
          <button type="button" class="gbtn" id="admRefresh">刷新状态</button>
        </div>
      </div>

      <div class="admin-stats">
        <div class="admin-stat">
          <span class="admin-stat-k">MYSQL 数据库</span>
          <span class="admin-stat-v ${dbStatus.ok ? 'ok' : 'err'}">${dbStatus.ok ? '已连接' : '连接失败'}</span>
          <span class="admin-stat-sub">${dbStatus.ok ? `MySQL ${esc(dbStatus.version)} · ${(dbStatus.tables || []).length} 张 wp 表` : esc(dbStatus.error || '请检查下方配置')}</span>
        </div>
        <div class="admin-stat">
          <span class="admin-stat-k">CS2 物品目录</span>
          <span class="admin-stat-v">${catTotal} 件</span>
          <span class="admin-stat-sub">皮肤 ${media.catalogCounts.skins} · 贴纸 ${media.catalogCounts.stickers} · 挂件 ${media.catalogCounts.keychains}</span>
        </div>
        <div class="admin-stat">
          <span class="admin-stat-k">本地图片缓存</span>
          <span class="admin-stat-v" id="admMediaStat">${media.totalFiles} 张</span>
          <span class="admin-stat-sub" id="admMediaSub">磁盘占用 ${formatBytes(media.totalBytes)} · 贴纸缓存 ${media.counts.stickers || 0} 张</span>
        </div>
        <div class="admin-stat">
          <span class="admin-stat-k">定时更新 · STEAM 缓存</span>
          <span class="admin-stat-v">${scheduler.enabled ? '运行中' : '已暂停'}</span>
          <span class="admin-stat-sub mono">Cron: ${esc(scheduler.cron)} · 缓存 ${steamCacheCount} 人</span>
        </div>
      </div>

      <section class="admin-card">
        <div class="admin-card-head">
          <h2>CS2 枪皮与图片同步</h2>
          <div class="admin-acts" style="padding:0">
            <button type="button" class="gbtn gbtn-brand" id="admSyncInc" ${sync.running ? 'disabled' : ''}>立即增量同步（核心图片）</button>
            <button type="button" class="gbtn" id="admSyncAll" ${sync.running ? 'disabled' : ''}>全量同步（含 7000+ 贴纸）</button>
            <button type="button" class="gbtn" id="admClearSteam">清理 Steam 昵称缓存</button>
          </div>
        </div>
        <div class="ed-hint" id="admSyncText"></div>
        <div class="admin-prog"><i id="admSyncBar" style="width:0%"></i></div>
        <pre class="admin-log" id="admSyncLog"></pre>
      </section>

      <div class="admin-grid">
        <section class="admin-card">
          <div class="admin-card-head"><h2>MySQL 数据库配置</h2></div>
          <form class="admin-form" id="admDbForm">
            <div class="admin-row2">
              <div class="ed-field">
                <span class="ed-label">服务器地址 Host / IP</span>
                <input class="ed-input mono" name="host" value="${esc(settings.db.host)}" required />
              </div>
              <div class="ed-field">
                <span class="ed-label">端口 Port</span>
                <input class="ed-input mono" name="port" type="number" value="${esc(settings.db.port)}" required />
              </div>
            </div>
            <div class="admin-row2">
              <div class="ed-field">
                <span class="ed-label">账号 User</span>
                <input class="ed-input mono" name="user" value="${esc(settings.db.user)}" required />
              </div>
              <div class="ed-field">
                <span class="ed-label">数据库名 Database</span>
                <input class="ed-input mono" name="database" value="${esc(settings.db.database)}" required />
              </div>
            </div>
            <div class="ed-field">
              <span class="ed-label">密码 Password（${settings.db.hasPassword ? '已配置，留空保持不变' : '当前为空'}）</span>
              <input class="ed-input" name="password" type="password" placeholder="输入新密码以修改，留空则不更改" autocomplete="new-password" />
            </div>
            <div class="admin-acts">
              <button type="button" class="gbtn" id="admTestDb">测试连接</button>
              <button type="submit" class="gbtn gbtn-brand">保存数据库配置</button>
            </div>
          </form>
        </section>

        <section class="admin-card">
          <div class="admin-card-head"><h2>同步、代理与 Steam 配置</h2></div>
          <form class="admin-form" id="admSyncForm">
            <label class="admin-check">
              <input type="checkbox" name="enabled" ${settings.sync.enabled ? 'checked' : ''} />
              启用内置定时自动同步
            </label>
            <div class="admin-row2">
              <div class="ed-field">
                <span class="ed-label">定时 Cron 表达式（如 0 4 * * 1）</span>
                <input class="ed-input mono" name="cron" value="${esc(settings.sync.cron)}" required />
              </div>
              <div class="ed-field">
                <span class="ed-label">图片并发下载数（1–32）</span>
                <input class="ed-input mono" name="concurrency" type="number" min="1" max="32" value="${esc(settings.sync.concurrency)}" />
              </div>
            </div>
            <div class="ed-field">
              <span class="ed-label">HTTP/HTTPS 代理地址（可选，如 http://localhost:42251，留空直连）</span>
              <input class="ed-input mono" name="proxyUrl" value="${esc(settings.sync.proxyUrl)}" placeholder="留空则直连" />
            </div>
            <div class="ed-field">
              <span class="ed-label">CS2 数据源 API Base</span>
              <input class="ed-input mono" name="apiBase" value="${esc(settings.sync.apiBase)}" />
            </div>
            <div class="ed-field">
              <span class="ed-label">Steam Web API Key（${settings.steam.hasApiKey ? '已配置，留空保持不变' : '未配置，将自动降级显示 SteamID64'}）</span>
              <input class="ed-input mono" name="steamApiKey" type="password" placeholder="输入新 Key 以修改，留空则不更改" autocomplete="off" />
            </div>
            <label class="admin-check">
              <input type="checkbox" name="prefetchStickers" ${settings.sync.prefetchStickers ? 'checked' : ''} />
              定时同步时同时全量预下载所有贴纸（默认按需拉取落盘）
            </label>
            <div class="admin-acts">
              <button type="submit" class="gbtn gbtn-brand">保存同步与代理配置</button>
            </div>
          </form>
        </section>
      </div>`;

    updateSyncPanel(sync, media);
    if (sync.running) startPolling();

    document.getElementById('admRefresh').addEventListener('click', () => openAdminPanel());

    document.getElementById('admSyncInc').addEventListener('click', async () => {
      try {
        const res = await g.WPApi.adminStartSync(false);
        updateSyncPanel(res.sync, media);
        startPolling();
        toast('已开始增量同步', false);
      } catch (err) {
        toast(err.message, false);
      }
    });

    document.getElementById('admSyncAll').addEventListener('click', async () => {
      try {
        const res = await g.WPApi.adminStartSync(true);
        updateSyncPanel(res.sync, media);
        startPolling();
        toast('已开始全量同步（含贴纸）', false);
      } catch (err) {
        toast(err.message, false);
      }
    });

    document.getElementById('admClearSteam').addEventListener('click', async () => {
      try {
        await g.WPApi.adminClearSteamCache();
        toast('Steam 玩家昵称缓存已清空', false);
        openAdminPanel();
      } catch (err) {
        toast(err.message, false);
      }
    });

    const dbForm = document.getElementById('admDbForm');
    document.getElementById('admTestDb').addEventListener('click', async () => {
      const fd = new FormData(dbForm);
      try {
        const res = await g.WPApi.adminTestDb({
          host: fd.get('host'),
          port: Number(fd.get('port')),
          user: fd.get('user'),
          database: fd.get('database'),
          password: fd.get('password'),
        });
        toast(`连接成功！MySQL ${res.version}，检测到 ${(res.tables || []).length} 张 wp_player 表`, false);
      } catch (err) {
        toast(`连接失败：${err.message}`, false);
      }
    });

    dbForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(dbForm);
      try {
        await g.WPApi.adminSaveSettings({
          db: {
            host: fd.get('host'),
            port: Number(fd.get('port')),
            user: fd.get('user'),
            database: fd.get('database'),
            password: fd.get('password'),
          },
        });
        toast('数据库配置已保存并生效', false);
        openAdminPanel();
      } catch (err) {
        toast(err.message, false);
      }
    });

    const syncForm = document.getElementById('admSyncForm');
    syncForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(syncForm);
      try {
        await g.WPApi.adminSaveSettings({
          sync: {
            enabled: fd.get('enabled') === 'on',
            cron: fd.get('cron'),
            concurrency: Number(fd.get('concurrency')) || 12,
            proxyUrl: fd.get('proxyUrl'),
            apiBase: fd.get('apiBase'),
            prefetchStickers: fd.get('prefetchStickers') === 'on',
          },
          steam: {
            apiKey: fd.get('steamApiKey'),
          },
        });
        toast('同步与代理配置已保存并重载定时器', false);
        openAdminPanel();
      } catch (err) {
        toast(err.message, false);
      }
    });
  }

  async function openAdminPanel() {
    try {
      const data = await g.WPApi.adminStatus();
      document.getElementById('login').hidden = true;
      document.getElementById('app').hidden = true;
      document.getElementById('adminApp').hidden = false;
      render(data);
    } catch (err) {
      toast(err.message, false);
    }
  }

  g.WPAdmin = {
    open: openAdminPanel,
    stopPolling,
  };
})(window);
