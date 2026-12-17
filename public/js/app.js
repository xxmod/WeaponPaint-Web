(function () {
  'use strict';

  const { H, esc, rarityOf, displayOf, agentName, agentFaction, cleanMusic, toast, copyWp, mountEditor } = window.WPCore;
  const $ = (id) => document.getElementById(id);

  const PAGE_SIZE = 60;

  const state = {
    players: [],
    currentPlayer: null, // { steamid, name, avatar, avatarColor }
    loadout: null,       // { steamid, ct, t }
    side: 'ct',
    catalogLoaded: false,
  };

  const ui = {
    view: 'showcase',
    cat: 'weapons',
    sub: 'all',
    weapon: 'all',
    rarities: new Set(),
    q: '',
    pageLimit: PAGE_SIZE,
    selectedInput: '',
    pendingMode: '',         // 'admin' | 'player'
    pendingAccount: '',
    batchMode: false,
    picked: new Set(),
    weaponFilter: 'all',     // 'all' | 'configured' | 'unconfigured'
  };

  const D = () => window.WPCore.D;
  const SIDE = () => state.side.toUpperCase();
  const sideData = (s) => (state.loadout ? state.loadout[s || state.side] : { skins: {}, knifeDefindex: 0, gloveDefindex: 0, agentId: '', musicId: 0, pinId: 0 });
  const otherSide = () => (state.side === 'ct' ? 't' : 'ct');
  const catOf = (e) => (e.kind === 'skin' ? e.item.category : ({ agent: 'agents', music: 'music', pin: 'pins' })[e.kind]);

  function avatarHtml(p, sizeClass) {
    if (p.avatar) {
      return `<span class="ava-r ${sizeClass || ''}" style="background:${p.avatarColor}"><img src="${esc(p.avatar)}" alt="" /></span>`;
    }
    const ch = (p.name || p.steamid || '?')[0].toUpperCase();
    return `<span class="ava-r ${sizeClass || ''}" style="background:${p.avatarColor}">${esc(ch)}</span>`;
  }

  /* ==================== LOGIN FLOW ==================== */

  function setLoginError(msg) {
    const el = $('loginErr');
    if (msg) { el.textContent = msg; el.hidden = false; }
    else { el.textContent = ''; el.hidden = true; }
  }

  function resetPwMode() {
    ui.pendingMode = '';
    ui.pendingAccount = '';
    $('adminPwBox').hidden = true;
    $('adminPwInput').value = '';
    $('loginGo').textContent = '登录';
  }

  async function loadPlayers() {
    try {
      const res = await window.WPApi.getPlayers();
      state.players = res.players || [];
      if (res.dbError) {
        $('loginDbWarn').textContent = `${res.dbError}（可输入管理员账号进入设置页配置 MySQL）`;
        $('loginDbWarn').hidden = false;
      } else {
        $('loginDbWarn').hidden = true;
      }
      renderDd($('ddSearch').value);
    } catch (err) {
      $('loginDbWarn').textContent = `无法连接服务端：${err.message}`;
      $('loginDbWarn').hidden = false;
    }
  }

  function renderDd(q) {
    const raw = String(q || '').trim();
    const kw = raw.toLowerCase();
    const rows = state.players.filter((p) => !kw || p.name.toLowerCase().includes(kw) || p.steamid.includes(kw));

    let html = rows.map((p) => `
      <button type="button" class="dd-opt ${ui.selectedInput === p.steamid ? 'is-sel' : ''}" data-sid="${esc(p.steamid)}">
        ${avatarHtml(p)}
        <span style="flex:1;min-width:0"><b style="display:block;font-size:14px">${esc(p.name)}${p.hasPassword ? ' <span title="已设置登录密码" style="font-size:12px">🔒</span>' : ''}</b><small class="mono" style="font-size:11px;color:var(--ink-3)">${esc(p.steamid)}</small></span>
        <span style="font-size:11px;font-weight:700;color:var(--brand-deep);background:var(--brand-soft);padding:3px 8px;border-radius:5px">${p.itemCount} 件</span>
      </button>`).join('');

    // 允许直接输入新的 SteamID64 或管理员账号
    if (raw && !rows.some((p) => p.steamid === raw)) {
      const isSid = /^\d{17}$/.test(raw);
      html += `
        <button type="button" class="dd-opt ${ui.selectedInput === raw ? 'is-sel' : ''}" data-custom="${esc(raw)}">
          <span class="ava-r" style="background:var(--brand)">${isSid ? 'ID' : '⚙'}</span>
          <span style="flex:1;min-width:0">
            <b style="display:block;font-size:14px">${isSid ? '使用新 SteamID64 登录' : '使用输入账号登录'}</b>
            <small class="mono" style="font-size:11px;color:var(--ink-3)">${esc(raw)}</small>
          </span>
        </button>`;
    }

    $('ddList').innerHTML = html || '<div style="padding:18px;text-align:center;color:var(--ink-3)">暂无已有玩家，请直接输入 17 位 SteamID64</div>';
  }

  function selectAccountInput(val, matchedPlayer) {
    ui.selectedInput = val;
    setLoginError('');
    resetPwMode();
    if (matchedPlayer) {
      $('ddBtn').innerHTML = `${avatarHtml(matchedPlayer)}<span style="flex:1;min-width:0"><b style="display:block;font-size:14px">${esc(matchedPlayer.name)}${matchedPlayer.hasPassword ? ' 🔒' : ''}</b><small class="mono" style="font-size:11px;color:var(--ink-3)">${esc(matchedPlayer.steamid)}</small></span><span style="color:var(--ink-3)">▾</span>`;
    } else {
      const isSid = /^\d{17}$/.test(val);
      $('ddBtn').innerHTML = `<span class="ava-r" style="background:var(--brand)">${isSid ? 'ID' : '⚙'}</span><span style="flex:1;min-width:0"><b style="display:block;font-size:14px">${esc(val)}</b><small style="font-size:11px;color:var(--ink-3)">${isSid ? 'SteamID64' : '自定义账号'}</small></span><span style="color:var(--ink-3)">▾</span>`;
    }
    $('ddMenu').hidden = true;
    $('dd').classList.remove('is-open');
    $('loginGo').disabled = !val;
  }

  $('ddBtn').addEventListener('click', () => {
    const open = $('ddMenu').hidden;
    $('ddMenu').hidden = !open;
    $('dd').classList.toggle('is-open', open);
    if (open) { renderDd($('ddSearch').value); $('ddSearch').focus(); }
  });

  $('ddSearch').addEventListener('input', (e) => renderDd(e.target.value));
  $('ddSearch').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const val = $('ddSearch').value.trim();
      if (!val) return;
      const found = state.players.find((x) => x.steamid === val);
      selectAccountInput(val, found || null);
      $('loginGo').click();
    }
  });

  $('ddList').addEventListener('click', (e) => {
    const o = e.target.closest('[data-sid]');
    if (o) {
      const sid = o.dataset.sid;
      const p = state.players.find((x) => x.steamid === sid);
      selectAccountInput(sid, p);
      return;
    }
    const c = e.target.closest('[data-custom]');
    if (c) {
      selectAccountInput(c.dataset.custom, null);
    }
  });

  document.addEventListener('click', (e) => {
    if (!e.target.closest('#dd')) {
      $('ddMenu').hidden = true;
      $('dd').classList.remove('is-open');
    }
  });

  $('adminPwInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      $('loginGo').click();
    }
  });

  $('loginGo').addEventListener('click', async () => {
    setLoginError('');
    const btn = $('loginGo');
    btn.disabled = true;

    try {
      // 若已处于密码输入阶段（管理员或已设密码的玩家）
      if (ui.pendingMode === 'admin') {
        const pw = $('adminPwInput').value;
        if (!pw) {
          setLoginError('请输入管理员密码');
          btn.disabled = false;
          return;
        }
        await window.WPApi.adminLogin(ui.pendingAccount, pw);
        resetPwMode();
        await window.WPAdmin.open();
        btn.disabled = false;
        return;
      }

      if (ui.pendingMode === 'player') {
        const pw = $('adminPwInput').value;
        if (!pw) {
          setLoginError('请输入该账号的登录密码');
          btn.disabled = false;
          return;
        }
        const res = await window.WPApi.playerLogin(ui.pendingAccount, pw);
        resetPwMode();
        await enterPlayerApp(res.player);
        btn.disabled = false;
        return;
      }

      const input = ui.selectedInput;
      if (!input) {
        btn.disabled = false;
        return;
      }

      const idRes = await window.WPApi.identify(input);
      if (idRes.mode === 'admin') {
        ui.pendingMode = 'admin';
        ui.pendingAccount = idRes.account;
        $('pwBoxLabel').textContent = '管理员密码验证';
        $('adminPwInput').placeholder = '请输入 .env 中配置的管理员密码…';
        $('adminPwBox').hidden = false;
        $('loginGo').textContent = '验证并进入设置页';
        $('adminPwInput').focus();
        btn.disabled = false;
        return;
      }

      if (idRes.mode === 'player_password') {
        ui.pendingMode = 'player';
        ui.pendingAccount = idRes.player.steamid;
        $('pwBoxLabel').textContent = `账号「${idRes.player.name}」已启用密码保护`;
        $('adminPwInput').placeholder = '请输入登录密码…';
        $('adminPwBox').hidden = false;
        $('loginGo').textContent = '验证并登录';
        $('adminPwInput').focus();
        btn.disabled = false;
        return;
      }

      // 玩家免密登录
      await enterPlayerApp(idRes.player);
    } catch (err) {
      setLoginError(err.message);
    } finally {
      btn.disabled = false;
    }
  });

  async function ensureCatalogLoaded() {
    if (state.catalogLoaded && D().synced) return;
    const cat = await window.WPApi.getCatalog();
    window.WPCore.setCatalog(cat);
    state.catalogLoaded = true;
  }

  function updateMeChip() {
    const player = state.currentPlayer;
    if (!player) return;
    const avaEl = $('mAva');
    if (player.avatar) {
      avaEl.innerHTML = `<img src="${esc(player.avatar)}" alt="" />`;
    } else {
      avaEl.textContent = (player.name || player.steamid)[0].toUpperCase();
    }
    avaEl.style.background = player.avatarColor;
    $('mName').textContent = player.hasPassword ? `${player.name} 🔒` : player.name;
    $('mId').textContent = player.steamid;
  }

  function applySideTheme(side) {
    if (side === 'ct' || side === 't') document.body.dataset.themeSide = side;
    else document.body.removeAttribute('data-theme-side');
  }

  async function enterPlayerApp(player) {
    await ensureCatalogLoaded();
    const res = await window.WPApi.getLoadout(player.steamid);
    state.currentPlayer = player;
    state.loadout = res.loadout;
    window.WPCore.mergeExtras(res.extras);
    updateMeChip();
    applySideTheme(state.side);

    $('login').hidden = true;
    $('adminApp').hidden = true;
    $('app').hidden = false;
    setView('showcase');
  }

  $('logout').addEventListener('click', async () => {
    try { await window.WPApi.playerLogout(); } catch (_) {}
    state.currentPlayer = null;
    state.loadout = null;
    ui.batchMode = false;
    ui.picked.clear();
    applySideTheme('');
    closeLb();
    closePwModal();
    $('app').hidden = true;
    $('login').hidden = false;
    resetPwMode();
    loadPlayers();
    window.scrollTo(0, 0);
  });

  $('adminLogout').addEventListener('click', async () => {
    window.WPAdmin.stopPolling();
    try { await window.WPApi.adminLogout(); } catch (_) {}
    state.catalogLoaded = false; // 退出设置页后重新拉取最新目录
    $('adminApp').hidden = true;
    $('login').hidden = false;
    resetPwMode();
    loadPlayers();
    window.scrollTo(0, 0);
  });

  /* ==================== PLAYER PASSWORD MODAL ==================== */

  function closePwModal() {
    $('pwMask').hidden = true;
    $('pwMask').innerHTML = '';
    document.body.style.overflow = '';
  }

  function openPwModal() {
    const p = state.currentPlayer;
    if (!p) return;
    const hasPw = Boolean(p.hasPassword);
    $('pwMask').hidden = false;
    document.body.style.overflow = 'hidden';

    $('pwMask').innerHTML = `
      <div class="pw-card" role="dialog" aria-modal="true">
        <div class="pw-head">
          <h3>${hasPw ? '修改或清除登录密码' : '设置账号登录密码'}</h3>
          <button type="button" class="gbtn" style="height:32px;padding:0 10px" data-pw-close>✕</button>
        </div>
        <div class="pw-sub">
          当前账号：<b>${esc(p.name)}</b>（<span class="mono">${esc(p.steamid)}</span>）。${hasPw
            ? '已开启密码保护，下次登录需输入密码。修改密码后其他设备将自动退出。'
            : '设置密码后，下次登录此账号需要输入密码，避免他人误改你的皮肤。'}
        </div>
        <form class="admin-form" id="playerPwForm">
          ${hasPw ? `
          <div class="ed-field">
            <span class="ed-label">当前密码</span>
            <input class="ed-input" type="password" name="currentPassword" placeholder="请输入当前密码" required autocomplete="current-password" />
          </div>` : ''}
          <div class="ed-field">
            <span class="ed-label">${hasPw ? '新密码（4–64 位）' : '登录密码（4–64 位）'}</span>
            <input class="ed-input" type="password" name="newPassword" placeholder="请输入 4–64 位密码" minlength="4" maxlength="64" autocomplete="new-password" />
          </div>
          <div class="ed-field">
            <span class="ed-label">确认密码</span>
            <input class="ed-input" type="password" name="confirmPassword" placeholder="请再次输入密码" minlength="4" maxlength="64" autocomplete="new-password" />
          </div>
          <div id="pwModalErr" class="ent-err" style="margin-top:0" hidden></div>
          <div class="pw-acts">
            ${hasPw ? '<button type="button" class="gbtn gbtn-danger" id="pwClearBtn">清除密码</button>' : ''}
            <button type="submit" class="gbtn gbtn-brand" id="pwSaveBtn">${hasPw ? '保存新密码' : '设置密码'}</button>
          </div>
        </form>
      </div>`;

    const form = $('playerPwForm');
    const errEl = $('pwModalErr');
    const showErr = (msg) => {
      if (msg) { errEl.textContent = msg; errEl.hidden = false; }
      else { errEl.textContent = ''; errEl.hidden = true; }
    };

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      showErr('');
      const fd = new FormData(form);
      const currentPassword = String(fd.get('currentPassword') || '');
      const newPassword = String(fd.get('newPassword') || '');
      const confirmPassword = String(fd.get('confirmPassword') || '');

      if (newPassword.length < 4 || newPassword.length > 64) {
        return showErr('密码长度需在 4 到 64 位之间');
      }
      if (newPassword !== confirmPassword) {
        return showErr('两次输入的密码不一致');
      }

      const btn = $('pwSaveBtn');
      btn.disabled = true;
      try {
        const res = await window.WPApi.playerUpdatePassword({ currentPassword, newPassword });
        state.currentPlayer.hasPassword = Boolean(res.hasPassword);
        updateMeChip();
        closePwModal();
        toast(hasPw ? '登录密码已修改' : '登录密码已设置', false);
      } catch (err) {
        showErr(err.message);
        btn.disabled = false;
      }
    });

    const clearBtn = $('pwClearBtn');
    if (clearBtn) {
      clearBtn.addEventListener('click', async () => {
        showErr('');
        const fd = new FormData(form);
        const currentPassword = String(fd.get('currentPassword') || '');
        if (!currentPassword) {
          return showErr('清除密码前请先输入当前密码');
        }
        clearBtn.disabled = true;
        try {
          const res = await window.WPApi.playerUpdatePassword({ currentPassword, clear: true });
          state.currentPlayer.hasPassword = Boolean(res.hasPassword);
          updateMeChip();
          closePwModal();
          toast('已清除密码，下次可免密登录', false);
        } catch (err) {
          showErr(err.message);
          clearBtn.disabled = false;
        }
      });
    }
  }

  $('meChipBtn').addEventListener('click', openPwModal);
  $('pwMask').addEventListener('click', (e) => {
    if (e.target === $('pwMask') || e.target.closest('[data-pw-close]')) closePwModal();
  });

  /* ==================== GLOBAL CONTROLS ==================== */

  document.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => setView(b.dataset.view)));
  document.querySelectorAll('[data-side]').forEach((b) => b.addEventListener('click', () => {
    state.side = b.dataset.side;
    document.querySelectorAll('[data-side]').forEach((x) => x.classList.toggle('is-on', x.dataset.side === state.side));
    applySideTheme(state.side);
    ui.pageLimit = PAGE_SIZE;
    ui.batchMode = false;
    ui.picked.clear();
    render();
  }));
  document.addEventListener('click', (e) => { if (e.target.closest('[data-copy-wp]')) copyWp(); });

  function setView(v, opts) {
    ui.view = v;
    ui.pageLimit = PAGE_SIZE;
    ui.batchMode = false;
    ui.picked.clear();
    Object.assign(ui, opts || {});
    document.querySelectorAll('[data-view]').forEach((b) => b.classList.toggle('is-on', b.dataset.view === v));
    window.scrollTo(0, 0);
    render();
  }

  /* ==================== DATA PROJECTIONS ==================== */

  function newCfg(skin) {
    return {
      weaponDefindex: skin.weaponDefindex,
      paintId: skin.paintId,
      wear: Number(Math.min(Math.max(0.01, skin.minFloat), skin.maxFloat).toFixed(6)),
      seed: Math.floor(Math.random() * 1001),
      nametag: '',
      stattrak: false,
      stattrakCount: 0,
      stickers: H.emptyStickers(),
      keychain: H.emptyKeychain(),
    };
  }

  function editState(skin) {
    const ex = sideData().skins[skin.weaponDefindex];
    const isEq = Boolean(ex && Number(ex.paintId) === Number(skin.paintId));
    return { cfg: isEq ? H.clone(ex) : newCfg(skin), isEq };
  }

  function isEquipped(kind, item) {
    const s = sideData();
    if (kind === 'skin') { const c = s.skins[item.weaponDefindex]; return Boolean(c && Number(c.paintId) === Number(item.paintId)); }
    if (kind === 'agent') return s.agentId === item.id;
    if (kind === 'music') return Number(s.musicId) === Number(item.id);
    if (kind === 'pin') return Number(s.pinId) === Number(item.id);
    return false;
  }

  function ownedEntries() {
    const s = sideData();
    const out = [];
    Object.values(s.skins || {}).forEach((cfg) => {
      const skin = H.findSkin(cfg.weaponDefindex, cfg.paintId);
      if (skin) out.push({ kind: 'skin', item: skin, cfg, isEq: true });
    });
    [['agent', H.findAgent(s.agentId)], ['music', H.findMusic(s.musicId)], ['pin', H.findPin(s.pinId)]]
      .forEach(([k, it]) => { if (it) out.push({ kind: k, item: it, cfg: null, isEq: true }); });
    return out;
  }

  function catalogEntries() {
    const s = sideData();
    const out = [];
    D().skins.forEach((skin) => {
      if (!H.sideAllowsWeapon(state.side, skin.side)) return;
      const c = s.skins[skin.weaponDefindex];
      const isEq = Boolean(c && Number(c.paintId) === Number(skin.paintId));
      out.push({ kind: 'skin', item: skin, cfg: isEq ? c : null, isEq });
    });
    D().agents.filter((a) => a.side === state.side).forEach((a) => out.push({ kind: 'agent', item: a, cfg: null, isEq: s.agentId === a.id }));
    D().music.forEach((m) => out.push({ kind: 'music', item: m, cfg: null, isEq: Number(s.musicId) === Number(m.id) }));
    D().pins.forEach((p) => out.push({ kind: 'pin', item: p, cfg: null, isEq: Number(s.pinId) === Number(p.id) }));
    return out;
  }

  function filterList(list, f) {
    return list.filter((e) => {
      if (f.category && f.category !== 'all' && catOf(e) !== f.category) return false;
      if (f.sub && f.sub !== 'all' && (e.kind !== 'skin' || e.item.subcategory !== f.sub)) return false;
      if (f.weapon && f.weapon !== 'all' && (e.kind !== 'skin' || String(e.item.weaponDefindex) !== String(f.weapon))) return false;
      if (f.rarities && f.rarities.size > 0 && !f.rarities.has(e.item.rarity)) return false;
      if (f.q && !H.matchesQuery(e.item, f.q)) return false;
      return true;
    });
  }

  function weaponsFor(category, sub) {
    return D().weapons.filter((w) =>
      (!category || w.category === category) &&
      (!sub || sub === 'all' || w.subcategory === sub) &&
      H.sideAllowsWeapon(state.side, w.side)
    );
  }

  function loadoutSummary() {
    const s = sideData();
    const pick = (wid) => {
      const c = s.skins[wid];
      const sk = c ? H.findSkin(c.weaponDefindex, c.paintId) : null;
      return sk ? { skin: sk, cfg: c } : null;
    };
    return {
      agent: H.findAgent(s.agentId),
      music: H.findMusic(s.musicId),
      pin: H.findPin(s.pinId),
      knife: pick(s.knifeDefindex),
      glove: pick(s.gloveDefindex),
    };
  }

  /* ==================== GALLERY CARD ==================== */

  function keyOf(e) {
    return e.kind === 'skin' ? `skin:${e.item.weaponDefindex}:${e.item.paintId}` : `${e.kind}:${e.item.id}`;
  }

  function pickKeyOf(kind, id) {
    return `${kind}:${id}`;
  }

  function parsePickKey(pk) {
    const idx = pk.indexOf(':');
    const kind = pk.slice(0, idx);
    const rawId = pk.slice(idx + 1);
    return { kind, id: kind === 'agent' ? rawId : Number(rawId) };
  }

  function allOwnedPickKeys() {
    const s = sideData();
    const keys = new Set();
    Object.keys(s.skins || {}).forEach((wid) => {
      if (Number(wid) > 0) keys.add(pickKeyOf('skin', Number(wid)));
    });
    if (s.agentId) keys.add(pickKeyOf('agent', s.agentId));
    if (s.musicId) keys.add(pickKeyOf('music', Number(s.musicId)));
    if (s.pinId) keys.add(pickKeyOf('pin', Number(s.pinId)));
    return [...keys];
  }

  function artCard(e, selectable) {
    const r = rarityOf(e.item);
    const d = displayOf(e.kind, e.item);
    const sts = e.cfg
      ? e.cfg.stickers.filter((s) => s && s.id).map((s) => H.findSticker(s.id) || { image: `/media/stickers/${s.id}.png` })
      : [];
    const wearTag = e.cfg
      ? `<span class="art-float" style="color:${H.getWearTier(e.cfg.wear).color}">${H.getWearTier(e.cfg.wear).code} ${Number(e.cfg.wear).toFixed(4)}</span>`
      : `<span class="art-float" style="color:${r.color}">${esc(r.nameZh)}</span>`;
    const pk = e.kind === 'skin' ? pickKeyOf('skin', e.item.weaponDefindex) : pickKeyOf(e.kind, e.item.id);
    const picked = selectable && ui.picked.has(pk);
    const dataAttr = selectable ? `data-pick="${esc(pk)}"` : `data-open="${esc(keyOf(e))}"`;
    return `
      <button type="button" class="art-card ${picked ? 'is-picked' : ''}" ${dataAttr} style="--r:${r.color};--rbg:${r.bg}">
        <span class="art-stage">
          ${selectable
            ? `<span class="sel-check" aria-hidden="true">${picked ? '✓' : ''}</span>`
            : (e.isEq ? `<span class="art-eq">${SIDE()} 已装备</span>` : '')}
          <span class="art-rar-dot" title="${esc(r.nameZh)}"></span>
          <img src="${esc(e.item.image)}" alt="" loading="lazy" />
          ${sts.length ? `<span class="art-stickers">${sts.map((s) => `<img src="${esc(s.image)}" alt="" loading="lazy" />`).join('')}</span>` : ''}
        </span>
        <span class="art-caption">
          <span style="min-width:0">
            <span class="art-weapon" style="display:block">${esc(d.sub)}</span>
            <span class="art-title" style="display:block">${esc(d.title)}</span>
          </span>
          ${wearTag}
        </span>
      </button>`;
  }

  function emptyWeaponCard(w, batchMode) {
    const subObj = (D().subcategories || []).find((x) => x.id === w.subcategory);
    const subLabel = subObj ? subObj.nameZh : '枪械';
    if (batchMode) {
      return `
        <button type="button" class="art-card art-card-empty is-batch-dim" disabled>
          <span class="art-stage">
            <span class="art-empty-en">${esc(w.nameEn)}</span>
            <span class="art-empty-tip">未配置</span>
          </span>
          <span class="art-caption">
            <span style="min-width:0">
              <span class="art-weapon" style="display:block">${esc(subLabel)}</span>
              <span class="art-title" style="display:block">${esc(w.nameZh)}</span>
            </span>
            <span class="art-float" style="color:var(--ink-3)">未配置</span>
          </span>
        </button>`;
    }
    return `
      <button type="button" class="art-card art-card-empty" data-goto-weapon="${w.defindex}" data-goto-sub="${esc(w.subcategory)}">
        <span class="art-stage">
          <span class="art-empty-en">${esc(w.nameEn)}</span>
          <span class="art-empty-tip">+ 点击挑选皮肤</span>
        </span>
        <span class="art-caption">
          <span style="min-width:0">
            <span class="art-weapon" style="display:block">${esc(subLabel)}</span>
            <span class="art-title" style="display:block">${esc(w.nameZh)}</span>
          </span>
          <span class="art-float" style="color:var(--ink-3)">未配置</span>
        </span>
      </button>`;
  }

  function unsyncedBannerHtml() {
    if (D().synced) return '';
    return `<div class="notice-banner">
      <span>服务端尚未同步 CS2 枪皮数据与本地图片。请使用 <b>.env</b> 中配置的管理员账号登录设置页触发首次同步，或运行 <code>npm run sync</code>。</span>
    </div>`;
  }

  /* ==================== SHOWCASE VIEW ==================== */

  function renderShowcase() {
    const lo = loadoutSummary();
    const other = otherSide().toUpperCase();
    const s = sideData();
    const allWeapons = weaponsFor('weapons', 'all');
    const weaponEntries = allWeapons.map((w) => {
      const cfg = s.skins && s.skins[w.defindex];
      const skin = cfg ? H.findSkin(cfg.weaponDefindex, cfg.paintId) : null;
      return { weapon: w, cfg, skin, configured: Boolean(skin) };
    });
    const configuredWeapons = weaponEntries.filter((x) => x.configured).length;
    const unconfiguredWeapons = weaponEntries.length - configuredWeapons;
    const filteredWeapons = weaponEntries.filter((x) => {
      if (ui.weaponFilter === 'configured') return x.configured;
      if (ui.weaponFilter === 'unconfigured') return !x.configured;
      return true;
    });
    const weaponCardsHtml = filteredWeapons.map((x) =>
      x.configured
        ? artCard({ kind: 'skin', item: x.skin, cfg: x.cfg, isEq: true }, ui.batchMode)
        : emptyWeaponCard(x.weapon, ui.batchMode)
    ).join('');
    const emptyWeaponMsg = !allWeapons.length
      ? '暂无武器数据，请先同步 CS2 目录'
      : (ui.weaponFilter === 'configured'
        ? '当前阵营暂无已配置武器皮肤，切换「未配置」或前往市场挑选'
        : '太棒了，当前阵营所有可配置武器均已配置皮肤');
    const allKeys = allOwnedPickKeys();
    const totalOwned = allKeys.length;
    if (!totalOwned && ui.batchMode) {
      ui.batchMode = false;
      ui.picked.clear();
    }
    const allSelected = totalOwned > 0 && allKeys.every((k) => ui.picked.has(k));
    const pickedCount = ui.picked.size;

    const plinth = (label, title, sub, img, openKey, cat, pk) => {
      if (ui.batchMode) {
        if (!pk) {
          return `
            <button type="button" class="plinth is-batch-dim" disabled>
              <span class="plinth-k">${label}</span>
              <span class="plinth-art"><span style="font-size:12px;color:var(--ink-3)">未配置</span></span>
              <span style="min-width:0">
                <span class="plinth-name" style="display:block">${esc(title)}</span>
                <span class="plinth-sub" style="display:block">${esc(sub)}</span>
              </span>
            </button>`;
        }
        const picked = ui.picked.has(pk);
        return `
          <button type="button" class="plinth ${picked ? 'is-picked' : ''}" data-pick="${esc(pk)}">
            <span class="sel-check" aria-hidden="true">${picked ? '✓' : ''}</span>
            <span class="plinth-k">${label}</span>
            <span class="plinth-art">${img ? `<img src="${esc(img)}" alt="" loading="lazy" />` : '<span style="font-size:12px;color:var(--ink-3)">已配置</span>'}</span>
            <span style="min-width:0">
              <span class="plinth-name" style="display:block">${esc(title)}</span>
              <span class="plinth-sub" style="display:block">${esc(sub)}</span>
            </span>
          </button>`;
      }
      return `
        <button type="button" class="plinth" ${openKey ? `data-open="${esc(openKey)}"` : `data-goto-cat="${cat}"`}>
          <span class="plinth-k">${label}</span>
          <span class="plinth-art">${img ? `<img src="${esc(img)}" alt="" loading="lazy" />` : '<span style="font-size:12px;color:var(--ink-3)">+ 点击挑选</span>'}</span>
          <span style="min-width:0">
            <span class="plinth-name" style="display:block">${esc(title)}</span>
            <span class="plinth-sub" style="display:block">${esc(sub)}</span>
          </span>
        </button>`;
    };

    const batchBarHtml = ui.batchMode ? `
      <div class="batch-bar">
        <div class="batch-info">已选择 <span class="mono">${pickedCount}</span> / ${totalOwned} 件配置</div>
        <div class="batch-acts">
          <button type="button" class="gbtn" data-batch-all>${allSelected ? '取消全选' : '全选'}</button>
          <button type="button" class="gbtn gbtn-brand" data-batch-copy ${pickedCount ? '' : 'disabled'}>复制到 ${other} 阵营</button>
          <button type="button" class="gbtn gbtn-danger" data-batch-del ${pickedCount ? '' : 'disabled'}>删除所选</button>
          <button type="button" class="gbtn" data-batch-toggle>完成</button>
        </div>
      </div>` : '';

    $('view').innerHTML = `
      ${unsyncedBannerHtml()}
      <div class="gal-hero">
        <div>
          <h1><span>${SIDE()}</span> 仓库</h1>
          <p>共 ${H.countLoadoutItems(sideData())} 件配置</p>
        </div>
        <div class="gal-hero-acts">
          ${totalOwned ? `<button type="button" class="gbtn ${ui.batchMode ? 'gbtn-brand' : ''}" data-batch-toggle>${ui.batchMode ? '退出批量管理' : '批量管理'}</button>` : ''}
          ${ui.batchMode ? '' : `<button type="button" class="gbtn" data-sync>一键复制到 ${other} 阵营</button>`}
          ${ui.batchMode ? '' : `<button type="button" class="gbtn gbtn-brand" data-goto-cat="weapons">+ 前往市场</button>`}
        </div>
      </div>

      ${batchBarHtml}

      <div class="plinth-strip">
        ${plinth(`${SIDE()} 探员`, lo.agent ? agentName(lo.agent.nameZh) : '默认探员', lo.agent ? agentFaction(lo.agent.nameZh) : '未配置', lo.agent && lo.agent.image, lo.agent && `agent:${lo.agent.id}`, 'agents', lo.agent ? pickKeyOf('agent', lo.agent.id) : '')}
        ${plinth('主战匕首', lo.knife ? lo.knife.skin.nameZh : '默认匕首', lo.knife ? lo.knife.skin.weaponNameZh : '未配置', lo.knife && lo.knife.skin.image, lo.knife && `skin:${lo.knife.skin.weaponDefindex}:${lo.knife.skin.paintId}`, 'knives', lo.knife ? pickKeyOf('skin', lo.knife.skin.weaponDefindex) : '')}
        ${plinth('主战手套', lo.glove ? lo.glove.skin.nameZh : '默认手套', lo.glove ? lo.glove.skin.weaponNameZh : '未配置', lo.glove && lo.glove.skin.image, lo.glove && `skin:${lo.glove.skin.weaponDefindex}:${lo.glove.skin.paintId}`, 'gloves', lo.glove ? pickKeyOf('skin', lo.glove.skin.weaponDefindex) : '')}
        ${plinth('MVP 音乐盒', lo.music ? cleanMusic(lo.music.nameZh) : '默认音乐', lo.music ? cleanMusic(lo.music.nameEn) : '未配置', lo.music && lo.music.image, lo.music && `music:${lo.music.id}`, 'music', lo.music ? pickKeyOf('music', lo.music.id) : '')}
        ${plinth('收藏胸章', lo.pin ? lo.pin.nameZh : '未佩戴胸章', lo.pin ? lo.pin.nameEn : '未配置', lo.pin && lo.pin.image, lo.pin && `pin:${lo.pin.id}`, 'pins', lo.pin ? pickKeyOf('pin', lo.pin.id) : '')}
      </div>

      <div class="sec-label">
        <span>武器皮肤（已配置 ${configuredWeapons} / ${allWeapons.length}）</span>
        <div class="sec-seg" role="tablist" aria-label="武器配置状态筛选">
          <button type="button" class="${ui.weaponFilter === 'all' ? 'is-on' : ''}" data-wf="all">全部 (${allWeapons.length})</button>
          <button type="button" class="${ui.weaponFilter === 'configured' ? 'is-on' : ''}" data-wf="configured">已配置 (${configuredWeapons})</button>
          <button type="button" class="${ui.weaponFilter === 'unconfigured' ? 'is-on' : ''}" data-wf="unconfigured">未配置 (${unconfiguredWeapons})</button>
        </div>
      </div>
      <div class="gal-grid">
        ${weaponCardsHtml || `<div style="grid-column:1/-1;padding:64px;text-align:center;border-radius:10px;background:var(--plinth);color:var(--ink-2)">${emptyWeaponMsg}</div>`}
      </div>`;
  }

  /* ==================== HALL VIEW ==================== */

  function renderHall() {
    const showWeapons = ['weapons', 'knives', 'gloves'].includes(ui.cat);
    const weapons = showWeapons ? weaponsFor(ui.cat, ui.cat === 'weapons' ? ui.sub : 'all') : [];
    const rList = [{ id: 'all', nameZh: '全部品质', color: '#18181B' }]
      .concat(Object.values(D().rarities).filter((r) => !['common'].includes(r.id)));

    $('view').innerHTML = `
      ${unsyncedBannerHtml()}
      <div class="gal-hero">
        <div><h1><span>${SIDE()}</span> 市场</h1></div>
      </div>

      <div class="gal-controls">
        <div class="search-row">
          <input class="search-pill" id="q" value="${esc(ui.q)}" placeholder="搜索中英文名称：巨龙传说 / Dragon Lore / 印花集 / 蝴蝶刀…" />
          ${weapons.length ? `<select class="gal-sel" id="wSel" style="height:48px;padding:0 18px"><option value="all">全部型号 (${weapons.length})</option>${weapons.map((w) => `<option value="${w.defindex}" ${String(ui.weapon) === String(w.defindex) ? 'selected' : ''}>${esc(w.nameZh)} (${esc(w.nameEn)})</option>`).join('')}</select>` : ''}
        </div>
        <div class="filter-pills">
          ${D().categories.map((c) => `<button type="button" class="fpill ${ui.cat === c.id ? 'is-on' : ''}" data-cat="${c.id}">${c.nameZh}</button>`).join('')}
          ${ui.cat === 'weapons' ? D().subcategories.map((s) => `<button type="button" class="fpill ${ui.sub === s.id ? 'sub-on' : ''}" data-sub="${s.id}">${s.nameZh}</button>`).join('') : ''}
        </div>
        <div class="filter-pills">
          ${rList.map((r) => {
            const on = r.id === 'all' ? ui.rarities.size === 0 : ui.rarities.has(r.id);
            return `<button type="button" class="fpill ${on ? 'sub-on' : ''}" style="height:32px;font-size:12px" data-rar="${r.id}">${r.id === 'all' ? '' : `<i style="width:8px;height:8px;border-radius:99px;background:${r.color}"></i>`}${r.nameZh}</button>`;
          }).join('')}
        </div>
      </div>

      <div class="sec-label"><span id="hallCount"></span></div>
      <div class="gal-grid" id="hallGrid"></div>
      <div class="gal-more" id="hallMore" hidden></div>`;

    renderHallGrid();
    $('q').addEventListener('input', (e) => { ui.q = e.target.value; ui.pageLimit = PAGE_SIZE; renderHallGrid(); });
    const ws = $('wSel');
    if (ws) ws.addEventListener('change', (e) => { ui.weapon = e.target.value; ui.pageLimit = PAGE_SIZE; renderHallGrid(); });
  }

  function renderHallGrid() {
    const list = filterList(catalogEntries(), {
      category: ui.cat,
      sub: ui.cat === 'weapons' ? ui.sub : 'all',
      weapon: ui.weapon,
      rarities: ui.rarities,
      q: ui.q,
    });
    const shown = list.slice(0, ui.pageLimit);
    $('hallCount').textContent = `共 ${list.length} 件`;
    $('hallGrid').innerHTML = shown.length
      ? shown.map((e) => artCard(e, false)).join('')
      : '<div style="grid-column:1/-1;padding:64px;text-align:center;border-radius:10px;background:var(--plinth);color:var(--ink-3)">未找到匹配项</div>';

    const moreEl = $('hallMore');
    if (list.length > shown.length) {
      moreEl.hidden = false;
      moreEl.innerHTML = `<button type="button" class="gbtn" data-load-more>加载更多（已显示 ${shown.length} / ${list.length}）</button>`;
    } else {
      moreEl.hidden = true;
      moreEl.innerHTML = '';
    }
  }

  /* ==================== VIEW EVENTS ==================== */

  $('view').addEventListener('click', async (e) => {
    const t = (s) => e.target.closest(s);
    let el;
    if ((el = t('[data-batch-toggle]'))) {
      ui.batchMode = !ui.batchMode;
      ui.picked.clear();
      return render();
    }
    if ((el = t('[data-pick]'))) {
      const pk = el.dataset.pick;
      if (ui.picked.has(pk)) ui.picked.delete(pk);
      else ui.picked.add(pk);
      return render();
    }
    if (t('[data-batch-all]')) {
      const allKeys = allOwnedPickKeys();
      const allSelected = allKeys.length > 0 && allKeys.every((k) => ui.picked.has(k));
      if (allSelected) ui.picked.clear();
      else allKeys.forEach((k) => ui.picked.add(k));
      return render();
    }
    if ((el = t('[data-batch-copy]'))) {
      const items = [...ui.picked].map(parsePickKey);
      if (!items.length) return;
      el.disabled = true;
      try {
        const res = await window.WPApi.batchCopy(state.currentPlayer.steamid, state.side, items);
        state.loadout = res.loadout;
        window.WPCore.mergeExtras(res.extras);
        ui.batchMode = false;
        ui.picked.clear();
        const { copied, skipped, to } = res.result;
        const msg = skipped > 0
          ? `已复制 ${copied} 件配置到 ${to.toUpperCase()} 阵营（跳过 ${skipped} 件阵营专属项）`
          : `已复制 ${copied} 件配置到 ${to.toUpperCase()} 阵营`;
        toast(msg, true);
        render();
      } catch (err) {
        toast(err.message, false);
        el.disabled = false;
      }
      return;
    }
    if ((el = t('[data-batch-del]'))) {
      const items = [...ui.picked].map(parsePickKey);
      if (!items.length) return;
      if (!window.confirm(`确定要从 ${SIDE()} 阵营删除选中的 ${items.length} 件配置并还原默认吗？`)) return;
      el.disabled = true;
      try {
        const res = await window.WPApi.batchDelete(state.currentPlayer.steamid, state.side, items);
        state.loadout = res.loadout;
        window.WPCore.mergeExtras(res.extras);
        ui.batchMode = false;
        ui.picked.clear();
        toast(`已删除 ${res.result.deleted} 件配置并还原默认`, true);
        render();
      } catch (err) {
        toast(err.message, false);
        el.disabled = false;
      }
      return;
    }
    if ((el = t('[data-wf]'))) { ui.weaponFilter = el.dataset.wf; return render(); }
    if ((el = t('[data-open]'))) return openLb(el.dataset.open);
    if ((el = t('[data-goto-weapon]'))) return setView('hall', { cat: 'weapons', sub: el.dataset.gotoSub || 'all', weapon: String(el.dataset.gotoWeapon), q: '', rarities: new Set() });
    if ((el = t('[data-goto-cat]'))) return setView('hall', { cat: el.dataset.gotoCat, sub: 'all', weapon: 'all', q: '', rarities: new Set() });
    if ((el = t('[data-load-more]'))) { ui.pageLimit += PAGE_SIZE; return renderHallGrid(); }
    if ((el = t('[data-sync]'))) {
      el.disabled = true;
      try {
        const res = await window.WPApi.syncSide(state.currentPlayer.steamid, state.side);
        state.loadout = res.loadout;
        window.WPCore.mergeExtras(res.extras);
        toast(`已复制 ${res.result.count} 件配置到 ${res.result.to.toUpperCase()} 阵营`, true);
        render();
      } catch (err) {
        toast(err.message, false);
        el.disabled = false;
      }
      return;
    }
    if ((el = t('[data-cat]'))) { ui.cat = el.dataset.cat; ui.sub = 'all'; ui.weapon = 'all'; ui.pageLimit = PAGE_SIZE; return render(); }
    if ((el = t('[data-sub]'))) { ui.sub = el.dataset.sub; ui.weapon = 'all'; ui.pageLimit = PAGE_SIZE; return render(); }
    if ((el = t('[data-rar]'))) {
      const id = el.dataset.rar;
      if (id === 'all') ui.rarities.clear();
      else if (ui.rarities.has(id)) ui.rarities.delete(id);
      else ui.rarities.add(id);
      ui.pageLimit = PAGE_SIZE;
      return render();
    }
  });

  /* ==================== LIGHTBOX MODAL ==================== */

  let lb = null;

  function findItem(kind, id) {
    if (kind === 'agent') return H.findAgent(id);
    if (kind === 'music') return H.findMusic(id);
    if (kind === 'pin') return H.findPin(id);
    return null;
  }

  function openLb(key) {
    const i = key.indexOf(':');
    const kind = key.slice(0, i);
    const rest = key.slice(i + 1);
    if (kind === 'skin') {
      const [wid, pid] = rest.split(':').map(Number);
      const skin = H.findSkin(wid, pid);
      if (!skin) return;
      const es = editState(skin);
      lb = { kind, item: skin, cfg: es.cfg, isEq: es.isEq };
    } else {
      const item = findItem(kind, rest);
      if (!item) return;
      lb = { kind, item, isEq: isEquipped(kind, item) };
    }
    renderLb();
  }

  function closeLb() {
    lb = null;
    $('lbMask').hidden = true;
    $('lbMask').innerHTML = '';
    document.body.style.overflow = '';
  }

  function renderLb() {
    const { kind, item, isEq } = lb;
    const r = rarityOf(item);
    const d = displayOf(kind, item);
    const both = kind === 'skin' ? item.side === 'both' : kind !== 'agent';
    $('lbMask').hidden = false;
    document.body.style.overflow = 'hidden';

    $('lbMask').innerHTML = `
      <div class="lb-card" style="--r:${r.color};--rbg:${r.bg}">
        <div class="lb-split">
          <section class="lb-left">
            <div class="lb-top-row">
              <span class="lb-rar-badge">${esc(r.nameZh)} · ${esc(r.nameEn)}</span>
              <span class="lb-rar-badge" style="color:var(--ink)">${SIDE()} 阵营</span>
            </div>
            <div class="lb-art"><img src="${esc(item.image)}" alt="" /></div>
            <div class="lb-meta">
              <div style="font-size:12px;font-weight:700;color:var(--ink-2)">${esc(d.sub)} · ${esc(d.subEn)}</div>
              <h2>${esc(d.title)}</h2>
              <p>${esc(d.titleEn)}</p>
              <div class="lb-chips" id="lbChips"></div>
            </div>
          </section>
          <aside class="lb-right">
            <div class="lb-rhead">
              <strong style="font-size:16px">参数配置</strong>
              <button type="button" class="gbtn" style="height:34px;padding:0 12px" data-x>✕ 关闭</button>
            </div>
            <div class="lb-rscroll" id="lbEditor"></div>
            <footer class="lb-rfoot">
              ${both ? '<label><input type="checkbox" id="lbBoth" /> 同时应用到 CT 与 T 双阵营</label>' : ''}
              <div class="lb-rfoot-row">
                ${isEq ? `<button type="button" class="gbtn gbtn-danger" data-del>${kind === 'skin' ? '删除' : '卸下'}</button>` : ''}
                <button type="button" class="gbtn gbtn-brand" data-save>${kind === 'skin' ? (isEq ? '保存参数' : '保存并装备') : (isEq ? '当前已佩戴' : '立即佩戴')}</button>
              </div>
            </footer>
          </aside>
        </div>
      </div>`;

    if (kind === 'skin') {
      mountEditor($('lbEditor'), { skin: item, cfg: lb.cfg, onChange: updateLbChips });
    } else {
      $('lbEditor').innerHTML = `<div style="padding:18px;border-radius:8px;background:var(--plinth);color:var(--ink-2);line-height:1.6">${kind === 'agent'
        ? `探员按阵营独立展示，保存后将佩戴至 <b>${SIDE()}</b> 阵营。`
        : '勾选下方选项即可同时应用到 CT 与 T 双阵营。'}</div>`;
      $('lbChips').innerHTML = isEq ? `<span class="lchip" style="background:var(--brand);color:#fff">✓ ${SIDE()} 已装备</span>` : '';
    }
  }

  function updateLbChips(cfg) {
    const el = $('lbChips');
    if (!el) return;
    const t = H.getWearTier(cfg.wear);
    const sts = cfg.stickers.filter((s) => s && s.id).map((s) => H.findSticker(s.id) || { nameZh: `#${s.id}`, image: `/media/stickers/${s.id}.png` });
    const kc = cfg.keychain && cfg.keychain.id
      ? (H.findKeychain(cfg.keychain.id) || { nameZh: `#${cfg.keychain.id}`, image: `/media/keychains/${cfg.keychain.id}.png` })
      : null;
    el.innerHTML = `
      <span class="lchip" style="color:${t.color}">${t.zh} <span class="mono">${Number(cfg.wear).toFixed(5)}</span></span>
      <span class="lchip mono">#${cfg.seed}</span>
      ${cfg.stattrak ? `<span class="lchip" style="color:#C2410C">StatTrak™ ${cfg.stattrakCount}</span>` : ''}
      ${cfg.nametag ? `<span class="lchip">“${esc(cfg.nametag)}”</span>` : ''}
      ${sts.map((s) => `<img class="lchip-img" src="${esc(s.image)}" title="${esc(s.nameZh)}" alt="" />`).join('')}
      ${kc ? `<img class="lchip-img" src="${esc(kc.image)}" title="${esc(kc.nameZh)}" alt="" style="outline:2px solid var(--brand)" />` : ''}`;
  }

  $('lbMask').addEventListener('click', async (e) => {
    if (!lb) return;
    if (e.target === $('lbMask') || e.target.closest('[data-x]')) return closeLb();

    const both = $('lbBoth') ? $('lbBoth').checked : false;
    const saveBtn = e.target.closest('[data-save]');
    const delBtn = e.target.closest('[data-del]');
    const sid = state.currentPlayer.steamid;

    if (saveBtn) {
      saveBtn.disabled = true;
      try {
        const name = displayOf(lb.kind, lb.item).title;
        let res;
        if (lb.kind === 'skin') res = await window.WPApi.saveSkin(sid, state.side, lb.cfg, both);
        else if (lb.kind === 'agent') res = await window.WPApi.saveAgent(sid, state.side, lb.item.id);
        else if (lb.kind === 'music') res = await window.WPApi.saveMusic(sid, state.side, lb.item.id, both);
        else if (lb.kind === 'pin') res = await window.WPApi.savePin(sid, state.side, lb.item.id, both);
        state.loadout = res.loadout;
        window.WPCore.mergeExtras(res.extras);
        closeLb();
        toast(`已保存「${name}」`, true);
        render();
      } catch (err) {
        toast(err.message, false);
        saveBtn.disabled = false;
      }
      return;
    }

    if (delBtn) {
      delBtn.disabled = true;
      try {
        let res;
        if (lb.kind === 'skin') res = await window.WPApi.deleteSkin(sid, state.side, lb.item.weaponDefindex);
        else if (lb.kind === 'agent') res = await window.WPApi.saveAgent(sid, state.side, '');
        else if (lb.kind === 'music') res = await window.WPApi.saveMusic(sid, state.side, 0, false);
        else if (lb.kind === 'pin') res = await window.WPApi.savePin(sid, state.side, 0, false);
        state.loadout = res.loadout;
        window.WPCore.mergeExtras(res.extras);
        closeLb();
        toast('已删除并还原默认', true);
        render();
      } catch (err) {
        toast(err.message, false);
        delBtn.disabled = false;
      }
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (!$('pwMask').hidden) { closePwModal(); return; }
      if (lb && !document.querySelector('.wp-picker')) closeLb();
    }
  });

  function render() {
    if (!state.currentPlayer) return;
    if (ui.view === 'showcase') renderShowcase(); else renderHall();
  }

  /* ==================== INIT ==================== */
  (async function init() {
    try {
      const sess = await window.WPApi.adminSession();
      if (sess && sess.authenticated) {
        await window.WPAdmin.open();
        return;
      }
    } catch (_) {}

    try {
      const pSess = await window.WPApi.playerSession();
      if (pSess && pSess.authenticated && pSess.player) {
        await enterPlayerApp(pSess.player);
        return;
      }
    } catch (_) {}

    loadPlayers();
  })();
})();
