import { MAP_SIZE } from './constants';
import { clamp, generateUniqueId, rand } from './isoMath';
import { getMapDef } from './maps';

export const MONSTER_TYPES: any[] = [
  // MAP 1: Mộc Khê Trấn & Hắc Phong Trại (Cấp 1–9)
  { kind: 'hedgehog', name: 'Thích Đồn Thú', element: 'Mộc Linh', spriteKey: 'bandit', level: 1, tier: 1, maxHp: 1650, atk: 34, armor: 75, exp: 72, speed: 1.58, aggroRange: 3.5, attackRange: 1.05, attackCd: 1.32, dropChance: 0.78 },
  { kind: 'boar', name: 'Thiết Nha Trư', element: 'Hàn Thiết', spriteKey: 'boar', level: 3, tier: 2, maxHp: 3900, atk: 62, armor: 125, exp: 150, speed: 1.82, aggroRange: 4.0, attackRange: 1.15, attackCd: 1.22, dropChance: 0.84 },
  { kind: 'bandit', name: 'Hắc Phong Đạo Phỉ', element: 'U Ảnh', spriteKey: 'assassin', level: 6, tier: 3, maxHp: 9200, atk: 112, armor: 195, exp: 310, speed: 2.08, aggroRange: 4.6, attackRange: 1.28, attackCd: 1.12, dropChance: 0.9 },
  { kind: 'boss', name: 'Thủ Lĩnh Hắc Phong', isBoss: true, element: 'Hàn Thiết', spriteKey: 'boss', level: 8, tier: 4, maxHp: 58000, atk: 195, armor: 310, exp: 1650, speed: 1.9, aggroRange: 5.0, attackRange: 1.68, attackCd: 1.26, dropChance: 1.0 },
  // MAP 2: Xích Diệm Cốc (Cấp 10–18)
  { kind: 'flame_wolf', name: 'Xích Hỏa Yêu Lang', element: 'Mộc Linh', spriteKey: 'flameWolf', level: 10, tier: 4, maxHp: 18500, atk: 160, armor: 250, exp: 600, speed: 2.38, aggroRange: 4.9, attackRange: 1.25, attackCd: 1.05, dropChance: 0.9 },
  { kind: 'molten_guard', name: 'Viêm Giáp Ma Tướng', element: 'Hàn Thiết', spriteKey: 'moltenGuard', level: 13, tier: 5, maxHp: 34000, atk: 225, armor: 345, exp: 980, speed: 1.94, aggroRange: 4.7, attackRange: 1.4, attackCd: 1.2, dropChance: 0.93 },
  { kind: 'blood_blade', name: 'Huyết Ảnh Kiếm Khách', element: 'U Ảnh', spriteKey: 'assassin', tint: 'crimson', level: 15, tier: 6, maxHp: 48000, atk: 278, armor: 395, exp: 1380, speed: 2.34, aggroRange: 5.1, attackRange: 1.38, attackCd: 1.02, dropChance: 0.95 },
  { kind: 'boss_flame', name: 'Cổ Long Viêm Đế', isBoss: true, element: 'Hàn Thiết', spriteKey: 'flameEmperor', level: 18, tier: 7, maxHp: 175000, atk: 385, armor: 510, exp: 5200, speed: 2.06, aggroRange: 5.5, attackRange: 1.88, attackCd: 1.2, dropChance: 1.0 },
  // MAP 3: Kim Lôi Sơn Trang (Cấp 16–24)
  { kind: 'tk_guard', name: 'Kim Lôi Hộ Vệ', element: 'Hàn Thiết', spriteKey: 'assassin', tint: 'gold', level: 16, tier: 6, maxHp: 56000, atk: 315, armor: 445, exp: 1800, speed: 2.28, aggroRange: 5.1, attackRange: 1.4, attackCd: 1.04, dropChance: 0.95 },
  { kind: 'tk_golem', name: 'Kim Lôi Cơ Quan Nhân', element: 'Hàn Thiết', spriteKey: 'moltenGuard', tint: 'gold', level: 19, tier: 7, maxHp: 95000, atk: 395, armor: 560, exp: 2750, speed: 1.9, aggroRange: 4.9, attackRange: 1.5, attackCd: 1.18, dropChance: 0.97 },
  { kind: 'boss_tk', name: 'Kim Lôi Trang Chủ', isBoss: true, element: 'Hàn Thiết', spriteKey: 'flameEmperor', tint: 'gold', level: 22, tier: 8, maxHp: 340000, atk: 520, armor: 660, exp: 10500, speed: 2.16, aggroRange: 5.7, attackRange: 1.92, attackCd: 1.14, dropChance: 1.0 },
  // MAP 4: Huyết Ngục Thâm Uyên (Cấp 25–35)
  { kind: 'abyss_wolf', name: 'U Minh Huyết Lang', element: 'U Ảnh', spriteKey: 'flameWolf', tint: 'violet', level: 25, tier: 8, maxHp: 138000, atk: 485, armor: 690, exp: 3800, speed: 2.48, aggroRange: 5.3, attackRange: 1.32, attackCd: 1.0, dropChance: 0.97 },
  { kind: 'abyss_warden', name: 'Huyết Ngục Ma Tướng', isElite: true, element: 'Hàn Thiết', spriteKey: 'moltenGuard', tint: 'obsidian', level: 28, tier: 8, maxHp: 225000, atk: 590, armor: 810, exp: 5400, speed: 2.02, aggroRange: 5.1, attackRange: 1.52, attackCd: 1.14, dropChance: 0.99 },
  { kind: 'abyss_blade', name: 'Tu La Kiếm Ma', isElite: true, element: 'U Ảnh', spriteKey: 'assassin', tint: 'violet', level: 31, tier: 9, maxHp: 310000, atk: 695, armor: 900, exp: 7400, speed: 2.42, aggroRange: 5.5, attackRange: 1.46, attackCd: 0.96, dropChance: 1.0 },
  { kind: 'boss_abyss', name: 'Cửu U Ma Đế', isBoss: true, element: 'Hàn Thiết', spriteKey: 'flameEmperor', tint: 'violet', level: 35, tier: 9, maxHp: 860000, atk: 860, armor: 1040, exp: 20500, speed: 2.22, aggroRange: 5.9, attackRange: 1.98, attackCd: 1.1, dropChance: 1.0 },
  // MAP 5: Hàn Băng Tuyết Lĩnh (Cấp 36–46)
  { kind: 'frost_wolf', name: 'Tuyết Ảnh Yêu Lang', element: 'Mộc Linh', spriteKey: 'flameWolf', tint: 'frost', level: 36, tier: 10, maxHp: 265000, atk: 680, armor: 920, exp: 8800, speed: 2.52, aggroRange: 5.4, attackRange: 1.35, attackCd: 0.98, dropChance: 0.98 },
  { kind: 'frost_guard', name: 'Hàn Thiết Băng Vệ', isElite: true, element: 'Hàn Thiết', spriteKey: 'moltenGuard', tint: 'frost', level: 39, tier: 10, maxHp: 420000, atk: 830, armor: 1080, exp: 12800, speed: 2.08, aggroRange: 5.3, attackRange: 1.55, attackCd: 1.1, dropChance: 1.0 },
  { kind: 'frost_blade', name: 'Băng Hồn Kiếm Sứ', isElite: true, element: 'U Ảnh', spriteKey: 'assassin', tint: 'frost', level: 42, tier: 11, maxHp: 580000, atk: 960, armor: 1200, exp: 17200, speed: 2.48, aggroRange: 5.6, attackRange: 1.48, attackCd: 0.94, dropChance: 1.0 },
  { kind: 'boss_frost', name: 'Huyền Băng Kiếm Đế', isBoss: true, element: 'Hàn Thiết', spriteKey: 'flameEmperor', tint: 'frost', level: 46, tier: 11, maxHp: 1800000, atk: 1240, armor: 1380, exp: 42000, speed: 2.28, aggroRange: 6.0, attackRange: 2.02, attackCd: 1.06, dropChance: 1.0 },
  // MAP 6: Thiên Ma Cấm Đỉnh (Cấp 48–60)
  { kind: 'demon_hound', name: 'Phần Thiên Ma Lang', element: 'U Ảnh', spriteKey: 'flameWolf', tint: 'hellfire', level: 48, tier: 12, maxHp: 520000, atk: 1040, armor: 1260, exp: 20500, speed: 2.58, aggroRange: 5.5, attackRange: 1.38, attackCd: 0.94, dropChance: 1.0 },
  { kind: 'demon_titan', name: 'Hắc Viêm Ma Tướng', isElite: true, element: 'Hàn Thiết', spriteKey: 'moltenGuard', tint: 'hellfire', level: 52, tier: 12, maxHp: 820000, atk: 1260, armor: 1460, exp: 29500, speed: 2.14, aggroRange: 5.5, attackRange: 1.58, attackCd: 1.06, dropChance: 1.0 },
  { kind: 'demon_reaper', name: 'Thiên Ma Huyết Sát', isElite: true, element: 'U Ảnh', spriteKey: 'assassin', tint: 'hellfire', level: 56, tier: 13, maxHp: 1150000, atk: 1480, armor: 1620, exp: 39000, speed: 2.54, aggroRange: 5.8, attackRange: 1.52, attackCd: 0.9, dropChance: 1.0 },
  { kind: 'boss_demon', name: 'Thiên Ma Chí Tôn', isBoss: true, element: 'Hàn Thiết', spriteKey: 'flameEmperor', tint: 'hellfire', level: 60, tier: 13, maxHp: 3500000, atk: 1850, armor: 1880, exp: 96000, speed: 2.34, aggroRange: 6.2, attackRange: 2.08, attackCd: 1.02, dropChance: 1.0 },
];

export function createMonstersForMap(mapId: string): any[] {
  const md = getMapDef(mapId);
  if (md.isCity) return [];
  const cc = md.campCenter;
  const spawns: Array<[number, number, number]> = [];
  const addPack = (cx: number, cy: number, count: number, typeIdx: number, spread = 2.1) => {
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 + (cx + cy) * 0.3;
      const r = i === 0 ? 0.4 : spread;
      spawns.push([
        clamp(cx + Math.cos(ang) * r, 3, MAP_SIZE - 3),
        clamp(cy + Math.sin(ang) * r, 3, MAP_SIZE - 3),
        typeIdx,
      ]);
    }
  };

  if (mapId === 'xich_diem') {
    addPack(21.5, 36.2, 4, 4, 2.0);
    addPack(15.2, 31.4, 4, 4, 2.2);
    addPack(28.0, 35.4, 4, 4, 2.1);
    addPack(18.6, 24.5, 3, 4, 1.9);
    addPack(33.6, 27.2, 4, 5, 2.2);
    addPack(26.4, 21.8, 4, 5, 2.2);
    addPack(38.8, 33.4, 4, 5, 2.3);
    addPack(34.5, 40.6, 3, 5, 2.0);
    addPack(37.4, 16.2, 3, 6, 1.9);
    addPack(37.8, 9.4, 4, 6, 2.0);
    addPack(49.2, 15.6, 4, 6, 2.1);
    addPack(47.6, 7.8, 3, 6, 1.9);
    spawns.push([cc.wx, cc.wy, 7]);
  } else if (mapId === 'tang_kiem') {
    addPack(21.5, 35.8, 4, 8, 2.0);
    addPack(15.5, 31.0, 4, 8, 2.2);
    addPack(28.2, 35.2, 4, 8, 2.1);
    addPack(19.0, 24.2, 4, 8, 2.0);
    addPack(33.4, 27.0, 4, 9, 2.2);
    addPack(26.8, 21.6, 4, 9, 2.2);
    addPack(38.6, 33.0, 4, 9, 2.3);
    addPack(37.6, 15.8, 3, 9, 2.0);
    addPack(48.8, 15.6, 3, 9, 2.0);
    spawns.push([cc.wx, cc.wy, 10]);
  } else if (mapId === 'huyet_nguc') {
    addPack(21.5, 36.2, 4, 11, 2.0);
    addPack(15.2, 31.4, 4, 11, 2.2);
    addPack(28.0, 35.4, 4, 11, 2.1);
    addPack(18.6, 24.5, 3, 11, 1.9);
    addPack(33.6, 27.2, 3, 12, 2.2);
    addPack(26.4, 21.8, 3, 12, 2.2);
    addPack(38.8, 33.4, 3, 12, 2.3);
    addPack(34.5, 40.6, 3, 12, 2.0);
    addPack(37.4, 16.2, 3, 13, 2.0);
    addPack(37.8, 9.4, 3, 13, 2.0);
    addPack(49.2, 15.6, 3, 13, 2.1);
    addPack(47.6, 7.8, 3, 13, 1.9);
    spawns.push([cc.wx, cc.wy, 14]);
  } else if (mapId === 'bang_phong') {
    addPack(21.5, 36.0, 4, 15, 2.0);
    addPack(15.2, 31.2, 4, 15, 2.2);
    addPack(28.0, 35.2, 4, 15, 2.1);
    addPack(18.8, 24.4, 3, 15, 1.9);
    addPack(33.5, 27.0, 3, 16, 2.2);
    addPack(26.6, 21.6, 3, 16, 2.2);
    addPack(38.6, 33.2, 3, 16, 2.3);
    addPack(34.4, 40.4, 3, 16, 2.0);
    addPack(37.4, 16.0, 3, 17, 2.0);
    addPack(37.8, 9.4, 3, 17, 2.0);
    addPack(49.0, 15.6, 3, 17, 2.1);
    addPack(47.4, 7.8, 3, 17, 1.9);
    spawns.push([cc.wx, cc.wy, 18]);
  } else if (mapId === 'thien_ma') {
    addPack(21.5, 36.2, 4, 19, 2.0);
    addPack(15.2, 31.4, 4, 19, 2.2);
    addPack(28.0, 35.4, 4, 19, 2.1);
    addPack(18.6, 24.5, 3, 19, 1.9);
    addPack(33.6, 27.2, 3, 20, 2.2);
    addPack(26.4, 21.8, 3, 20, 2.2);
    addPack(38.8, 33.4, 3, 20, 2.3);
    addPack(34.5, 40.6, 3, 20, 2.0);
    addPack(37.4, 16.2, 3, 21, 2.0);
    addPack(37.8, 9.4, 3, 21, 2.0);
    addPack(49.2, 15.6, 3, 21, 2.1);
    addPack(47.6, 7.8, 3, 21, 1.9);
    spawns.push([cc.wx, cc.wy, 22]);
  } else {
    addPack(21.5, 36.2, 3, 0, 1.9);
    addPack(15.2, 31.8, 4, 0, 2.2);
    addPack(27.8, 35.8, 4, 0, 2.1);
    addPack(18.6, 24.5, 3, 0, 1.9);
    addPack(33.6, 27.2, 4, 1, 2.2);
    addPack(26.4, 21.8, 4, 1, 2.2);
    addPack(38.8, 33.4, 4, 1, 2.3);
    addPack(34.5, 40.6, 3, 1, 2.0);
    addPack(37.4, 16.2, 3, 2, 1.9);
    addPack(37.8, 9.4, 4, 2, 2.0);
    addPack(49.2, 15.6, 4, 2, 2.1);
    addPack(47.6, 7.8, 3, 2, 1.9);
    spawns.push([cc.wx, cc.wy, 3]);
  }

  return spawns.map(([sx, sy, typeIdx]) => {
    const tpl = MONSTER_TYPES[typeIdx];
    return {
      id: generateUniqueId('mob'),
      kind: tpl.kind,
      name: tpl.name,
      isBoss: !!tpl.isBoss,
      isElite: !!tpl.isElite,
      element: tpl.element,
      spriteKey: tpl.spriteKey || 'bandit',
      tint: tpl.tint || '',
      level: tpl.level,
      tier: tpl.tier,
      homeX: sx,
      homeY: sy,
      wx: sx,
      wy: sy,
      maxHp: tpl.maxHp,
      hp: tpl.maxHp,
      atk: tpl.atk,
      armor: tpl.armor,
      exp: tpl.exp,
      speed: tpl.speed,
      aggroRange: tpl.aggroRange,
      attackRange: tpl.attackRange,
      attackCd: tpl.attackCd,
      dropChance: tpl.dropChance,
      cdTimer: 0,
      burnTimer: 0,
      burnTick: 0,
      wanderTimer: rand(0.5, 3.0),
      wanderTarget: null,
      facing: rand(0, Math.PI * 2),
      walkCycle: rand(0, 6),
      hitFlash: 0,
      attackAnim: 0,
      alive: true,
      respawnTimer: 0,
      aggro: false,
    };
  });
}
