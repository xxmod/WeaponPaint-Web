'use strict';

const CATEGORIES = [
  { id: 'weapons', nameZh: '枪械皮肤', nameEn: 'Weapons' },
  { id: 'knives', nameZh: '匕首刀型', nameEn: 'Knives' },
  { id: 'gloves', nameZh: '手套皮肤', nameEn: 'Gloves' },
  { id: 'agents', nameZh: '探员角色', nameEn: 'Agents' },
  { id: 'music', nameZh: '音乐盒', nameEn: 'Music Kits' },
  { id: 'pins', nameZh: '收藏胸章', nameEn: 'Pins' },
];

const SUBCATEGORIES = [
  { id: 'all', nameZh: '全部枪械', nameEn: 'All' },
  { id: 'rifles', nameZh: '步枪', nameEn: 'Rifles' },
  { id: 'pistols', nameZh: '手枪', nameEn: 'Pistols' },
  { id: 'smgs', nameZh: '微型冲锋枪', nameEn: 'SMGs' },
  { id: 'heavy', nameZh: '重型武器', nameEn: 'Heavy' },
];

const RARITIES = {
  common: { id: 'common', nameZh: '默认', nameEn: 'Base', color: '#64748B', bg: '#F1F5F9' },
  consumer: { id: 'consumer', nameZh: '消费级', nameEn: 'Consumer', color: '#64748B', bg: '#F1F5F9' },
  industrial: { id: 'industrial', nameZh: '工业级', nameEn: 'Industrial', color: '#0284C7', bg: '#E0F2FE' },
  milspec: { id: 'milspec', nameZh: '军规级', nameEn: 'Mil-Spec', color: '#2563EB', bg: '#DBEAFE' },
  restricted: { id: 'restricted', nameZh: '受限', nameEn: 'Restricted', color: '#7C3AED', bg: '#EDE9FE' },
  classified: { id: 'classified', nameZh: '保密', nameEn: 'Classified', color: '#DB2777', bg: '#FCE7F3' },
  covert: { id: 'covert', nameZh: '隐秘', nameEn: 'Covert', color: '#DC2626', bg: '#FEE2E2' },
  contraband: { id: 'contraband', nameZh: '违禁', nameEn: 'Contraband', color: '#D97706', bg: '#FEF3C7' },
};

const WEAR_TIERS = [
  { code: 'FN', zh: '崭新出厂', en: 'Factory New', min: 0.0, max: 0.07, preset: 0.01, color: '#059669' },
  { code: 'MW', zh: '略有磨损', en: 'Minimal Wear', min: 0.07, max: 0.15, preset: 0.08, color: '#0284C7' },
  { code: 'FT', zh: '久经沙场', en: 'Field-Tested', min: 0.15, max: 0.38, preset: 0.18, color: '#D97706' },
  { code: 'WW', zh: '破损不堪', en: 'Well-Worn', min: 0.38, max: 0.45, preset: 0.40, color: '#EA580C' },
  { code: 'BS', zh: '战痕累累', en: 'Battle-Scarred', min: 0.45, max: 1.0, preset: 0.55, color: '#DC2626' },
];

const WEAPONS = [
  // Rifles
  { defindex: 7, slug: 'weapon_ak47', nameZh: 'AK-47', nameEn: 'AK-47', category: 'weapons', subcategory: 'rifles', side: 't' },
  { defindex: 16, slug: 'weapon_m4a1', nameZh: 'M4A4', nameEn: 'M4A4', category: 'weapons', subcategory: 'rifles', side: 'ct' },
  { defindex: 60, slug: 'weapon_m4a1_silencer', nameZh: 'M4A1 消音版', nameEn: 'M4A1-S', category: 'weapons', subcategory: 'rifles', side: 'ct' },
  { defindex: 9, slug: 'weapon_awp', nameZh: 'AWP', nameEn: 'AWP', category: 'weapons', subcategory: 'rifles', side: 'both' },
  { defindex: 40, slug: 'weapon_ssg08', nameZh: 'SSG 08', nameEn: 'SSG 08', category: 'weapons', subcategory: 'rifles', side: 'both' },
  { defindex: 10, slug: 'weapon_famas', nameZh: '法玛斯', nameEn: 'FAMAS', category: 'weapons', subcategory: 'rifles', side: 'ct' },
  { defindex: 13, slug: 'weapon_galilar', nameZh: '加利尔 AR', nameEn: 'Galil AR', category: 'weapons', subcategory: 'rifles', side: 't' },
  { defindex: 8, slug: 'weapon_aug', nameZh: 'AUG', nameEn: 'AUG', category: 'weapons', subcategory: 'rifles', side: 'ct' },
  { defindex: 39, slug: 'weapon_sg556', nameZh: 'SG 553', nameEn: 'SG 553', category: 'weapons', subcategory: 'rifles', side: 't' },
  { defindex: 38, slug: 'weapon_scar20', nameZh: 'SCAR-20', nameEn: 'SCAR-20', category: 'weapons', subcategory: 'rifles', side: 'ct' },
  { defindex: 11, slug: 'weapon_g3sg1', nameZh: 'G3SG1', nameEn: 'G3SG1', category: 'weapons', subcategory: 'rifles', side: 't' },

  // Pistols + Zeus
  { defindex: 1, slug: 'weapon_deagle', nameZh: '沙漠之鹰', nameEn: 'Desert Eagle', category: 'weapons', subcategory: 'pistols', side: 'both' },
  { defindex: 61, slug: 'weapon_usp_silencer', nameZh: 'USP 消音版', nameEn: 'USP-S', category: 'weapons', subcategory: 'pistols', side: 'ct' },
  { defindex: 4, slug: 'weapon_glock', nameZh: '格洛克 18 型', nameEn: 'Glock-18', category: 'weapons', subcategory: 'pistols', side: 't' },
  { defindex: 32, slug: 'weapon_hkp2000', nameZh: 'P2000', nameEn: 'P2000', category: 'weapons', subcategory: 'pistols', side: 'ct' },
  { defindex: 36, slug: 'weapon_p250', nameZh: 'P250', nameEn: 'P250', category: 'weapons', subcategory: 'pistols', side: 'both' },
  { defindex: 3, slug: 'weapon_fiveseven', nameZh: 'FN57', nameEn: 'Five-SeveN', category: 'weapons', subcategory: 'pistols', side: 'ct' },
  { defindex: 30, slug: 'weapon_tec9', nameZh: 'Tec-9', nameEn: 'Tec-9', category: 'weapons', subcategory: 'pistols', side: 't' },
  { defindex: 2, slug: 'weapon_elite', nameZh: '双持贝瑞塔', nameEn: 'Dual Berettas', category: 'weapons', subcategory: 'pistols', side: 'both' },
  { defindex: 63, slug: 'weapon_cz75a', nameZh: 'CZ75 自动手枪', nameEn: 'CZ75-Auto', category: 'weapons', subcategory: 'pistols', side: 'both' },
  { defindex: 64, slug: 'weapon_revolver', nameZh: 'R8 左轮手枪', nameEn: 'R8 Revolver', category: 'weapons', subcategory: 'pistols', side: 'both' },
  { defindex: 31, slug: 'weapon_taser', nameZh: '宙斯 X27 电击枪', nameEn: 'Zeus x27', category: 'weapons', subcategory: 'pistols', side: 'both' },

  // SMGs
  { defindex: 34, slug: 'weapon_mp9', nameZh: 'MP9', nameEn: 'MP9', category: 'weapons', subcategory: 'smgs', side: 'ct' },
  { defindex: 17, slug: 'weapon_mac10', nameZh: 'MAC-10', nameEn: 'MAC-10', category: 'weapons', subcategory: 'smgs', side: 't' },
  { defindex: 33, slug: 'weapon_mp7', nameZh: 'MP7', nameEn: 'MP7', category: 'weapons', subcategory: 'smgs', side: 'both' },
  { defindex: 23, slug: 'weapon_mp5sd', nameZh: 'MP5-SD', nameEn: 'MP5-SD', category: 'weapons', subcategory: 'smgs', side: 'both' },
  { defindex: 24, slug: 'weapon_ump45', nameZh: 'UMP-45', nameEn: 'UMP-45', category: 'weapons', subcategory: 'smgs', side: 'both' },
  { defindex: 19, slug: 'weapon_p90', nameZh: 'P90', nameEn: 'P90', category: 'weapons', subcategory: 'smgs', side: 'both' },
  { defindex: 26, slug: 'weapon_bizon', nameZh: 'PP-野牛', nameEn: 'PP-Bizon', category: 'weapons', subcategory: 'smgs', side: 'both' },

  // Heavy
  { defindex: 25, slug: 'weapon_xm1014', nameZh: 'XM1014', nameEn: 'XM1014', category: 'weapons', subcategory: 'heavy', side: 'both' },
  { defindex: 35, slug: 'weapon_nova', nameZh: '新星', nameEn: 'Nova', category: 'weapons', subcategory: 'heavy', side: 'both' },
  { defindex: 27, slug: 'weapon_mag7', nameZh: 'MAG-7', nameEn: 'MAG-7', category: 'weapons', subcategory: 'heavy', side: 'ct' },
  { defindex: 29, slug: 'weapon_sawedoff', nameZh: '截短霰弹枪', nameEn: 'Sawed-Off', category: 'weapons', subcategory: 'heavy', side: 't' },
  { defindex: 28, slug: 'weapon_negev', nameZh: '内格夫', nameEn: 'Negev', category: 'weapons', subcategory: 'heavy', side: 'both' },
  { defindex: 14, slug: 'weapon_m249', nameZh: 'M249', nameEn: 'M249', category: 'weapons', subcategory: 'heavy', side: 'both' },

  // Knives
  { defindex: 500, slug: 'weapon_bayonet', nameZh: '刺刀', nameEn: 'Bayonet', category: 'knives', subcategory: 'knives', side: 'both' },
  { defindex: 503, slug: 'weapon_knife_css', nameZh: '海豹短刀', nameEn: 'Classic Knife', category: 'knives', subcategory: 'knives', side: 'both' },
  { defindex: 505, slug: 'weapon_knife_flip', nameZh: '折叠刀', nameEn: 'Flip Knife', category: 'knives', subcategory: 'knives', side: 'both' },
  { defindex: 506, slug: 'weapon_knife_gut', nameZh: '穿肠刀', nameEn: 'Gut Knife', category: 'knives', subcategory: 'knives', side: 'both' },
  { defindex: 507, slug: 'weapon_knife_karambit', nameZh: '爪子刀', nameEn: 'Karambit', category: 'knives', subcategory: 'knives', side: 'both' },
  { defindex: 508, slug: 'weapon_knife_m9_bayonet', nameZh: 'M9 刺刀', nameEn: 'M9 Bayonet', category: 'knives', subcategory: 'knives', side: 'both' },
  { defindex: 509, slug: 'weapon_knife_tactical', nameZh: '猎杀者匕首', nameEn: 'Huntsman Knife', category: 'knives', subcategory: 'knives', side: 'both' },
  { defindex: 512, slug: 'weapon_knife_falchion', nameZh: '弯刀', nameEn: 'Falchion Knife', category: 'knives', subcategory: 'knives', side: 'both' },
  { defindex: 514, slug: 'weapon_knife_survival_bowie', nameZh: '鲍伊猎刀', nameEn: 'Bowie Knife', category: 'knives', subcategory: 'knives', side: 'both' },
  { defindex: 515, slug: 'weapon_knife_butterfly', nameZh: '蝴蝶刀', nameEn: 'Butterfly Knife', category: 'knives', subcategory: 'knives', side: 'both' },
  { defindex: 516, slug: 'weapon_knife_push', nameZh: '暗影双匕', nameEn: 'Shadow Daggers', category: 'knives', subcategory: 'knives', side: 'both' },
  { defindex: 517, slug: 'weapon_knife_cord', nameZh: '系绳匕首', nameEn: 'Paracord Knife', category: 'knives', subcategory: 'knives', side: 'both' },
  { defindex: 518, slug: 'weapon_knife_canis', nameZh: '求生匕首', nameEn: 'Survival Knife', category: 'knives', subcategory: 'knives', side: 'both' },
  { defindex: 519, slug: 'weapon_knife_ursus', nameZh: '熊刀', nameEn: 'Ursus Knife', category: 'knives', subcategory: 'knives', side: 'both' },
  { defindex: 520, slug: 'weapon_knife_gypsy_jackknife', nameZh: '折刀', nameEn: 'Navaja Knife', category: 'knives', subcategory: 'knives', side: 'both' },
  { defindex: 521, slug: 'weapon_knife_outdoor', nameZh: '流浪者匕首', nameEn: 'Nomad Knife', category: 'knives', subcategory: 'knives', side: 'both' },
  { defindex: 522, slug: 'weapon_knife_stiletto', nameZh: '短剑', nameEn: 'Stiletto Knife', category: 'knives', subcategory: 'knives', side: 'both' },
  { defindex: 523, slug: 'weapon_knife_widowmaker', nameZh: '锯齿爪刀', nameEn: 'Talon Knife', category: 'knives', subcategory: 'knives', side: 'both' },
  { defindex: 525, slug: 'weapon_knife_skeleton', nameZh: '骷髅匕首', nameEn: 'Skeleton Knife', category: 'knives', subcategory: 'knives', side: 'both' },
  { defindex: 526, slug: 'weapon_knife_kukri', nameZh: '廓尔喀刀', nameEn: 'Kukri Knife', category: 'knives', subcategory: 'knives', side: 'both' },

  // Gloves
  { defindex: 4725, slug: 'studded_brokenfang_gloves', nameZh: '狂牙手套', nameEn: 'Broken Fang Gloves', category: 'gloves', subcategory: 'gloves', side: 'both' },
  { defindex: 5027, slug: 'studded_bloodhound_gloves', nameZh: '血猎手套', nameEn: 'Bloodhound Gloves', category: 'gloves', subcategory: 'gloves', side: 'both' },
  { defindex: 5030, slug: 'sporty_gloves', nameZh: '运动手套', nameEn: 'Sport Gloves', category: 'gloves', subcategory: 'gloves', side: 'both' },
  { defindex: 5031, slug: 'slick_gloves', nameZh: '驾驶手套', nameEn: 'Driver Gloves', category: 'gloves', subcategory: 'gloves', side: 'both' },
  { defindex: 5032, slug: 'leather_handwraps', nameZh: '手部束带', nameEn: 'Hand Wraps', category: 'gloves', subcategory: 'gloves', side: 'both' },
  { defindex: 5033, slug: 'motorcycle_gloves', nameZh: '摩托手套', nameEn: 'Moto Gloves', category: 'gloves', subcategory: 'gloves', side: 'both' },
  { defindex: 5034, slug: 'specialist_gloves', nameZh: '专业手套', nameEn: 'Specialist Gloves', category: 'gloves', subcategory: 'gloves', side: 'both' },
  { defindex: 5035, slug: 'studded_hydra_gloves', nameZh: '九头蛇手套', nameEn: 'Hydra Gloves', category: 'gloves', subcategory: 'gloves', side: 'both' },
];

const WEAPON_BY_DEFINDEX = new Map(WEAPONS.map((w) => [w.defindex, w]));
const WEAPON_BY_SLUG = new Map(WEAPONS.map((w) => [w.slug, w]));

const KNIFE_DEFINDEXES = new Set(WEAPONS.filter((w) => w.category === 'knives').map((w) => w.defindex));
const GLOVE_DEFINDEXES = new Set(WEAPONS.filter((w) => w.category === 'gloves').map((w) => w.defindex));

function normalizeRarity(raw) {
  const id = String((raw && raw.id) || raw || '').toLowerCase();
  if (id.includes('contraband')) return 'contraband';
  if (id.includes('ancient') || id.includes('covert') || id.includes('extraordinary') || id.includes('master')) return 'covert';
  if (id.includes('legendary') || id.includes('classified') || id.includes('superior') || id.includes('exotic')) return 'classified';
  if (id.includes('mythical') || id.includes('restricted') || id.includes('exceptional') || id.includes('remarkable')) return 'restricted';
  if (id.includes('rare') || id.includes('milspec') || id.includes('distinguished') || id.includes('high')) return 'milspec';
  if (id.includes('uncommon') || id.includes('industrial')) return 'industrial';
  if (id.includes('common') || id.includes('consumer')) return 'consumer';
  return 'milspec';
}

function sideToTeam(side) {
  return side === 't' ? 2 : 3;
}

function teamToSide(team) {
  if (Number(team) === 2) return 't';
  if (Number(team) === 3) return 'ct';
  return 'both';
}

function sideAllowsWeapon(side, weaponSide) {
  if (!weaponSide || weaponSide === 'both') return true;
  return weaponSide === side;
}

const AVATAR_COLORS = [
  '#0D9488', '#2563EB', '#7C3AED', '#DB2777', '#D97706',
  '#059669', '#0284C7', '#4F46E5', '#DC2626', '#0891B2',
];

function colorForSteamId(steamid) {
  const s = String(steamid || '');
  let h = 0;
  for (let i = 0; i < s.length; i++) h = ((h << 5) - h + s.charCodeAt(i)) | 0;
  return AVATAR_COLORS[Math.abs(h) % AVATAR_COLORS.length];
}

module.exports = {
  CATEGORIES,
  SUBCATEGORIES,
  RARITIES,
  WEAR_TIERS,
  WEAPONS,
  WEAPON_BY_DEFINDEX,
  WEAPON_BY_SLUG,
  KNIFE_DEFINDEXES,
  GLOVE_DEFINDEXES,
  normalizeRarity,
  sideToTeam,
  teamToSide,
  sideAllowsWeapon,
  colorForSteamId,
};
