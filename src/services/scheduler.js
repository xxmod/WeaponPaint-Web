'use strict';

const cron = require('node-cron');
const { getSettings } = require('../config/settings');
const { runSync, getSyncState } = require('./sync');

let activeTask = null;
let activeCron = '';

function reloadScheduler() {
  if (activeTask) {
    activeTask.stop();
    activeTask = null;
    activeCron = '';
  }

  const { sync } = getSettings();
  if (!sync.enabled) {
    console.log('[scheduler] 定时同步已禁用');
    return { enabled: false, cron: sync.cron };
  }

  if (!cron.validate(sync.cron)) {
    console.warn(`[scheduler] 无效的 Cron 表达式: "${sync.cron}"，定时同步未启动`);
    return { enabled: false, cron: sync.cron, error: '无效的 Cron 表达式' };
  }

  activeCron = sync.cron;
  activeTask = cron.schedule(sync.cron, () => {
    if (getSyncState().running) {
      console.log('[scheduler] 上一次同步仍在进行，跳过本次定时触发');
      return;
    }
    console.log(`[scheduler] 定时触发 CS2 数据同步 (${sync.cron})`);
    runSync({ allStickers: sync.prefetchStickers }).catch((err) => {
      console.error('[scheduler] 定时同步失败:', err.message);
    });
  });

  console.log(`[scheduler] 定时同步已启动，Cron: ${sync.cron}`);
  return { enabled: true, cron: sync.cron };
}

function getSchedulerInfo() {
  const { sync } = getSettings();
  return {
    enabled: Boolean(activeTask),
    configuredEnabled: sync.enabled,
    cron: activeCron || sync.cron,
  };
}

module.exports = {
  reloadScheduler,
  getSchedulerInfo,
};
