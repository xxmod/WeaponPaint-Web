'use strict';

require('dotenv').config();
const { runSync } = require('../services/sync');

const allStickers = process.argv.includes('--all-stickers');

runSync({ allStickers })
  .then(() => {
    process.exit(0);
  })
  .catch((err) => {
    console.error('[sync-cli] 同步失败:', err.message);
    process.exit(1);
  });
