'use strict';

const { getPool } = require('./pool');
const {
  WEAPON_BY_DEFINDEX,
  WEAPON_BY_SLUG,
  KNIFE_DEFINDEXES,
  GLOVE_DEFINDEXES,
  sideToTeam,
  sideAllowsWeapon,
} = require('../config/constants');

/* ==================== 序列化与反序列化 ==================== */

function parseSticker(raw) {
  const parts = String(raw || '0;0;0;0;0;1;0').split(';');
  const id = Number(parts[0]) || 0;
  return {
    id,
    schema: Number(parts[1]) || 0,
    x: Number(parts[2]) || 0,
    y: Number(parts[3]) || 0,
    wear: Number(parts[4]) || 0,
    scale: parts[5] !== undefined && Number(parts[5]) > 0 ? Number(parts[5]) : 1,
    rotation: Number(parts[6]) || 0,
  };
}

function serializeSticker(st) {
  if (!st || !Number(st.id)) {
    return '0;0;0;0;0;1;0';
  }
  const id = Math.max(0, Math.round(Number(st.id) || 0));
  const schema = Math.max(0, Math.round(Number(st.schema) || 0));
  const x = Number.isFinite(Number(st.x)) ? Number(st.x) : 0;
  const y = Number.isFinite(Number(st.y)) ? Number(st.y) : 0;
  const wear = Math.max(0, Math.min(1, Number(st.wear) || 0));
  const scale = Number.isFinite(Number(st.scale)) && Number(st.scale) > 0 ? Number(st.scale) : 1;
  const rotation = Number.isFinite(Number(st.rotation)) ? Number(st.rotation) : 0;
  return `${id};${schema};${x};${y};${wear};${scale};${rotation}`;
}

function parseKeychain(raw) {
  const parts = String(raw || '0;0;0;0;0').split(';');
  return {
    id: Number(parts[0]) || 0,
    x: Number(parts[1]) || 0,
    y: Number(parts[2]) || 0,
    z: Number(parts[3]) || 0,
    seed: Number(parts[4]) || 0,
  };
}

function serializeKeychain(kc) {
  if (!kc || !Number(kc.id)) {
    return '0;0;0;0;0';
  }
  const id = Math.max(0, Math.round(Number(kc.id) || 0));
  const x = Number.isFinite(Number(kc.x)) ? Number(kc.x) : 0;
  const y = Number.isFinite(Number(kc.y)) ? Number(kc.y) : 0;
  const z = Number.isFinite(Number(kc.z)) ? Number(kc.z) : 0;
  const seed = Math.max(0, Math.round(Number(kc.seed) || 0));
  return `${id};${x};${y};${z};${seed}`;
}

function rowToSkinCfg(row) {
  return {
    weaponDefindex: Number(row.weapon_defindex),
    paintId: Number(row.weapon_paint_id),
    wear: Number(row.weapon_wear),
    seed: Number(row.weapon_seed) || 0,
    nametag: row.weapon_nametag || '',
    stattrak: Boolean(row.weapon_stattrak),
    stattrakCount: Number(row.weapon_stattrak_count) || 0,
    stickers: [
      parseSticker(row.weapon_sticker_0),
      parseSticker(row.weapon_sticker_1),
      parseSticker(row.weapon_sticker_2),
      parseSticker(row.weapon_sticker_3),
      parseSticker(row.weapon_sticker_4),
    ],
    keychain: parseKeychain(row.weapon_keychain),
  };
}

function isValidSteamId(steamid) {
  return /^\d{17}$/.test(String(steamid || '').trim());
}

/* ==================== 玩家列表 ==================== */

async function listPlayers() {
  const pool = getPool();
  const [rows] = await pool.query(`
    SELECT steamid, SUM(cnt) AS itemCount FROM (
      SELECT steamid, COUNT(DISTINCT weapon_defindex) AS cnt FROM wp_player_skins WHERE weapon_defindex > 0 GROUP BY steamid
      UNION ALL
      SELECT steamid, (CASE WHEN agent_ct IS NOT NULL AND agent_ct != '' THEN 1 ELSE 0 END + CASE WHEN agent_t IS NOT NULL AND agent_t != '' THEN 1 ELSE 0 END) AS cnt FROM wp_player_agents
      UNION ALL
      SELECT steamid, COUNT(DISTINCT music_id) AS cnt FROM wp_player_music WHERE music_id > 0 GROUP BY steamid
      UNION ALL
      SELECT steamid, COUNT(DISTINCT id) AS cnt FROM wp_player_pins WHERE id > 0 GROUP BY steamid
      UNION ALL
      SELECT steamid, 0 AS cnt FROM wp_player_knife GROUP BY steamid
      UNION ALL
      SELECT steamid, 0 AS cnt FROM wp_player_gloves GROUP BY steamid
    ) t
    WHERE steamid IS NOT NULL AND steamid != ''
    GROUP BY steamid
    ORDER BY itemCount DESC, steamid ASC
  `);
  return rows.map((r) => ({
    steamid: String(r.steamid).trim(),
    itemCount: Number(r.itemCount) || 0,
  }));
}

/* ==================== 读取完整双阵营配置（兼容 weapon_team = 0） ==================== */

async function getPlayerLoadout(steamid) {
  const pool = getPool();
  const sid = String(steamid).trim();

  const [
    [skinRows],
    [knifeRows],
    [gloveRows],
    [agentRows],
    [musicRows],
    [pinRows],
  ] = await Promise.all([
    pool.query('SELECT * FROM wp_player_skins WHERE steamid = ? AND weapon_defindex > 0', [sid]),
    pool.query('SELECT * FROM wp_player_knife WHERE steamid = ?', [sid]),
    pool.query('SELECT * FROM wp_player_gloves WHERE steamid = ?', [sid]),
    pool.query('SELECT * FROM wp_player_agents WHERE steamid = ?', [sid]),
    pool.query('SELECT * FROM wp_player_music WHERE steamid = ?', [sid]),
    pool.query('SELECT * FROM wp_player_pins WHERE steamid = ?', [sid]),
  ]);

  const ct = { skins: {}, knifeDefindex: 0, gloveDefindex: 0, agentId: '', musicId: 0, pinId: 0 };
  const t = { skins: {}, knifeDefindex: 0, gloveDefindex: 0, agentId: '', musicId: 0, pinId: 0 };

  // 1. Skins: 先应用 weapon_team = 0 作为基础，再用 3(CT) / 2(T) 覆盖
  const skinsByTeam = { 0: [], 2: [], 3: [] };
  for (const row of skinRows) {
    const team = Number(row.weapon_team);
    if (skinsByTeam[team]) skinsByTeam[team].push(row);
  }
  for (const row of skinsByTeam[0]) {
    const cfg = rowToSkinCfg(row);
    const w = WEAPON_BY_DEFINDEX.get(cfg.weaponDefindex);
    if (!w || sideAllowsWeapon('ct', w.side)) ct.skins[cfg.weaponDefindex] = cfg;
    if (!w || sideAllowsWeapon('t', w.side)) t.skins[cfg.weaponDefindex] = cfg;
  }
  for (const row of skinsByTeam[3]) {
    const cfg = rowToSkinCfg(row);
    const w = WEAPON_BY_DEFINDEX.get(cfg.weaponDefindex);
    if (!w || sideAllowsWeapon('ct', w.side)) ct.skins[cfg.weaponDefindex] = cfg;
  }
  for (const row of skinsByTeam[2]) {
    const cfg = rowToSkinCfg(row);
    const w = WEAPON_BY_DEFINDEX.get(cfg.weaponDefindex);
    if (!w || sideAllowsWeapon('t', w.side)) t.skins[cfg.weaponDefindex] = cfg;
  }

  // 2. Knife: 3/2 优先，缺失回退 0
  const knifeByTeam = new Map(knifeRows.map((r) => [Number(r.weapon_team), r.knife]));
  const ctKnifeSlug = knifeByTeam.get(3) || knifeByTeam.get(0) || '';
  const tKnifeSlug = knifeByTeam.get(2) || knifeByTeam.get(0) || '';
  const ctKnifeWeapon = WEAPON_BY_SLUG.get(ctKnifeSlug);
  const tKnifeWeapon = WEAPON_BY_SLUG.get(tKnifeSlug);
  if (ctKnifeWeapon) ct.knifeDefindex = ctKnifeWeapon.defindex;
  if (tKnifeWeapon) t.knifeDefindex = tKnifeWeapon.defindex;

  // 3. Gloves: 3/2 优先，缺失回退 0
  const gloveByTeam = new Map(gloveRows.map((r) => [Number(r.weapon_team), Number(r.weapon_defindex)]));
  ct.gloveDefindex = gloveByTeam.get(3) || gloveByTeam.get(0) || 0;
  t.gloveDefindex = gloveByTeam.get(2) || gloveByTeam.get(0) || 0;

  // 4. Agents
  if (agentRows[0]) {
    ct.agentId = agentRows[0].agent_ct || '';
    t.agentId = agentRows[0].agent_t || '';
  }

  // 5. Music: 3/2 优先，缺失回退 0
  const musicByTeam = new Map(musicRows.map((r) => [Number(r.weapon_team), Number(r.music_id)]));
  ct.musicId = musicByTeam.get(3) || musicByTeam.get(0) || 0;
  t.musicId = musicByTeam.get(2) || musicByTeam.get(0) || 0;

  // 6. Pins: 3/2 优先，缺失回退 0
  const pinByTeam = new Map(pinRows.map((r) => [Number(r.weapon_team), Number(r.id)]));
  ct.pinId = pinByTeam.get(3) || pinByTeam.get(0) || 0;
  t.pinId = pinByTeam.get(2) || pinByTeam.get(0) || 0;

  return { steamid: sid, ct, t };
}

/* ==================== weapon_team = 0 拆分助手 ==================== */

async function splitLegacySkinZero(conn, sid, defindex, targetTeams) {
  const [zeroRows] = await conn.query(
    'SELECT * FROM wp_player_skins WHERE steamid = ? AND weapon_team = 0 AND weapon_defindex = ?',
    [sid, defindex]
  );
  if (!zeroRows.length) return;

  const w = WEAPON_BY_DEFINDEX.get(defindex);
  const allTeams = [2, 3];
  for (const team of allTeams) {
    if (targetTeams.includes(team)) continue;
    const side = team === 2 ? 't' : 'ct';
    if (w && !sideAllowsWeapon(side, w.side)) continue;
    const [existing] = await conn.query(
      'SELECT 1 FROM wp_player_skins WHERE steamid = ? AND weapon_team = ? AND weapon_defindex = ?',
      [sid, team, defindex]
    );
    if (!existing.length) {
      const z = zeroRows[0];
      await conn.query(
        `INSERT INTO wp_player_skins
          (steamid, weapon_team, weapon_defindex, weapon_paint_id, weapon_wear, weapon_seed,
           weapon_nametag, weapon_stattrak, weapon_stattrak_count,
           weapon_sticker_0, weapon_sticker_1, weapon_sticker_2, weapon_sticker_3, weapon_sticker_4, weapon_keychain)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          sid, team, defindex, z.weapon_paint_id, z.weapon_wear, z.weapon_seed,
          z.weapon_nametag, z.weapon_stattrak, z.weapon_stattrak_count,
          z.weapon_sticker_0, z.weapon_sticker_1, z.weapon_sticker_2, z.weapon_sticker_3, z.weapon_sticker_4, z.weapon_keychain,
        ]
      );
    }
  }
  await conn.query(
    'DELETE FROM wp_player_skins WHERE steamid = ? AND weapon_team = 0 AND weapon_defindex = ?',
    [sid, defindex]
  );
}

async function splitLegacySimpleTableZero(conn, table, valueCol, sid, targetTeams) {
  const [zeroRows] = await conn.query(
    `SELECT \`${valueCol}\` AS val FROM \`${table}\` WHERE steamid = ? AND weapon_team = 0`,
    [sid]
  );
  if (!zeroRows.length) return;

  for (const team of [2, 3]) {
    if (targetTeams.includes(team)) continue;
    const [existing] = await conn.query(
      `SELECT 1 FROM \`${table}\` WHERE steamid = ? AND weapon_team = ?`,
      [sid, team]
    );
    if (!existing.length) {
      await conn.query(
        `INSERT INTO \`${table}\` (steamid, weapon_team, \`${valueCol}\`) VALUES (?, ?, ?)`,
        [sid, team, zeroRows[0].val]
      );
    }
  }
  await conn.query(`DELETE FROM \`${table}\` WHERE steamid = ? AND weapon_team = 0`, [sid]);
}

/* ==================== 写入与删除皮肤 ==================== */

async function upsertSkinRow(conn, sid, team, cfg) {
  const stickers = Array.isArray(cfg.stickers) ? cfg.stickers : [];
  const s0 = serializeSticker(stickers[0]);
  const s1 = serializeSticker(stickers[1]);
  const s2 = serializeSticker(stickers[2]);
  const s3 = serializeSticker(stickers[3]);
  const s4 = serializeSticker(stickers[4]);
  const kc = serializeKeychain(cfg.keychain);
  const wear = Number.isFinite(Number(cfg.wear)) ? Math.max(0.000001, Math.min(1, Number(cfg.wear))) : 0.01;
  const seed = Math.max(0, Math.min(1000, Math.round(Number(cfg.seed) || 0)));
  const nametag = cfg.nametag ? String(cfg.nametag).slice(0, 128) : null;
  const stattrak = cfg.stattrak ? 1 : 0;
  const stattrakCount = Math.max(0, Math.round(Number(cfg.stattrakCount) || 0));

  await conn.query(
    `INSERT INTO wp_player_skins
      (steamid, weapon_team, weapon_defindex, weapon_paint_id, weapon_wear, weapon_seed,
       weapon_nametag, weapon_stattrak, weapon_stattrak_count,
       weapon_sticker_0, weapon_sticker_1, weapon_sticker_2, weapon_sticker_3, weapon_sticker_4, weapon_keychain)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
       weapon_paint_id = VALUES(weapon_paint_id),
       weapon_wear = VALUES(weapon_wear),
       weapon_seed = VALUES(weapon_seed),
       weapon_nametag = VALUES(weapon_nametag),
       weapon_stattrak = VALUES(weapon_stattrak),
       weapon_stattrak_count = VALUES(weapon_stattrak_count),
       weapon_sticker_0 = VALUES(weapon_sticker_0),
       weapon_sticker_1 = VALUES(weapon_sticker_1),
       weapon_sticker_2 = VALUES(weapon_sticker_2),
       weapon_sticker_3 = VALUES(weapon_sticker_3),
       weapon_sticker_4 = VALUES(weapon_sticker_4),
       weapon_keychain = VALUES(weapon_keychain)`,
    [
      sid, team, Number(cfg.weaponDefindex), Number(cfg.paintId), wear, seed,
      nametag, stattrak, stattrakCount,
      s0, s1, s2, s3, s4, kc,
    ]
  );
}

async function saveSkin(steamid, side, cfg, applyBoth) {
  const sid = String(steamid).trim();
  const defindex = Number(cfg.weaponDefindex);
  const w = WEAPON_BY_DEFINDEX.get(defindex);

  let targetTeams;
  if (applyBoth) {
    targetTeams = [2, 3].filter((team) => !w || sideAllowsWeapon(team === 2 ? 't' : 'ct', w.side));
  } else {
    targetTeams = [sideToTeam(side)];
  }
  if (!targetTeams.length) return;

  const pool = getPool();
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    await splitLegacySkinZero(conn, sid, defindex, targetTeams);
    for (const team of targetTeams) {
      await upsertSkinRow(conn, sid, team, cfg);
    }

    if (KNIFE_DEFINDEXES.has(defindex) && w) {
      await splitLegacySimpleTableZero(conn, 'wp_player_knife', 'knife', sid, targetTeams);
      for (const team of targetTeams) {
        await conn.query(
          `INSERT INTO wp_player_knife (steamid, weapon_team, knife) VALUES (?, ?, ?)
           ON DUPLICATE KEY UPDATE knife = VALUES(knife)`,
          [sid, team, w.slug]
        );
      }
    }

    if (GLOVE_DEFINDEXES.has(defindex)) {
      await splitLegacySimpleTableZero(conn, 'wp_player_gloves', 'weapon_defindex', sid, targetTeams);
      for (const team of targetTeams) {
        await conn.query(
          `INSERT INTO wp_player_gloves (steamid, weapon_team, weapon_defindex) VALUES (?, ?, ?)
           ON DUPLICATE KEY UPDATE weapon_defindex = VALUES(weapon_defindex)`,
          [sid, team, defindex]
        );
      }
    }

    await conn.commit();
  } catch (err) {
    await conn.rollback().catch(() => {});
    throw err;
  } finally {
    conn.release();
  }
}

async function deleteSkin(steamid, side, weaponDefindex) {
  const sid = String(steamid).trim();
  const defindex = Number(weaponDefindex);
  const team = sideToTeam(side);
  const w = WEAPON_BY_DEFINDEX.get(defindex);

  const pool = getPool();
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    await splitLegacySkinZero(conn, sid, defindex, [team]);
    await conn.query(
      'DELETE FROM wp_player_skins WHERE steamid = ? AND weapon_team = ? AND weapon_defindex = ?',
      [sid, team, defindex]
    );

    if (KNIFE_DEFINDEXES.has(defindex) && w) {
      await splitLegacySimpleTableZero(conn, 'wp_player_knife', 'knife', sid, [team]);
      await conn.query(
        'DELETE FROM wp_player_knife WHERE steamid = ? AND weapon_team = ? AND knife = ?',
        [sid, team, w.slug]
      );
    }

    if (GLOVE_DEFINDEXES.has(defindex)) {
      await splitLegacySimpleTableZero(conn, 'wp_player_gloves', 'weapon_defindex', sid, [team]);
      await conn.query(
        'DELETE FROM wp_player_gloves WHERE steamid = ? AND weapon_team = ? AND weapon_defindex = ?',
        [sid, team, defindex]
      );
    }

    await conn.commit();
  } catch (err) {
    await conn.rollback().catch(() => {});
    throw err;
  } finally {
    conn.release();
  }
}

/* ==================== 探员 / 音乐盒 / 胸章 ==================== */

async function saveAgent(steamid, side, agentId) {
  const sid = String(steamid).trim();
  const col = side === 't' ? 'agent_t' : 'agent_ct';
  const val = agentId ? String(agentId).trim() : null;
  const pool = getPool();
  await pool.query(
    `INSERT INTO wp_player_agents (steamid, ${col}) VALUES (?, ?)
     ON DUPLICATE KEY UPDATE ${col} = VALUES(${col})`,
    [sid, val]
  );
}

async function saveMusic(steamid, side, musicId, applyBoth) {
  const sid = String(steamid).trim();
  const targetTeams = applyBoth ? [2, 3] : [sideToTeam(side)];
  const mid = Number(musicId) || 0;
  const pool = getPool();
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await splitLegacySimpleTableZero(conn, 'wp_player_music', 'music_id', sid, targetTeams);
    for (const team of targetTeams) {
      if (mid > 0) {
        await conn.query(
          `INSERT INTO wp_player_music (steamid, weapon_team, music_id) VALUES (?, ?, ?)
           ON DUPLICATE KEY UPDATE music_id = VALUES(music_id)`,
          [sid, team, mid]
        );
      } else {
        await conn.query('DELETE FROM wp_player_music WHERE steamid = ? AND weapon_team = ?', [sid, team]);
      }
    }
    await conn.commit();
  } catch (err) {
    await conn.rollback().catch(() => {});
    throw err;
  } finally {
    conn.release();
  }
}

async function savePin(steamid, side, pinId, applyBoth) {
  const sid = String(steamid).trim();
  const targetTeams = applyBoth ? [2, 3] : [sideToTeam(side)];
  const pid = Number(pinId) || 0;
  const pool = getPool();
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await splitLegacySimpleTableZero(conn, 'wp_player_pins', 'id', sid, targetTeams);
    for (const team of targetTeams) {
      if (pid > 0) {
        await conn.query(
          `INSERT INTO wp_player_pins (steamid, weapon_team, id) VALUES (?, ?, ?)
           ON DUPLICATE KEY UPDATE id = VALUES(id)`,
          [sid, team, pid]
        );
      } else {
        await conn.query('DELETE FROM wp_player_pins WHERE steamid = ? AND weapon_team = ?', [sid, team]);
      }
    }
    await conn.commit();
  } catch (err) {
    await conn.rollback().catch(() => {});
    throw err;
  } finally {
    conn.release();
  }
}

/* ==================== 一键复制到另一阵营 ==================== */

async function syncSide(steamid, fromSide) {
  const sid = String(steamid).trim();
  const toSide = fromSide === 'ct' ? 't' : 'ct';
  const toTeam = sideToTeam(toSide);
  const loadout = await getPlayerLoadout(sid);
  const src = loadout[fromSide];

  const pool = getPool();
  const conn = await pool.getConnection();
  let copiedCount = 0;

  try {
    await conn.beginTransaction();

    // 1. Skins
    for (const cfg of Object.values(src.skins)) {
      const w = WEAPON_BY_DEFINDEX.get(cfg.weaponDefindex);
      if (w && !sideAllowsWeapon(toSide, w.side)) continue;
      await splitLegacySkinZero(conn, sid, cfg.weaponDefindex, [toTeam]);
      await upsertSkinRow(conn, sid, toTeam, cfg);
      copiedCount++;
    }

    // 2. Knife
    if (src.knifeDefindex) {
      const w = WEAPON_BY_DEFINDEX.get(src.knifeDefindex);
      if (w) {
        await splitLegacySimpleTableZero(conn, 'wp_player_knife', 'knife', sid, [toTeam]);
        await conn.query(
          `INSERT INTO wp_player_knife (steamid, weapon_team, knife) VALUES (?, ?, ?)
           ON DUPLICATE KEY UPDATE knife = VALUES(knife)`,
          [sid, toTeam, w.slug]
        );
      }
    }

    // 3. Gloves
    if (src.gloveDefindex) {
      await splitLegacySimpleTableZero(conn, 'wp_player_gloves', 'weapon_defindex', sid, [toTeam]);
      await conn.query(
        `INSERT INTO wp_player_gloves (steamid, weapon_team, weapon_defindex) VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE weapon_defindex = VALUES(weapon_defindex)`,
        [sid, toTeam, src.gloveDefindex]
      );
    }

    // 4. Music
    if (src.musicId) {
      await splitLegacySimpleTableZero(conn, 'wp_player_music', 'music_id', sid, [toTeam]);
      await conn.query(
        `INSERT INTO wp_player_music (steamid, weapon_team, music_id) VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE music_id = VALUES(music_id)`,
        [sid, toTeam, src.musicId]
      );
    }

    // 5. Pin
    if (src.pinId) {
      await splitLegacySimpleTableZero(conn, 'wp_player_pins', 'id', sid, [toTeam]);
      await conn.query(
        `INSERT INTO wp_player_pins (steamid, weapon_team, id) VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE id = VALUES(id)`,
        [sid, toTeam, src.pinId]
      );
    }

    await conn.commit();
    return { to: toSide, count: copiedCount };
  } catch (err) {
    await conn.rollback().catch(() => {});
    throw err;
  } finally {
    conn.release();
  }
}

/* ==================== 批量删除 / 批量复制到另一阵营 ==================== */

async function batchDeleteItems(steamid, side, items) {
  const sid = String(steamid).trim();
  const team = sideToTeam(side);
  const list = Array.isArray(items) ? items : [];
  if (!list.length) return { deleted: 0 };

  const pool = getPool();
  const conn = await pool.getConnection();
  let deleted = 0;

  try {
    await conn.beginTransaction();

    for (const item of list) {
      if (!item || !item.kind) continue;
      if (item.kind === 'skin') {
        const defindex = Number(item.id);
        if (!defindex) continue;
        const w = WEAPON_BY_DEFINDEX.get(defindex);
        await splitLegacySkinZero(conn, sid, defindex, [team]);
        const [r] = await conn.query(
          'DELETE FROM wp_player_skins WHERE steamid = ? AND weapon_team = ? AND weapon_defindex = ?',
          [sid, team, defindex]
        );
        if (r.affectedRows > 0) deleted++;
        if (KNIFE_DEFINDEXES.has(defindex) && w) {
          await splitLegacySimpleTableZero(conn, 'wp_player_knife', 'knife', sid, [team]);
          await conn.query(
            'DELETE FROM wp_player_knife WHERE steamid = ? AND weapon_team = ? AND knife = ?',
            [sid, team, w.slug]
          );
        }
        if (GLOVE_DEFINDEXES.has(defindex)) {
          await splitLegacySimpleTableZero(conn, 'wp_player_gloves', 'weapon_defindex', sid, [team]);
          await conn.query(
            'DELETE FROM wp_player_gloves WHERE steamid = ? AND weapon_team = ? AND weapon_defindex = ?',
            [sid, team, defindex]
          );
        }
      } else if (item.kind === 'agent') {
        const col = side === 't' ? 'agent_t' : 'agent_ct';
        const [r] = await conn.query(`UPDATE wp_player_agents SET ${col} = NULL WHERE steamid = ? AND ${col} IS NOT NULL`, [sid]);
        if (r.affectedRows > 0) deleted++;
      } else if (item.kind === 'music') {
        await splitLegacySimpleTableZero(conn, 'wp_player_music', 'music_id', sid, [team]);
        const [r] = await conn.query('DELETE FROM wp_player_music WHERE steamid = ? AND weapon_team = ?', [sid, team]);
        if (r.affectedRows > 0) deleted++;
      } else if (item.kind === 'pin') {
        await splitLegacySimpleTableZero(conn, 'wp_player_pins', 'id', sid, [team]);
        const [r] = await conn.query('DELETE FROM wp_player_pins WHERE steamid = ? AND weapon_team = ?', [sid, team]);
        if (r.affectedRows > 0) deleted++;
      }
    }

    await conn.commit();
    return { deleted };
  } catch (err) {
    await conn.rollback().catch(() => {});
    throw err;
  } finally {
    conn.release();
  }
}

async function batchCopyItems(steamid, fromSide, items) {
  const sid = String(steamid).trim();
  const toSide = fromSide === 'ct' ? 't' : 'ct';
  const toTeam = sideToTeam(toSide);
  const list = Array.isArray(items) ? items : [];
  if (!list.length) return { to: toSide, copied: 0, skipped: 0 };

  const loadout = await getPlayerLoadout(sid);
  const src = loadout[fromSide];
  const pool = getPool();
  const conn = await pool.getConnection();
  let copied = 0;
  let skipped = 0;

  try {
    await conn.beginTransaction();

    for (const item of list) {
      if (!item || !item.kind) continue;
      if (item.kind === 'skin') {
        const defindex = Number(item.id);
        const cfg = src.skins[defindex];
        if (!cfg) { skipped++; continue; }
        const w = WEAPON_BY_DEFINDEX.get(defindex);
        if (w && !sideAllowsWeapon(toSide, w.side)) { skipped++; continue; }

        await splitLegacySkinZero(conn, sid, defindex, [toTeam]);
        await upsertSkinRow(conn, sid, toTeam, cfg);
        copied++;

        if (KNIFE_DEFINDEXES.has(defindex) && w && src.knifeDefindex === defindex) {
          await splitLegacySimpleTableZero(conn, 'wp_player_knife', 'knife', sid, [toTeam]);
          await conn.query(
            `INSERT INTO wp_player_knife (steamid, weapon_team, knife) VALUES (?, ?, ?)
             ON DUPLICATE KEY UPDATE knife = VALUES(knife)`,
            [sid, toTeam, w.slug]
          );
        }
        if (GLOVE_DEFINDEXES.has(defindex) && src.gloveDefindex === defindex) {
          await splitLegacySimpleTableZero(conn, 'wp_player_gloves', 'weapon_defindex', sid, [toTeam]);
          await conn.query(
            `INSERT INTO wp_player_gloves (steamid, weapon_team, weapon_defindex) VALUES (?, ?, ?)
             ON DUPLICATE KEY UPDATE weapon_defindex = VALUES(weapon_defindex)`,
            [sid, toTeam, defindex]
          );
        }
      } else if (item.kind === 'music') {
        if (!src.musicId) { skipped++; continue; }
        await splitLegacySimpleTableZero(conn, 'wp_player_music', 'music_id', sid, [toTeam]);
        await conn.query(
          `INSERT INTO wp_player_music (steamid, weapon_team, music_id) VALUES (?, ?, ?)
           ON DUPLICATE KEY UPDATE music_id = VALUES(music_id)`,
          [sid, toTeam, src.musicId]
        );
        copied++;
      } else if (item.kind === 'pin') {
        if (!src.pinId) { skipped++; continue; }
        await splitLegacySimpleTableZero(conn, 'wp_player_pins', 'id', sid, [toTeam]);
        await conn.query(
          `INSERT INTO wp_player_pins (steamid, weapon_team, id) VALUES (?, ?, ?)
           ON DUPLICATE KEY UPDATE id = VALUES(id)`,
          [sid, toTeam, src.pinId]
        );
        copied++;
      } else if (item.kind === 'agent') {
        // 探员分阵营，不能跨阵营复制
        skipped++;
      }
    }

    await conn.commit();
    return { to: toSide, copied, skipped };
  } catch (err) {
    await conn.rollback().catch(() => {});
    throw err;
  } finally {
    conn.release();
  }
}

module.exports = {
  isValidSteamId,
  listPlayers,
  getPlayerLoadout,
  saveSkin,
  deleteSkin,
  saveAgent,
  saveMusic,
  savePin,
  syncSide,
  batchDeleteItems,
  batchCopyItems,
};
