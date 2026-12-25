import { MAX_REFINE_LV } from './constants';
import { clamp, generateUniqueId, randInt } from './isoMath';

export interface ItemAffix {
  key: string;
  label: string;
  value: number;
  suffix: string;
}

export interface EquipmentItem {
  id: string;
  slot: string;
  slotLabel: string;
  name: string;
  rarity: 'white' | 'blue' | 'purple' | 'gold' | 'mythic';
  setId?: string;
  tier: number;
  baseStat: string;
  baseLabel: string;
  baseValue: number;
  affixes: ItemAffix[];
  price: number;
  locked: boolean;
  refine: number;
  socketGem?: string | null;
}

export const EQUIP_SLOTS = [
  { key: 'weapon', label: 'Vũ khí' },
  { key: 'helm', label: 'Nón' },
  { key: 'armor', label: 'Áo' },
  { key: 'pants', label: 'Quần' },
  { key: 'pendant', label: 'Ngọc Bội' },
  { key: 'amulet', label: 'Dây Chuyền' },
  { key: 'horse', label: 'Ngựa' },
] as const;

export const VALID_EQUIP_SLOTS: string[] = EQUIP_SLOTS.map((s) => s.key);
export const SET_EQUIP_SLOTS: string[] = ['weapon', 'helm', 'armor', 'pants', 'pendant', 'amulet'];

export const PAPERDOLL_LABELS: Record<string, string> = {
  weapon: 'Vũ khí',
  helm: 'Nón',
  armor: 'Áo',
  pants: 'Quần',
  pendant: 'Ngọc Bội',
  amulet: 'Dây Chuyền',
  horse: 'Ngựa',
};

export const RARITY_RANK: Record<string, number> = {
  white: 0,
  blue: 1,
  purple: 2,
  gold: 3,
  mythic: 4,
};

export const RARITY_META: Record<string, { name: string; color: string; logCls: string }> = {
  white: { name: 'Phàm Phẩm', color: '#e2e8f0', logCls: '' },
  blue: { name: 'Tinh Phẩm', color: '#5cb8ff', logCls: 'blue' },
  purple: { name: 'Linh Phẩm', color: '#d8b4fe', logCls: 'purple' },
  gold: { name: 'Tuyệt Phẩm', color: '#ffd43b', logCls: 'hoangkim' },
  mythic: { name: 'Truyền Thế', color: '#fda4af', logCls: 'mythic' },
};

export const SET_DEFS: Record<string, any> = {
  phan_thien: {
    id: 'phan_thien',
    name: 'Bộ Hỏa Vân Chi Diệm',
    shortName: 'Hỏa Vân',
    lore: 'Binh giáp rèn từ tro hỏa diệm nghìn năm tại đỉnh Hỏa Vân.',
    bonuses: [
      { req: 2, text: '(2 món) +18% Công lửa · +6% Tỉ lệ chí mạng' },
      { req: 4, text: '(4 món) +12% Xuyên giáp · 25% gây Thiêu Đốt (4% Máu/s trong 3s)' },
      { req: 6, text: '(6 món) Chí mạng giảm 1s hồi chiêu W/E & kích nổ Tàn Hỏa (85% Công vật lý)' },
    ],
    pieces: [
      { slot: 'weapon', slotLabel: 'Vũ khí', name: 'Hỏa Vân Hỏa Kiếm', baseStat: 'atk', baseLabel: 'Công vật lý cơ bản', baseVal: 32 },
      { slot: 'helm', slotLabel: 'Nón', name: 'Hỏa Vân Xích Khôi', baseStat: 'maxHp', baseLabel: 'Máu cơ bản', baseVal: 52 },
      { slot: 'armor', slotLabel: 'Áo', name: 'Hỏa Vân Chiến Y', baseStat: 'def', baseLabel: 'Giáp cơ bản', baseVal: 16 },
      { slot: 'pants', slotLabel: 'Quần', name: 'Hỏa Vân Chiến Khố', baseStat: 'def', baseLabel: 'Giáp cơ bản', baseVal: 13 },
      { slot: 'pendant', slotLabel: 'Ngọc Bội', name: 'Hỏa Vân Hỏa Bội', baseStat: 'fireDmg', baseLabel: 'Công lửa cơ bản', baseVal: 20 },
      { slot: 'amulet', slotLabel: 'Dây Chuyền', name: 'Hỏa Vân Xích Liên', baseStat: 'maxHp', baseLabel: 'Máu cơ bản', baseVal: 48 },
    ],
  },
  thuong_lan: {
    id: 'thuong_lan',
    name: 'Bộ Phong Ảnh Lưu Quang',
    shortName: 'Phong Ảnh',
    lore: 'Chiến phục dẫn lưu linh khí bất tận của mật đội Phong Ảnh Điện.',
    bonuses: [
      { req: 2, text: '(2 món) +12% Tốc đánh · +10% Tốc chạy' },
      { req: 4, text: '(4 món) +5% Hút năng lượng · +12% Giảm hồi chiêu' },
      { req: 6, text: '(6 món) Sau mỗi 5 chiêu nhận khiên Thủy Kính (18% Máu tối đa, 5s)' },
    ],
    pieces: [
      { slot: 'weapon', slotLabel: 'Vũ khí', name: 'Phong Ảnh Lưu Quang Kiếm', baseStat: 'atk', baseLabel: 'Công vật lý cơ bản', baseVal: 30 },
      { slot: 'helm', slotLabel: 'Nón', name: 'Phong Ảnh Thanh Quan', baseStat: 'maxHp', baseLabel: 'Máu cơ bản', baseVal: 48 },
      { slot: 'armor', slotLabel: 'Áo', name: 'Phong Ảnh Khinh Y', baseStat: 'def', baseLabel: 'Giáp cơ bản', baseVal: 15 },
      { slot: 'pants', slotLabel: 'Quần', name: 'Phong Ảnh Du Khố', baseStat: 'def', baseLabel: 'Giáp cơ bản', baseVal: 12 },
      { slot: 'pendant', slotLabel: 'Ngọc Bội', name: 'Phong Ảnh Linh Bội', baseStat: 'fireDmg', baseLabel: 'Công lửa cơ bản', baseVal: 18 },
      { slot: 'amulet', slotLabel: 'Dây Chuyền', name: 'Phong Ảnh Hàn Liên', baseStat: 'maxMp', baseLabel: 'Năng lượng cơ bản', baseVal: 38 },
    ],
  },
  huyen_thiet: {
    id: 'huyen_thiet',
    name: 'Bộ Sơn Nhạc Bất Hoại',
    shortName: 'Sơn Nhạc',
    lore: 'Chiến giáp vệ quân giữ ải Sơn Nhạc, càng chịu đòn càng bất khuất.',
    bonuses: [
      { req: 2, text: '(2 món) +220 Máu · +25 Giáp' },
      { req: 4, text: '(4 món) +5% Hút máu · +15% Kháng phép' },
      { req: 6, text: '(6 món) Dưới 40% Máu kích hoạt Bất Diệt (-30% sát thương & phản 20% trong 6s)' },
    ],
    pieces: [
      { slot: 'weapon', slotLabel: 'Vũ khí', name: 'Sơn Nhạc Trọng Đao', baseStat: 'atk', baseLabel: 'Công vật lý cơ bản', baseVal: 31 },
      { slot: 'helm', slotLabel: 'Nón', name: 'Sơn Nhạc Trọng Khôi', baseStat: 'maxHp', baseLabel: 'Máu cơ bản', baseVal: 68 },
      { slot: 'armor', slotLabel: 'Áo', name: 'Sơn Nhạc Trọng Giáp', baseStat: 'def', baseLabel: 'Giáp cơ bản', baseVal: 22 },
      { slot: 'pants', slotLabel: 'Quần', name: 'Sơn Nhạc Trọng Khố', baseStat: 'def', baseLabel: 'Giáp cơ bản', baseVal: 18 },
      { slot: 'pendant', slotLabel: 'Ngọc Bội', name: 'Sơn Nhạc Hộ Bội', baseStat: 'maxHp', baseLabel: 'Máu cơ bản', baseVal: 60 },
      { slot: 'amulet', slotLabel: 'Dây Chuyền', name: 'Sơn Nhạc Huyền Liên', baseStat: 'def', baseLabel: 'Giáp cơ bản', baseVal: 16 },
    ],
  },
  tang_kiem: {
    id: 'tang_kiem',
    name: 'Bộ Kim Lôi Chiến Giáp',
    shortName: 'Kim Lôi',
    lore: 'Tuyệt phẩm đúc tại Lôi Trì của Kim Lôi Sơn Trang, sắc bén phá mọi phòng ngự.',
    bonuses: [
      { req: 2, text: '(2 món) +15% Công vật lý · +10% Tỉ lệ chí mạng' },
      { req: 4, text: '(4 món) +16% Xuyên giáp · +24% ST chí mạng' },
      { req: 6, text: '(6 món) 22% phóng Kiếm Ảnh Kim Lôi (140% Công vật lý diện rộng & hồi 4% HP/MP)' },
    ],
    pieces: [
      { slot: 'weapon', slotLabel: 'Vũ khí', name: 'Kim Lôi Long Tuyền', baseStat: 'atk', baseLabel: 'Công vật lý cơ bản', baseVal: 48 },
      { slot: 'helm', slotLabel: 'Nón', name: 'Kim Lôi Tử Kim Quan', baseStat: 'maxHp', baseLabel: 'Máu cơ bản', baseVal: 92 },
      { slot: 'armor', slotLabel: 'Áo', name: 'Kim Lôi Chiến Giáp', baseStat: 'def', baseLabel: 'Giáp cơ bản', baseVal: 28 },
      { slot: 'pants', slotLabel: 'Quần', name: 'Kim Lôi Chiến Khố', baseStat: 'def', baseLabel: 'Giáp cơ bản', baseVal: 24 },
      { slot: 'pendant', slotLabel: 'Ngọc Bội', name: 'Kim Lôi Lệnh Bội', baseStat: 'fireDmg', baseLabel: 'Công lửa cơ bản', baseVal: 32 },
      { slot: 'amulet', slotLabel: 'Dây Chuyền', name: 'Kim Lôi Kim Liên', baseStat: 'critPct', baseLabel: 'Tỉ lệ chí mạng cơ bản', baseVal: 10 },
    ],
  },
};

export const LING_SHI_DEFS: Record<string, { id: string; name: string; color: string; desc: string; stats: Record<string, number> }> = {
  fire: { id: 'fire', name: 'Hỏa Long Thạch', color: '#fb923c', desc: '+18 Công lửa · +4% Chí mạng', stats: { fireDmg: 18, critPct: 4 } },
  iron: { id: 'iron', name: 'Sơn Nhạc Thạch', color: '#93c5fd', desc: '+180 Máu · +20 Giáp', stats: { maxHp: 180, def: 20 } },
  wind: { id: 'wind', name: 'Thanh Phong Thạch', color: '#6ee7b7', desc: '+10% Tốc đánh · +8% Tốc chạy', stats: { atkSpeedPct: 10, moveSpeedPct: 8 } },
  pen: { id: 'pen', name: 'Phá Giáp Thạch', color: '#f472b6', desc: '+10% Xuyên giáp · +16% ST chí mạng', stats: { armorPenPct: 10, critDmgPct: 16 } },
};

export function getRefineStepConfig(currentLv: number) {
  const next = (currentLv || 0) + 1;
  const rates = [100, 100, 100, 100, 85, 75, 65, 55, 45, 38, 30, 22];
  const stones = [1, 1, 1, 2, 2, 2, 3, 3, 4, 4, 5, 6];
  const silver = [55, 70, 90, 115, 145, 180, 225, 280, 350, 440, 560, 720];
  const idx = clamp(next - 1, 0, MAX_REFINE_LV - 1);
  return {
    next,
    nextLv: next,
    rate: rates[idx],
    baseRate: rates[idx],
    stones: stones[idx],
    tianShi: stones[idx],
    silver: silver[idx],
  };
}

export const SECRET_MANUAL_PRECEPTS: Record<string, { id: string; name: string; desc: string }> = {
  q: { id: 'q', name: 'Xích Tinh Quyết', desc: 'Chiêu Q +22% sát thương & đàn rồng bay nhanh hơn 15%.' },
  w: { id: 'w', name: 'Phần Long Quyết', desc: 'Giảm 0.6s hồi chiêu W & tăng 20% bán kính nổ diện rộng.' },
  e: { id: 'e', name: 'Liên Diễm Quyết', desc: 'Dùng chiêu E hồi ngay 10% Máu & tăng Khiên chắn.' },
};

export function getManualExpNext(lv: number): number {
  return Math.round(140 * Math.pow(1.45, Math.max(0, lv - 1)));
}

export const ITEM_TEMPLATES: Record<string, any> = {
  weapon: {
    whiteNames: ['Thiết Kiếm Thô', 'Thanh Đao Phàm', 'Mộc Côn Trấn', 'Hồng Anh Thương'],
    blueNames: ['Xích Tẫn Trường Thương', 'Huyết Vũ Chiến Đao', 'Liệt Nhật Huyền Côn', 'Sơn Nhạc Trảm Đao', 'Xích Linh Phượng Kiếm'],
    goldNames: [
      'Phần Mạch Phá Thương',
      'Cửu Diễm Trảm Long Đao',
      'Xích Tẫn Sơn Nhạc Kiếm',
      'Liệt Nhật Phá Quân Côn',
      'Hỏa Vân Xích Diệm Thương',
    ],
    baseStat: 'atk',
    baseLabel: 'Công vật lý cơ bản',
  },
  helm: {
    whiteNames: ['Bố Mão', 'Thiết Khôi Thô', 'Thanh Quan Thường'],
    blueNames: ['Thanh Phong Chiến Quan', 'Xích Vũ Thiết Khôi', 'Huyền Dương Mão', 'Tử Kim Thông Linh Quan'],
    baseStat: 'maxHp',
    baseLabel: 'Máu cơ bản',
  },
  armor: {
    whiteNames: ['Bố Y Thường', 'Hắc Bì Giáp', 'Thanh Sam Võ Phục'],
    blueNames: ['Xích Dương Linh Y', 'Kim Ty Nhuyễn Giáp', 'Huyền Lân Hộ Tâm Giáp', 'Xích Vân Chiến Bào', 'Hỏa Vũ Khinh Giáp'],
    baseStat: 'def',
    baseLabel: 'Giáp cơ bản',
  },
  pants: {
    whiteNames: ['Bố Khố Thường', 'Thô Bì Khố', 'Thanh Bố Chiến Khố'],
    blueNames: ['Xích Vân Chiến Khố', 'Huyền Lân Hộ Khố', 'Thanh Phong Du Khố', 'Kim Tơ Nhuyễn Khố', 'Hỏa Vũ Thiết Khố'],
    baseStat: 'def',
    baseLabel: 'Giáp cơ bản',
  },
  pendant: {
    whiteNames: ['Thạch Ngọc Bội', 'Hồng Lăng Bội'],
    blueNames: ['Chu Tước Hỏa Ngọc Bội', 'Huyền Mạch Song Bội', 'Thanh Loan Ngọc Bội', 'Xích Hà Linh Bội'],
    baseStat: 'fireDmg',
    baseLabel: 'Công lửa cơ bản',
  },
  amulet: {
    whiteNames: ['Chuỗi Hạt Gỗ', 'Hồng Châu Dây Chuyền'],
    blueNames: ['Huyết Châu Linh Liên', 'Xích Tinh Bảo Châu Liên', 'Hàn Băng Hộ Tâm Liên', 'Thanh Loan Linh Liên'],
    baseStat: 'maxMp',
    baseLabel: 'Năng lượng cơ bản',
  },
  horse: {
    whiteNames: ['Tuấn Mã Thường', 'Thanh Thông Mã', 'Hoàng Phiêu Mã'],
    blueNames: ['Xích Thố Chiến Kỵ', 'Ô Truy Tuấn Mã', 'Tuyết Ảnh Phi Câu', 'Xích Diệm Chiến Kỵ', 'Bôn Lôi Bảo Mã'],
    baseStat: 'moveSpeedPct',
    baseLabel: 'Tốc chạy cơ bản',
  },
};

export const BLUE_AFFIX_POOL = [
  { key: 'maxHp', label: 'Máu', suffix: '', min: 40, max: 120, scalePerTier: 30 },
  { key: 'maxMp', label: 'Năng lượng', suffix: '', min: 25, max: 85, scalePerTier: 22 },
  { key: 'atk', label: 'Công vật lý', suffix: '', min: 8, max: 24, scalePerTier: 7 },
  { key: 'fireDmg', label: 'Công lửa', suffix: '', min: 10, max: 30, scalePerTier: 9 },
  { key: 'atkSpeedPct', label: 'Tốc đánh', suffix: '%', min: 6, max: 16, scalePerTier: 3 },
  { key: 'lifeStealPct', label: 'Hút máu', suffix: '%', min: 2, max: 5, scalePerTier: 1 },
  { key: 'manaStealPct', label: 'Hút năng lượng', suffix: '%', min: 2, max: 6, scalePerTier: 1 },
  { key: 'critPct', label: 'Tỉ lệ chí mạng', suffix: '%', min: 3, max: 9, scalePerTier: 2 },
  { key: 'def', label: 'Giáp', suffix: '', min: 6, max: 18, scalePerTier: 5 },
  { key: 'elemResPct', label: 'Kháng phép', suffix: '%', min: 4, max: 10, scalePerTier: 2 },
];

export const TACTICAL_AFFIX_POOL = [
  { key: 'armorPenPct', label: 'Xuyên giáp', suffix: '%', min: 6, max: 14, scalePerTier: 3 },
  { key: 'critDmgPct', label: 'ST chí mạng', suffix: '%', min: 14, max: 32, scalePerTier: 7 },
  { key: 'cdrPct', label: 'Giảm hồi chiêu', suffix: '%', min: 5, max: 12, scalePerTier: 2 },
  { key: 'manaStealPct', label: 'Hút năng lượng', suffix: '%', min: 3, max: 7, scalePerTier: 1 },
];

export const STAT_LABELS_VI: Record<string, { label: string; suffix: string }> = {
  atk: { label: 'Công vật lý', suffix: '' },
  fireDmg: { label: 'Công lửa', suffix: '' },
  def: { label: 'Giáp', suffix: '' },
  maxHp: { label: 'Máu tối đa', suffix: '' },
  maxMp: { label: 'Năng lượng', suffix: '' },
  atkSpeedPct: { label: 'Tốc đánh', suffix: '%' },
  critPct: { label: 'Tỉ lệ chí mạng', suffix: '%' },
  critDmgPct: { label: 'ST chí mạng', suffix: '%' },
  armorPenPct: { label: 'Xuyên giáp', suffix: '%' },
  cdrPct: { label: 'Giảm hồi chiêu', suffix: '%' },
  lifeStealPct: { label: 'Hút máu', suffix: '%' },
  manaStealPct: { label: 'Hút năng lượng', suffix: '%' },
  moveSpeedPct: { label: 'Tốc chạy', suffix: '%' },
  elemResPct: { label: 'Kháng phép', suffix: '%' },
};

export const STAT_POWER_WEIGHT: Record<string, number> = {
  atk: 5.5,
  fireDmg: 5.2,
  def: 3.4,
  maxHp: 0.45,
  maxMp: 0.35,
  atkSpeedPct: 6.2,
  critPct: 8.5,
  critDmgPct: 3.6,
  armorPenPct: 9.2,
  cdrPct: 7.4,
  lifeStealPct: 12.0,
  manaStealPct: 9.0,
  moveSpeedPct: 3.8,
  elemResPct: 4.5,
};

export function getItemStatMap(item: EquipmentItem | null | undefined): Record<string, number> {
  const map: Record<string, number> = {};
  if (!item) return map;
  if (item.baseStat) {
    map[item.baseStat] = (map[item.baseStat] || 0) + (item.baseValue || 0);
  }
  for (const af of item.affixes || []) {
    map[af.key] = (map[af.key] || 0) + (af.value || 0);
  }
  if (item.socketGem && LING_SHI_DEFS[item.socketGem]) {
    const gs = LING_SHI_DEFS[item.socketGem].stats;
    for (const k of Object.keys(gs)) {
      map[k] = (map[k] || 0) + gs[k];
    }
  }
  return map;
}

export function getItemPowerScore(item: EquipmentItem | null | undefined): number {
  if (!item) return 0;
  const map = getItemStatMap(item);
  let score = 0;
  for (const k of Object.keys(map)) {
    score += map[k] * (STAT_POWER_WEIGHT[k] || 1);
  }
  if ((item.refine || 0) >= 7) score += 90;
  if ((item.refine || 0) >= 10) score += 140;
  if (item.setId) score += 45;
  return Math.round(score);
}

export function rollAffixesFromPools(tier: number, count: number, includeTactical = false): ItemAffix[] {
  const affixes: ItemAffix[] = [];
  const usedKeys = new Set<string>();
  if (includeTactical) {
    const tDef = TACTICAL_AFFIX_POOL[randInt(0, TACTICAL_AFFIX_POOL.length - 1)];
    usedKeys.add(tDef.key);
    affixes.push({
      key: tDef.key,
      label: tDef.label,
      value: randInt(
        tDef.min + (tier - 1) * Math.floor(tDef.scalePerTier * 0.5),
        tDef.max + (tier - 1) * tDef.scalePerTier
      ),
      suffix: tDef.suffix,
    });
  }
  const pool = BLUE_AFFIX_POOL.concat(TACTICAL_AFFIX_POOL).filter((d) => !usedKeys.has(d.key));
  while (affixes.length < count && pool.length > 0) {
    const idx = randInt(0, pool.length - 1);
    const def = pool.splice(idx, 1)[0];
    if (usedKeys.has(def.key)) continue;
    usedKeys.add(def.key);
    affixes.push({
      key: def.key,
      label: def.label,
      value: randInt(
        def.min + (tier - 1) * Math.floor(def.scalePerTier * 0.5),
        def.max + (tier - 1) * def.scalePerTier
      ),
      suffix: def.suffix,
    });
  }
  return affixes;
}

export function generateHoangKimWeapon(tier = 2): EquipmentItem {
  const tpl = ITEM_TEMPLATES.weapon;
  const name = tpl.goldNames[randInt(0, tpl.goldNames.length - 1)];
  const baseValue = randInt(26, 36) + tier * 9;
  const affixes = rollAffixesFromPools(tier + 1, randInt(3, 4), true);

  return {
    id: generateUniqueId('tp'),
    slot: 'weapon',
    slotLabel: PAPERDOLL_LABELS.weapon,
    name,
    rarity: 'gold',
    tier: Math.max(tier, 2),
    baseStat: tpl.baseStat,
    baseLabel: tpl.baseLabel,
    baseValue,
    affixes,
    price: 420 + tier * 150 + affixes.length * 90,
    locked: false,
    refine: 0,
  };
}

export function generateSetItem(setId: string | null = null, tier = 2): EquipmentItem {
  const setKeys = Object.keys(SET_DEFS);
  const chosenSet = SET_DEFS[setId || setKeys[randInt(0, setKeys.length - 1)]];
  const piece = chosenSet.pieces[randInt(0, chosenSet.pieces.length - 1)];
  const baseValue = piece.baseVal + (tier - 1) * (piece.baseStat.endsWith('Pct') ? 2 : 6);
  const affixes = rollAffixesFromPools(tier, randInt(3, 4), true);

  return {
    id: generateUniqueId('set'),
    slot: piece.slot,
    slotLabel: PAPERDOLL_LABELS[piece.slot] || piece.slotLabel,
    name: piece.name,
    rarity: 'mythic',
    setId: chosenSet.id,
    tier: Math.max(tier, 2),
    baseStat: piece.baseStat,
    baseLabel: piece.baseLabel,
    baseValue,
    affixes,
    price: 480 + tier * 160 + affixes.length * 95,
    locked: false,
    refine: 0,
  };
}

export function generateEquipment(tier: number, forceRare: boolean | string = false): EquipmentItem {
  const slotObj = EQUIP_SLOTS[randInt(0, EQUIP_SLOTS.length - 1)];
  const tpl = ITEM_TEMPLATES[slotObj.key];

  const r = Math.random();
  let rarity: EquipmentItem['rarity'] = 'white';
  if (typeof forceRare === 'string') {
    rarity = forceRare as EquipmentItem['rarity'];
  } else if (forceRare) {
    rarity = r < 0.45 ? 'purple' : 'blue';
  } else {
    const purpleChance = 0.14 + tier * 0.06;
    const blueChance = 0.42 + tier * 0.08;
    if (r < purpleChance) rarity = 'purple';
    else if (r < purpleChance + blueChance) rarity = 'blue';
  }

  const isRare = rarity !== 'white';
  const nameList = isRare ? tpl.blueNames : tpl.whiteNames;
  const baseName = nameList[randInt(0, nameList.length - 1)];
  const qualityPrefix = rarity === 'purple' ? '[Linh] ' : '';

  let baseValue = 0;
  const rareBonus = rarity === 'purple' ? 2 : rarity === 'blue' ? 1 : 0;
  if (tpl.baseStat === 'atk') baseValue = randInt(7, 13) + tier * 5 + rareBonus * 4;
  else if (tpl.baseStat === 'def') baseValue = randInt(4, 9) + tier * 3 + rareBonus * 3;
  else if (tpl.baseStat === 'maxHp') baseValue = randInt(28, 52) + tier * 18 + rareBonus * 16;
  else if (tpl.baseStat === 'maxMp') baseValue = randInt(16, 30) + tier * 12 + rareBonus * 10;
  else if (tpl.baseStat === 'fireDmg') baseValue = randInt(8, 16) + tier * 5 + rareBonus * 5;
  else if (tpl.baseStat === 'critPct') baseValue = randInt(3, 6) + tier * 2 + rareBonus * 2;
  else if (tpl.baseStat === 'moveSpeedPct') baseValue = randInt(12, 16) + tier * 2 + rareBonus * 2;

  let affixes: ItemAffix[] = [];
  if (rarity === 'blue') {
    affixes = rollAffixesFromPools(tier, randInt(1, 2), false);
  } else if (rarity === 'purple') {
    affixes = rollAffixesFromPools(tier, randInt(2, 3), true);
  }

  const price =
    rarity === 'purple'
      ? 140 + tier * 55 + affixes.length * 55
      : rarity === 'blue'
      ? 68 + tier * 38 + affixes.length * 42
      : 18 + tier * 10;

  return {
    id: generateUniqueId('eq'),
    slot: slotObj.key,
    slotLabel: PAPERDOLL_LABELS[slotObj.key] || slotObj.label,
    name: qualityPrefix + baseName,
    rarity,
    tier,
    baseStat: tpl.baseStat,
    baseLabel: tpl.baseLabel,
    baseValue,
    affixes,
    price,
    locked: false,
    refine: 0,
  };
}

export const CUSTOM_AFFIX_ORDER = [
  'atk', 'fireDmg', 'critPct', 'critDmgPct', 'armorPenPct',
  'atkSpeedPct', 'cdrPct', 'lifeStealPct', 'manaStealPct',
  'maxHp', 'def', 'elemResPct', 'maxMp',
];

export function getCustomAffixPool() {
  const byKey = new Map<string, any>();
  for (const d of BLUE_AFFIX_POOL.concat(TACTICAL_AFFIX_POOL)) {
    if (!byKey.has(d.key)) byKey.set(d.key, d);
  }
  return CUSTOM_AFFIX_ORDER.map((k) => byKey.get(k)).filter(Boolean);
}

export function getAffixTierRange(def: any, tier: number) {
  const min = def.min + (tier - 1) * Math.floor(def.scalePerTier * 0.5);
  const max = def.max + (tier - 1) * def.scalePerTier;
  return { min, max, lo: min, hi: max };
}

export function generateCustomSetItem(setId: string, slotKey: string, optKeys: string[], tier: number): EquipmentItem {
  const chosenSet = SET_DEFS[setId] || SET_DEFS.phan_thien;
  const piece = chosenSet.pieces.find((p: any) => p.slot === slotKey) || chosenSet.pieces[0];
  const baseValue = piece.baseVal + (tier - 1) * (piece.baseStat.endsWith('Pct') ? 2 : 6);
  const pool = getCustomAffixPool();
  const byKey = new Map(pool.map((d) => [d.key, d]));

  const affixes: ItemAffix[] = [];
  const used = new Set<string>();
  for (const k of optKeys || []) {
    if (used.has(k) || !byKey.has(k)) continue;
    used.add(k);
    const def = byKey.get(k);
    const { lo, hi } = getAffixTierRange(def, tier);
    const highMin = Math.round(lo + (hi - lo) * 0.55);
    affixes.push({
      key: def.key,
      label: def.label,
      value: randInt(highMin, hi),
      suffix: def.suffix,
    });
    if (affixes.length >= 4) break;
  }

  return {
    id: generateUniqueId('cset'),
    slot: piece.slot,
    slotLabel: PAPERDOLL_LABELS[piece.slot] || piece.slotLabel,
    name: piece.name,
    rarity: 'mythic',
    setId: chosenSet.id,
    tier: Math.max(tier, 2),
    baseStat: piece.baseStat,
    baseLabel: piece.baseLabel,
    baseValue,
    affixes,
    price: 560 + tier * 170 + affixes.length * 105,
    locked: false,
    refine: 0,
  };
}
