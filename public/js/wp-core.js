(function (g) {
  'use strict';

  const DEFAULT_RARITIES = {
    common: { id: 'common', nameZh: '默认', nameEn: 'Base', color: '#64748B', bg: '#F1F5F9' },
    consumer: { id: 'consumer', nameZh: '消费级', nameEn: 'Consumer', color: '#64748B', bg: '#F1F5F9' },
    industrial: { id: 'industrial', nameZh: '工业级', nameEn: 'Industrial', color: '#0284C7', bg: '#E0F2FE' },
    milspec: { id: 'milspec', nameZh: '军规级', nameEn: 'Mil-Spec', color: '#2563EB', bg: '#DBEAFE' },
    restricted: { id: 'restricted', nameZh: '受限', nameEn: 'Restricted', color: '#7C3AED', bg: '#EDE9FE' },
    classified: { id: 'classified', nameZh: '保密', nameEn: 'Classified', color: '#DB2777', bg: '#FCE7F3' },
    covert: { id: 'covert', nameZh: '隐秘', nameEn: 'Covert', color: '#DC2626', bg: '#FEE2E2' },
    contraband: { id: 'contraband', nameZh: '违禁', nameEn: 'Contraband', color: '#D97706', bg: '#FEF3C7' },
  };

  const DEFAULT_WEAR_TIERS = [
    { code: 'FN', zh: '崭新出厂', en: 'Factory New', min: 0.0, max: 0.07, preset: 0.01, color: '#059669' },
    { code: 'MW', zh: '略有磨损', en: 'Minimal Wear', min: 0.07, max: 0.15, preset: 0.08, color: '#0284C7' },
    { code: 'FT', zh: '久经沙场', en: 'Field-Tested', min: 0.15, max: 0.38, preset: 0.18, color: '#D97706' },
    { code: 'WW', zh: '破损不堪', en: 'Well-Worn', min: 0.38, max: 0.45, preset: 0.40, color: '#EA580C' },
    { code: 'BS', zh: '战痕累累', en: 'Battle-Scarred', min: 0.45, max: 1.0, preset: 0.55, color: '#DC2626' },
  ];

  const state = {
    catalog: {
      synced: false,
      meta: null,
      categories: [],
      subcategories: [],
      rarities: DEFAULT_RARITIES,
      wearTiers: DEFAULT_WEAR_TIERS,
      weapons: [],
      skins: [],
      agents: [],
      music: [],
      pins: [],
    },
    maps: {
      skins: new Map(),
      weapons: new Map(),
      agents: new Map(),
      music: new Map(),
      pins: new Map(),
      stickers: new Map(),
      keychains: new Map(),
    },
  };

  function setCatalog(cat) {
    state.catalog = Object.assign({
      synced: false,
      meta: null,
      categories: [],
      subcategories: [],
      rarities: DEFAULT_RARITIES,
      wearTiers: DEFAULT_WEAR_TIERS,
      weapons: [],
      skins: [],
      agents: [],
      music: [],
      pins: [],
    }, cat || {});

    state.maps.skins = new Map(state.catalog.skins.map((s) => [`${s.weaponDefindex}:${s.paintId}`, s]));
    state.maps.weapons = new Map(state.catalog.weapons.map((w) => [Number(w.defindex), w]));
    state.maps.agents = new Map(state.catalog.agents.map((a) => [a.id, a]));
    state.maps.music = new Map(state.catalog.music.map((m) => [Number(m.id), m]));
    state.maps.pins = new Map(state.catalog.pins.map((p) => [Number(p.id), p]));
  }

  function mergeExtras(extras) {
    if (!extras) return;
    if (extras.stickers) {
      Object.values(extras.stickers).forEach((s) => state.maps.stickers.set(Number(s.id), s));
    }
    if (extras.keychains) {
      Object.values(extras.keychains).forEach((k) => state.maps.keychains.set(Number(k.id), k));
    }
  }

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const rarityOf = (item) => state.catalog.rarities[(item && item.rarity) || 'milspec'] || DEFAULT_RARITIES.milspec;
  const cleanMusic = (s) => String(s || '')
    .replace(/^StatTrak™\s*音乐盒\s*\|\s*/, '').replace(/^音乐盒\s*\|\s*/, '')
    .replace(/^StatTrak™\s*Music Kit\s*\|\s*/, '').replace(/^Music Kit\s*\|\s*/, '');
  const agentName = (s) => String(s || '').split(/\s*\|\s*/)[0];
  const agentFaction = (s) => String(s || '').split(/\s*\|\s*/)[1] || '';

  function displayOf(kind, item) {
    if (kind === 'skin') return { title: item.nameZh, titleEn: item.nameEn, sub: item.weaponNameZh, subEn: item.weaponNameEn };
    if (kind === 'agent') return { title: agentName(item.nameZh), titleEn: agentName(item.nameEn), sub: agentFaction(item.nameZh) || '探员', subEn: agentFaction(item.nameEn) || 'Agent' };
    if (kind === 'music') return { title: cleanMusic(item.nameZh), titleEn: cleanMusic(item.nameEn), sub: '音乐盒', subEn: 'Music Kit' };
    return { title: item.nameZh, titleEn: item.nameEn, sub: '胸章', subEn: 'Pin' };
  }

  function getWearTier(wear) {
    const tiers = state.catalog.wearTiers || DEFAULT_WEAR_TIERS;
    const v = Number(wear) || 0;
    for (const t of tiers) {
      if (v < t.max || t.code === 'BS') return t;
    }
    return tiers[0];
  }

  const emptyStickers = () => [0, 1, 2, 3, 4].map(() => ({ id: 0, schema: 0, x: 0, y: 0, wear: 0, scale: 1, rotation: 0 }));
  const emptyKeychain = () => ({ id: 0, x: 0, y: 0, z: 0, seed: 0 });
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const sideAllowsWeapon = (side, weaponSide) => !weaponSide || weaponSide === 'both' || weaponSide === side;

  function matchesQuery(item, q) {
    if (!q) return true;
    const kw = q.trim().toLowerCase();
    if (!kw) return true;
    const hay = [
      item.nameZh, item.nameEn, item.weaponNameZh, item.weaponNameEn,
      String(item.paintId || ''), String(item.id || ''),
    ].filter(Boolean).join(' ').toLowerCase();
    return hay.includes(kw);
  }

  function countLoadoutItems(sideData) {
    if (!sideData) return 0;
    let c = Object.keys(sideData.skins || {}).length;
    if (sideData.agentId) c++;
    if (sideData.musicId) c++;
    if (sideData.pinId) c++;
    return c;
  }

  const H = {
    getWearTier,
    emptyStickers,
    emptyKeychain,
    clone,
    sideAllowsWeapon,
    matchesQuery,
    countLoadoutItems,
    findSkin: (defindex, paintId) => state.maps.skins.get(`${Number(defindex)}:${Number(paintId)}`) || null,
    findWeapon: (defindex) => state.maps.weapons.get(Number(defindex)) || null,
    findAgent: (id) => state.maps.agents.get(id) || null,
    findMusic: (id) => state.maps.music.get(Number(id)) || null,
    findPin: (id) => state.maps.pins.get(Number(id)) || null,
    findSticker: (id) => state.maps.stickers.get(Number(id)) || null,
    findKeychain: (id) => state.maps.keychains.get(Number(id)) || null,
  };

  /* ============================== TOAST ============================== */
  let toastEl = null;
  let toastTimer = null;
  function toast(msg, withWp) {
    if (!toastEl) {
      toastEl = document.createElement('div');
      toastEl.className = 'wp-toast';
      document.body.appendChild(toastEl);
      toastEl.addEventListener('click', (e) => { if (e.target.closest('[data-wp-copy]')) copyWp(); });
    }
    toastEl.innerHTML = `<span class="wp-toast-dot"></span><span>${esc(msg)}</span>${withWp ? '<button type="button" class="wp-toast-btn" data-wp-copy>复制 !wp</button>' : ''}`;
    toastEl.classList.add('is-show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('is-show'), 3600);
  }

  function copyWp() {
    const done = () => toast('已复制 !wp，在游戏聊天框发送即可刷新皮肤', false);
    function fallback() {
      const ta = document.createElement('textarea');
      ta.value = '!wp';
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); } catch (_) {}
      ta.remove();
      done();
    }
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText('!wp').then(done, fallback);
        return;
      }
    } catch (_) {}
    fallback();
  }

  /* ============================== ASYNC PICKER ============================== */
  function openPicker(mode, onPick) {
    const el = document.createElement('div');
    el.className = 'wp-picker';
    el.innerHTML = `
      <div class="wp-picker-card" role="dialog" aria-modal="true">
        <div class="wp-picker-head">
          <div>
            <div class="wp-picker-kicker">${mode === 'sticker' ? 'STICKERS' : 'CHARMS'}</div>
            <div class="wp-picker-title">${mode === 'sticker' ? '选择贴纸' : '选择挂件'}</div>
          </div>
          <button type="button" class="wp-picker-x" data-x aria-label="关闭">✕</button>
        </div>
        <div class="wp-picker-search">
          <input type="text" placeholder="搜索中文 / English 名称或 ID…" />
          <span class="wp-picker-meta" data-meta></span>
        </div>
        <div class="wp-picker-grid"></div>
      </div>`;
    document.body.appendChild(el);

    const grid = el.querySelector('.wp-picker-grid');
    const input = el.querySelector('input');
    const metaEl = el.querySelector('[data-meta]');
    let currentQ = '';
    let currentOffset = 0;
    let total = 0;
    let reqSeq = 0;
    let debounceTimer = null;

    function tileHtml(x) {
      const r = rarityOf(x);
      return `<button type="button" class="wp-picker-tile" data-id="${x.id}" style="--r:${r.color};--rbg:${r.bg}">
        <span class="wp-picker-img"><img src="${esc(x.image)}" alt="" loading="lazy" /></span>
        <span class="wp-picker-name">${esc(x.nameZh)}</span>
        <span class="wp-picker-en">${esc(x.nameEn)}</span>
      </button>`;
    }

    async function load(q, append) {
      const seq = ++reqSeq;
      const offset = append ? currentOffset : 0;
      if (!append) {
        grid.innerHTML = '<div class="wp-picker-empty">加载中…</div>';
      }
      try {
        const res = mode === 'sticker'
          ? await g.WPApi.searchStickers(q, 80, offset)
          : await g.WPApi.searchKeychains(q, 80, offset);
        if (seq !== reqSeq) return;

        total = res.total || 0;
        const items = res.items || [];
        items.forEach((it) => {
          if (mode === 'sticker') state.maps.stickers.set(Number(it.id), it);
          else state.maps.keychains.set(Number(it.id), it);
        });

        currentOffset = offset + items.length;
        metaEl.textContent = `共 ${total} 项`;

        const moreBtn = currentOffset < total
          ? `<div class="wp-picker-more"><button type="button" class="gbtn" data-more style="height:36px">加载更多（已显示 ${currentOffset}/${total}）</button></div>`
          : '';

        if (!append) {
          grid.innerHTML = items.length ? items.map(tileHtml).join('') + moreBtn : '<div class="wp-picker-empty">没有匹配的结果</div>';
        } else {
          const oldMore = grid.querySelector('.wp-picker-more');
          if (oldMore) oldMore.remove();
          grid.insertAdjacentHTML('beforeend', items.map(tileHtml).join('') + moreBtn);
        }
      } catch (err) {
        if (seq !== reqSeq) return;
        grid.innerHTML = `<div class="wp-picker-empty">加载失败：${esc(err.message)}</div>`;
      }
    }

    load('', false);
    const close = () => el.remove();

    input.addEventListener('input', () => {
      currentQ = input.value;
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => load(currentQ, false), 180);
    });

    el.addEventListener('click', (e) => {
      if (e.target === el || e.target.closest('[data-x]')) { close(); return; }
      if (e.target.closest('[data-more]')) { load(currentQ, true); return; }
      const t = e.target.closest('[data-id]');
      if (t) { onPick(Number(t.dataset.id)); close(); }
    });
    setTimeout(() => input.focus(), 30);
  }

  /* ============================== EDITOR ============================== */
  function mountEditor(root, opts) {
    const skin = opts.skin;
    const cfg = opts.cfg;
    const ui = { slot: -1, adv: false, kcAdv: false };
    const isWeapon = skin.category === 'weapons';
    const isGlove = skin.category === 'gloves';
    const host = document.createElement('div');
    host.className = 'ed';
    root.innerHTML = '';
    root.appendChild(host);

    const notify = () => { if (opts.onChange) opts.onChange(cfg); };
    const clampWear = (v) => Number(Math.min(Math.max(Number(v) || 0, skin.minFloat), skin.maxFloat).toFixed(6));
    const emptySticker = () => ({ id: 0, schema: 0, x: 0, y: 0, wear: 0, scale: 1, rotation: 0 });
    let n = 0;
    const no = () => String(++n).padStart(2, '0');

    function presetValue(t) {
      const lo = Math.max(t.min, skin.minFloat);
      const hi = Math.min(t.max, skin.maxFloat) - 0.0001;
      return Number(Math.min(Math.max(t.preset, lo), hi).toFixed(6));
    }

    function wearHtml() {
      const tiers = state.catalog.wearTiers || DEFAULT_WEAR_TIERS;
      const t = getWearTier(cfg.wear);
      const segs = tiers.map((x) => `<i style="width:${((x.max - x.min) * 100).toFixed(2)}%;background:${x.color}"></i>`).join('');
      const lo = skin.minFloat * 100;
      const hi = skin.maxFloat * 100;
      const marks = [0, 0.07, 0.15, 0.38, 0.45, 1].map((v) => `<span style="left:${v * 100}%">${v.toFixed(2)}</span>`).join('');
      return `
        <section class="ed-sec">
          <div class="ed-head"><span class="ed-no">${no()}</span><span class="ed-title">磨损度 Float</span><span class="ed-aside" data-tier style="color:${t.color}">${t.zh} · ${t.code}</span></div>
          <div class="ed-wear"><div class="ed-wearbar">${segs}</div><span class="ed-wearrange" style="left:${lo}%;width:${(hi - lo).toFixed(2)}%"></span><b class="ed-wearpin" style="left:${(cfg.wear * 100).toFixed(3)}%"></b></div>
          <div class="ed-wearscale">${marks}</div>
          <div class="ed-row">
            <input class="ed-input ed-mono" type="number" step="0.0001" min="${skin.minFloat}" max="${skin.maxFloat}" value="${cfg.wear}" data-f="wear-n" />
            <input class="ed-range" type="range" step="0.0001" min="${skin.minFloat}" max="${skin.maxFloat}" value="${cfg.wear}" data-f="wear-r" />
          </div>
          <div class="ed-presets">${tiers.map((x) => {
            const dis = x.max <= skin.minFloat || x.min >= skin.maxFloat;
            return `<button type="button" class="ed-preset ${t.code === x.code ? 'is-on' : ''}" data-preset="${x.code}" ${dis ? 'disabled' : ''}><b>${x.code}</b><span>${x.zh}</span></button>`;
          }).join('')}</div>
          <div class="ed-hint">此皮肤可用磨损范围 ${skin.minFloat.toFixed(2)} – ${skin.maxFloat.toFixed(2)}</div>
        </section>`;
    }

    function patternHtml() {
      return `
        <section class="ed-sec">
          <div class="ed-head"><span class="ed-no">${no()}</span><span class="ed-title">${isGlove ? '图案模板 Pattern' : '模板 · 命名牌 · 计数器'}</span></div>
          <div class="ed-row2">
            <div class="ed-field">
              <span class="ed-label">图案模板 Seed（0–1000）</span>
              <div class="ed-inline"><input class="ed-input ed-mono" type="number" min="0" max="1000" value="${cfg.seed}" data-f="seed" /><button type="button" class="ed-btn" data-act="seed-rand">随机</button></div>
            </div>
            ${isGlove ? '' : `
            <div class="ed-field">
              <span class="ed-label">命名牌 Name Tag</span>
              <input class="ed-input" type="text" maxlength="32" value="${esc(cfg.nametag)}" data-f="nametag" placeholder="不使用命名牌" />
            </div>`}
          </div>
          ${isGlove ? '' : `
          <div class="ed-switch">
            <div><div class="ed-switch-title">StatTrak™ 计数器</div><div class="ed-hint">在武器上记录并显示击杀数</div></div>
            <div class="ed-inline">
              <input class="ed-input ed-mono sm" style="width:96px" type="number" min="0" value="${cfg.stattrakCount}" data-f="st-count" ${cfg.stattrak ? '' : 'disabled'} />
              <button type="button" class="ed-toggle ${cfg.stattrak ? 'is-on' : ''}" data-act="st-toggle" aria-label="StatTrak 开关"></button>
            </div>
          </div>`}
        </section>`;
    }

    function stickerHtml() {
      const filled = cfg.stickers.filter((s) => s && s.id > 0).length;
      const slots = [0, 1, 2, 3, 4].map((i) => {
        const st = cfg.stickers[i];
        const so = st && st.id ? H.findSticker(st.id) : null;
        return `<button type="button" class="ed-slot ${st && st.id ? 'is-filled' : ''} ${ui.slot === i ? 'is-active' : ''}" data-slot="${i}" title="${so ? esc(so.nameZh) : (st && st.id ? `#${st.id}` : '添加贴纸')}">
          <span class="ed-slot-no">${i + 1}</span>
          ${so ? `<img src="${esc(so.image)}" alt="" />` : (st && st.id ? `<span class="ed-mono" style="font-size:11px">#${st.id}</span>` : '<span class="ed-slot-plus">+</span>')}
        </button>`;
      }).join('');

      let detail = '<div class="ed-hint">点击空槽位添加贴纸；点击已贴的贴纸可调整刮痕、位置与旋转。</div>';
      const st = ui.slot >= 0 ? cfg.stickers[ui.slot] : null;
      if (st && st.id) {
        const so = H.findSticker(st.id) || { id: st.id, nameZh: `贴纸 #${st.id}`, nameEn: `Sticker #${st.id}`, image: `/media/stickers/${st.id}.png` };
        detail = `
          <div class="ed-detail">
            <div class="ed-detail-top">
              <span class="ed-detail-img"><img src="${esc(so.image)}" alt="" /></span>
              <div class="ed-detail-meta"><div class="ed-detail-name">${esc(so.nameZh)}</div><div class="ed-hint">槽位 ${ui.slot + 1} · ${esc(so.nameEn)}</div></div>
              <div class="ed-inline"><button type="button" class="ed-btn sm" data-act="st-quad-cur" title="将此贴纸填满 1–4 号槽">四连</button><button type="button" class="ed-btn sm" data-act="st-change">更换</button><button type="button" class="ed-btn sm danger" data-act="st-remove">移除</button></div>
            </div>
            <div class="ed-row"><span class="ed-label">刮痕 <b class="ed-mono" data-stwear>${Number(st.wear).toFixed(2)}</b></span><input class="ed-range" type="range" min="0" max="1" step="0.01" value="${st.wear}" data-f="st-wear" /></div>
            <button type="button" class="ed-fold" data-act="st-adv">高级参数：位置 / 缩放 / 旋转<span>${ui.adv ? '收起 ▲' : '展开 ▼'}</span></button>
            ${ui.adv ? `<div class="ed-adv">${[['x', 'X 偏移', 0.01], ['y', 'Y 偏移', 0.01], ['scale', '缩放', 0.05], ['rotation', '旋转 °', 1]].map(([k, l, s]) =>
              `<div class="ed-field"><span class="ed-label">${l}</span><input class="ed-input ed-mono sm" type="number" step="${s}" value="${st[k]}" data-stadv="${k}" /></div>`).join('')}</div>` : ''}
          </div>`;
      }
      return `
        <section class="ed-sec">
          <div class="ed-head">
            <span class="ed-no">${no()}</span>
            <span class="ed-title">贴纸 Stickers</span>
            <span class="ed-muted" style="font-size:12px;font-weight:700">${filled} / 5</span>
            <span class="ed-aside ed-inline">
              <button type="button" class="ed-btn sm" data-act="st-quad" title="选择一张贴纸并一键填满 1–4 号槽">一键四连</button>
              ${filled > 0 ? '<button type="button" class="ed-btn sm danger" data-act="st-clear-all">一键清空</button>' : ''}
            </span>
          </div>
          <div class="ed-slots">${slots}</div>
          ${detail}
        </section>`;
    }

    function charmHtml() {
      const kc = cfg.keychain;
      const ko = kc && kc.id ? (H.findKeychain(kc.id) || { id: kc.id, nameZh: `挂件 #${kc.id}`, nameEn: `Charm #${kc.id}`, image: `/media/keychains/${kc.id}.png` }) : null;
      const body = ko ? `
        <div class="ed-detail">
          <div class="ed-detail-top">
            <span class="ed-detail-img"><img src="${esc(ko.image)}" alt="" /></span>
            <div class="ed-detail-meta"><div class="ed-detail-name">${esc(ko.nameZh)}</div><div class="ed-hint">${esc(ko.nameEn)}</div></div>
            <div class="ed-inline"><button type="button" class="ed-btn sm" data-act="kc-pick">更换</button><button type="button" class="ed-btn sm danger" data-act="kc-remove">移除</button></div>
          </div>
          <div class="ed-row"><span class="ed-label">挂件模板 Seed</span><input class="ed-input ed-mono sm" type="number" min="0" value="${kc.seed}" data-f="kc-seed" /></div>
          <button type="button" class="ed-fold" data-act="kc-adv">高级参数：挂点坐标 X / Y / Z<span>${ui.kcAdv ? '收起 ▲' : '展开 ▼'}</span></button>
          ${ui.kcAdv ? `<div class="ed-adv three">${['x', 'y', 'z'].map((k) =>
            `<div class="ed-field"><span class="ed-label">${k.toUpperCase()}</span><input class="ed-input ed-mono sm" type="number" step="0.01" value="${kc[k]}" data-kcadv="${k}" /></div>`).join('')}</div>` : ''}
        </div>` : '<button type="button" class="ed-addcharm" data-act="kc-pick"><span class="ed-slot-plus">+</span><span>添加挂件</span></button>';
      return `
        <section class="ed-sec">
          <div class="ed-head"><span class="ed-no">${no()}</span><span class="ed-title">挂件 Charm</span></div>
          ${body}
        </section>`;
    }

    function render() {
      n = 0;
      host.innerHTML = wearHtml() + patternHtml() + (isWeapon ? stickerHtml() + charmHtml() : '');
      notify();
    }

    function updateWearUI() {
      const t = getWearTier(cfg.wear);
      const num = host.querySelector('[data-f="wear-n"]');
      if (num && document.activeElement !== num) num.value = cfg.wear;
      const pin = host.querySelector('.ed-wearpin');
      if (pin) pin.style.left = (cfg.wear * 100).toFixed(3) + '%';
      const tier = host.querySelector('[data-tier]');
      if (tier) { tier.textContent = `${t.zh} · ${t.code}`; tier.style.color = t.color; }
      host.querySelectorAll('[data-preset]').forEach((b) => b.classList.toggle('is-on', b.dataset.preset === t.code));
    }

    const pickSticker = (i) => openPicker('sticker', (id) => {
      const prev = cfg.stickers[i] && cfg.stickers[i].id ? cfg.stickers[i] : emptySticker();
      cfg.stickers[i] = Object.assign({}, prev, { id });
      ui.slot = i;
      render();
    });

    host.addEventListener('click', (e) => {
      const preset = e.target.closest('[data-preset]');
      if (preset && !preset.disabled) {
        const tiers = state.catalog.wearTiers || DEFAULT_WEAR_TIERS;
        const t = tiers.find((x) => x.code === preset.dataset.preset);
        cfg.wear = presetValue(t);
        render();
        return;
      }
      const slot = e.target.closest('[data-slot]');
      if (slot) {
        const i = Number(slot.dataset.slot);
        if (cfg.stickers[i] && cfg.stickers[i].id) { ui.slot = ui.slot === i ? -1 : i; ui.adv = false; render(); }
        else pickSticker(i);
        return;
      }
      const act = e.target.closest('[data-act]');
      if (!act) return;
      switch (act.dataset.act) {
        case 'seed-rand': cfg.seed = Math.floor(Math.random() * 1001); render(); break;
        case 'st-toggle': cfg.stattrak = !cfg.stattrak; render(); break;
        case 'st-change': pickSticker(ui.slot); break;
        case 'st-remove': cfg.stickers[ui.slot] = emptySticker(); ui.slot = -1; render(); break;
        case 'st-quad-cur': {
          const cur = ui.slot >= 0 ? cfg.stickers[ui.slot] : null;
          if (cur && cur.id) {
            for (let i = 0; i < 4; i++) {
              cfg.stickers[i] = { id: cur.id, schema: cur.schema || 0, x: 0, y: 0, wear: cur.wear || 0, scale: cur.scale || 1, rotation: 0 };
            }
            render();
          }
          break;
        }
        case 'st-quad':
          openPicker('sticker', (id) => {
            for (let i = 0; i < 4; i++) {
              cfg.stickers[i] = Object.assign(emptySticker(), { id });
            }
            ui.slot = 0;
            ui.adv = false;
            render();
          });
          break;
        case 'st-clear-all':
          cfg.stickers = emptyStickers();
          ui.slot = -1;
          ui.adv = false;
          render();
          break;
        case 'st-adv': ui.adv = !ui.adv; render(); break;
        case 'kc-pick': openPicker('keychain', (id) => { cfg.keychain = Object.assign({ x: 0, y: 0, z: 0, seed: 0 }, cfg.keychain, { id }); render(); }); break;
        case 'kc-remove': cfg.keychain = emptyKeychain(); ui.kcAdv = false; render(); break;
        case 'kc-adv': ui.kcAdv = !ui.kcAdv; render(); break;
        default: break;
      }
    });

    host.addEventListener('input', (e) => {
      const el = e.target;
      const f = el.dataset.f;
      if (f === 'wear-r') { cfg.wear = clampWear(el.value); updateWearUI(); notify(); }
      else if (f === 'seed') { cfg.seed = Math.max(0, Math.min(1000, Math.round(Number(el.value) || 0))); notify(); }
      else if (f === 'nametag') { cfg.nametag = el.value; notify(); }
      else if (f === 'st-count') { cfg.stattrakCount = Math.max(0, Math.round(Number(el.value) || 0)); notify(); }
      else if (f === 'st-wear' && ui.slot >= 0) {
        cfg.stickers[ui.slot].wear = Number(el.value);
        const lbl = host.querySelector('[data-stwear]');
        if (lbl) lbl.textContent = Number(el.value).toFixed(2);
        notify();
      } else if (f === 'kc-seed') { cfg.keychain.seed = Math.max(0, Math.round(Number(el.value) || 0)); notify(); }
      else if (el.dataset.stadv && ui.slot >= 0) { cfg.stickers[ui.slot][el.dataset.stadv] = Number(el.value) || 0; notify(); }
      else if (el.dataset.kcadv) { cfg.keychain[el.dataset.kcadv] = Number(el.value) || 0; notify(); }
    });

    host.addEventListener('change', (e) => {
      if (e.target.dataset.f === 'wear-n') { cfg.wear = clampWear(e.target.value); render(); }
    });

    render();
    return { render, cfg };
  }

  g.WPCore = {
    get D() { return state.catalog; },
    H,
    setCatalog,
    mergeExtras,
    esc,
    rarityOf,
    cleanMusic,
    agentName,
    agentFaction,
    displayOf,
    toast,
    copyWp,
    openPicker,
    mountEditor,
  };
})(window);
