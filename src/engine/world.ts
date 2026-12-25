import { Sound } from '../audio/sound';
import { HALF_H, HALF_W, MAP_SIZE, TILE_H, TILE_W } from '../shared/constants';
import { distToSeg, isoToScreen } from '../shared/isoMath';
import { isDirtPathForMap, WORLD_MAPS } from '../shared/maps';
import { createMonstersForMap } from '../shared/monsters';
import { AssetManifest, loadPrebakedSprite } from '../render/assetManager';
import {
  bossPoses,
  clickIndicators,
  ctx,
  entitySprites,
  getCampCenter,
  getCurrentMapDef,
  getTownCenter,
  groundLoots,
  groundTex,
  heroPoses,
  hooks,
  ICON_ART_CANVASES,
  ICON_ART_URLS,
  minimapCanvas,
  minimapTerrainCache,
  monsters,
  npcs,
  npcSprites,
  particles,
  projectiles,
  props,
  pushLog,
  shockwaves,
  spawnBurstParticles,
  state,
  tiles,
  tileSprites,
  vfxEffects,
  vfxSprites,
  worldState,
} from './runtime';

export function isDirtPath(x: number, y: number): boolean {
  return isDirtPathForMap(worldState.activeMapId, x, y);
}

export function generateMap(): void {
  const md = getCurrentMapDef();
  const tc = md.townCenter;
  const cc = md.campCenter;
  worldState.townCenter.wx = tc.wx;
  worldState.townCenter.wy = tc.wy;
  worldState.campCenter.wx = cc.wx;
  worldState.campCenter.wy = cc.wy;

  tiles.length = 0;
  props.length = 0;
  const activeMapId = worldState.activeMapId;

  // Dedicated Imperial Capital City (Thiên Đô Thành — 100% Safe Zone, 8 NPCs)
  if (md.isCity) {
    npcs.length = 0;
    npcs.push(
      { id: 'npc_sect_master', kind: 'sect_master', name: 'Chưởng Môn Sứ Giả', title: 'Ngũ Đại Tông Môn · Phúc Lợi', wx: 26.2, wy: 24.6 },
      { id: 'npc_elder', kind: 'story_elder', name: 'Lý Trưởng Lão', title: 'Sứ Giả Sơn Hà · Cốt Truyện (J)', wx: 32.8, wy: 24.6 },
      { id: 'npc_xaphu', kind: 'xaphu', name: 'Xa Phu Dịch Chuyển', title: 'Ra Bãi Luyện Công (M)', wx: 30.0, wy: 36.2 },
      { id: 'npc_innkeeper', kind: 'innkeeper', name: 'Chưởng Quầy Tửu Lâu', title: 'Hồi Đầy 100% · Rượu Anh Hùng', wx: 23.0, wy: 29.2 },
      { id: 'npc_apothecary', kind: 'apothecary', name: 'Chủ Tiệm Thuốc', title: 'Dược Phẩm · Mua Thuốc Nhanh', wx: 23.0, wy: 34.8 },
      { id: 'npc_blacksmith', kind: 'blacksmith', name: 'Thợ Rèn', title: 'Cường Hóa +12 · Khảm Linh Thạch', wx: 36.8, wy: 28.6 },
      { id: 'npc_warehouse', kind: 'warehouse', name: 'Thủ Khố Thiên Đô', title: 'Rương Chứa Đồ 24 Ô', wx: 36.8, wy: 34.4 },
      { id: 'npc_arena_master', kind: 'arena_master', name: 'Tổng Quản Lôi Đài', title: 'Chiến Lực · Thưởng Cảnh Giới', wx: 41.8, wy: 31.2 }
    );

    for (let y = 0; y < MAP_SIZE; y++) {
      const row: any[] = [];
      for (let x = 0; x < MAP_SIZE; x++) {
        const seed = ((x * 73856093) ^ (y * 19349663)) & 255;
        const onAve = Math.abs(x - 30) <= 3.2 || Math.abs(y - 30) <= 3.2;
        const inSquare = Math.hypot(x - 30, y - 30) <= 10.5;
        const isWall = x <= 7 || x >= MAP_SIZE - 8 || y <= 7 || y >= MAP_SIZE - 8;
        const type = isWall ? 4 : inSquare ? 3 : onAve ? 2 : 0;
        row.push({ type, seed, variant: seed & 3 });
      }
      tiles.push(row);
    }

    // 1. Grand Landmarks: Imperial Palace (North), Martial Arena (East), Workshops (West/East)
    props.push({ kind: 'palace', wx: 29.5, wy: 18.8, radius: 2.3 });
    props.push({ kind: 'arenaPlatform', wx: 46.2, wy: 31.2, radius: 0 });
    props.push({ kind: 'apothecaryStall', wx: 19.2, wy: 34.4, radius: 1.25 });
    props.push({ kind: 'forgeStation', wx: 40.4, wy: 26.8, radius: 1.25 });

    // 2. 4 Grand Paifang City Gates (walk-through)
    props.push({ kind: 'paifang', wx: 30.0, wy: 43.0, radius: 0 });
    props.push({ kind: 'paifang', wx: 30.0, wy: 11.8, radius: 0 });
    props.push({ kind: 'paifang', wx: 14.5, wy: 30.0, radius: 0 });
    props.push({ kind: 'paifang', wx: 52.0, wy: 30.0, radius: 0 });

    // 3. Imperial Lotus Ponds flanking the South & North gardens
    [
      [22.4, 41.2], [37.6, 41.2], [19.8, 21.8], [40.2, 21.8],
    ].forEach(([wx, wy]) => {
      props.push({ kind: 'pond', wx, wy, radius: 1.8 });
    });

    // 4. Blooming Peach Blossom Trees lining avenues & gardens
    [
      [25.6, 42.0, 1.15], [34.4, 42.0, 1.15], [25.6, 37.8, 1.05], [34.4, 37.8, 1.05],
      [18.2, 26.2, 1.16], [18.2, 38.6, 1.12], [41.8, 22.8, 1.14], [42.6, 38.2, 1.16],
      [23.2, 17.5, 1.2], [36.2, 17.5, 1.2], [16.5, 18.5, 1.1], [45.0, 19.5, 1.12],
      [17.5, 45.2, 1.15], [43.5, 44.5, 1.15], [50.2, 25.0, 1.12], [50.2, 36.8, 1.12],
    ].forEach(([wx, wy, scale], idx) => {
      props.push({ kind: 'peachTree', wx, wy, scale, phase: idx * 0.9, radius: 0.7 });
    });

    // 5. Golden Ceremonial Sword Pillars & Palace Lanterns lining the Imperial Square
    [
      [26.2, 26.8], [33.8, 26.8], [26.2, 34.2], [33.8, 34.2],
      [26.2, 39.8], [33.8, 39.8], [20.4, 27.6], [20.4, 32.4],
      [39.8, 32.6], [42.6, 28.0], [42.6, 34.4], [49.4, 28.2], [49.4, 34.2],
    ].forEach(([wx, wy], i) => {
      props.push({ kind: 'lantern', wx, wy, phase: i * 1.1, fire: false, radius: 0.32 });
    });
    [
      [24.4, 22.8], [35.0, 22.8], [43.5, 27.2], [43.5, 35.2],
    ].forEach(([wx, wy], i) => {
      props.push({ kind: 'swordPillar', wx, wy, phase: i, scale: 0.92, radius: 0.5 });
    });

    // 6. Wildflower borders & district steles
    [
      [25.0, 44.2], [35.2, 44.2], [19.0, 24.4], [41.2, 24.8], [21.5, 38.4], [38.8, 38.4],
    ].forEach(([wx, wy], i) => {
      props.push({ kind: 'flowerPatch', wx, wy, phase: i, radius: 0 });
    });

    // Perimeter city stone wall crags/fences along outer edge
    for (let i = 10; i <= 50; i += 4) {
      if (Math.abs(i - 30) > 4) {
        props.push({ kind: 'fence', wx: i, wy: 9.5, angle: 0, radius: 0.45 });
        props.push({ kind: 'fence', wx: i, wy: 50.5, angle: 0, radius: 0.45 });
        props.push({ kind: 'fence', wx: 9.5, wy: i, angle: Math.PI * 0.5, radius: 0.45 });
        props.push({ kind: 'fence', wx: 54.5, wy: i, angle: Math.PI * 0.5, radius: 0.45 });
      }
    }

    props.push({ kind: 'stele', wx: 32.6, wy: 30.0, label: 'Quảng Trường Thiên Đô', radius: 0.35 });
    props.push({ kind: 'stele', wx: 44.2, wy: 29.4, label: 'Lôi Đài Tỷ Võ', radius: 0.35 });
    props.push({ kind: 'stele', wx: 21.6, wy: 27.2, label: 'Tửu Lâu Giang Hồ', radius: 0.35 });
    return;
  }

  // Standard 4 Camp NPCs on Wild Training Maps
  npcs.length = 0;
  npcs.push(
    { id: 'npc_apothecary', kind: 'apothecary', name: 'Chủ Tiệm Thuốc', title: 'Dược Phẩm · Mua Thuốc Nhanh', wx: tc.wx - 2.6, wy: tc.wy - 2.2 },
    { id: 'npc_blacksmith', kind: 'blacksmith', name: 'Thợ Rèn', title: 'Cường Hóa +12 · Khảm Linh Thạch', wx: tc.wx + 2.8, wy: tc.wy - 2.2 },
    { id: 'npc_xaphu', kind: 'xaphu', name: 'Xa Phu Dịch Chuyển', title: 'Chuyển Map Luyện Công (M)', wx: tc.wx + 3.6, wy: tc.wy + 1.8 },
    { id: 'npc_elder', kind: 'story_elder', name: 'Lý Trưởng Lão', title: 'Sứ Giả Sơn Hà · Cốt Truyện (J)', wx: tc.wx - 3.4, wy: tc.wy + 2.0 }
  );

  for (let y = 0; y < MAP_SIZE; y++) {
    const row: any[] = [];
    for (let x = 0; x < MAP_SIZE; x++) {
      const seed = ((x * 73856093) ^ (y * 19349663)) & 255;
      const dTown = Math.hypot(x - tc.wx, y - tc.wy);
      const dCamp = Math.hypot(x - cc.wx, y - cc.wy);
      let type = seed % 3 === 0 ? 1 : 0;

      if (dTown <= 7.8) {
        type = 3;
      } else if (dCamp <= 10.6) {
        type = dCamp > 6.8 && isDirtPath(x, y) ? 2 : 4;
      } else if (isDirtPath(x, y)) {
        type = 2;
      }
      row.push({ type, seed, variant: seed & 3 });
    }
    tiles.push(row);
  }

  const isClearForProp = (wx: number, wy: number, minRoad = 2.1) => {
    if (wx < 2.2 || wy < 2.2 || wx > MAP_SIZE - 2.4 || wy > MAP_SIZE - 2.4) return false;
    if (Math.hypot(wx - tc.wx, wy - tc.wy) < 6.4) return false;
    if (Math.hypot(wx - cc.wx, wy - cc.wy) < 5.6) return false;
    if (Math.hypot(wx - 30, wy - 30) < 3.5) return false;
    if (isDirtPath(Math.round(wx), Math.round(wy)) && minRoad > 0) return false;
    return true;
  };

  // 1. Safe town perimeter & workshops
  for (let i = 0; i < 24; i++) {
    const ang = (i / 24) * Math.PI * 2;
    const fx = tc.wx + Math.cos(ang) * 8.4;
    const fy = tc.wy + Math.sin(ang) * 8.4;
    if (distToSeg(fx, fy, tc.wx, tc.wy, 27, 37) < 2.5) continue;
    if (fx > 1.5 && fy > 1.5 && fx < MAP_SIZE - 1.5 && fy < MAP_SIZE - 1.5) {
      props.push({ kind: 'fence', wx: fx, wy: fy, angle: ang + Math.PI * 0.5, radius: 0.42 });
    }
  }
  const isFireMap = activeMapId === 'xich_diem' || activeMapId === 'thien_ma';
  const lanternKind =
    activeMapId === 'huyet_nguc'
      ? 'ghostLantern'
      : activeMapId === 'bang_phong'
        ? 'iceLantern'
        : 'lantern';

  [
    [-5.0, -4.6], [5.0, -1.0], [-3.8, 3.2], [3.8, 3.2],
    [2.4, -6.9], [5.9, -4.7],
  ].forEach(([dx, dy], i) => {
    props.push({
      kind: lanternKind,
      wx: tc.wx + dx,
      wy: tc.wy + dy,
      phase: i * 1.3,
      fire: isFireMap,
      radius: 0.35,
    });
  });
  props.push({ kind: 'apothecaryStall', wx: tc.wx - 4.6, wy: tc.wy - 2.0, radius: 1.25 });
  props.push({ kind: 'forgeStation', wx: tc.wx + 4.1, wy: tc.wy - 4.4, radius: 1.25 });

  // Signature Safe-Zone Landmarks per VLTK 2 Biome
  if (activeMapId === 'moc_khe') {
    // Wuxia village archway at north-east town gate + serene lotus pond & wildflower meadows
    props.push({ kind: 'paifang', wx: tc.wx + 4.2, wy: tc.wy - 8.2, radius: 0 });
    props.push({ kind: 'pond', wx: tc.wx - 8.2, wy: tc.wy + 3.2, radius: 1.8 });
    props.push({ kind: 'pond', wx: 23.2, wy: 36.0, radius: 1.8 });
    [
      [15.4, 43.2], [25.0, 44.5], [22.4, 54.6], [14.8, 52.0], [27.5, 36.2], [18.2, 33.4], [34.0, 29.0],
    ].forEach(([wx, wy], i) => {
      props.push({ kind: 'flowerPatch', wx, wy, phase: i, radius: 0 });
    });
    [
      [13.4, 45.2, 1.15], [14.2, 54.4, 1.12], [26.8, 53.6, 1.18],
      [26.2, 41.2, 1.05], [11.0, 49.6, 1.2], [20.5, 56.8, 1.1],
    ].forEach(([wx, wy, scale], idx) => {
      props.push({ kind: 'tree', wx, wy, scale, phase: idx * 0.9, radius: 0.72 });
    });
  } else if (activeMapId === 'xich_diem') {
    // Volcanic lava pools, charred dead trunks & magma crags
    props.push({ kind: 'lavaPool', wx: tc.wx - 8.4, wy: tc.wy + 2.4, radius: 1.7 });
    props.push({ kind: 'lavaPool', wx: 24.5, wy: 35.2, radius: 1.7 });
    props.push({ kind: 'lavaPool', wx: 35.8, wy: 24.4, radius: 1.7 });
    props.push({ kind: 'lavaPool', wx: 18.8, wy: 25.0, radius: 1.7 });
    [
      [11.2, 44.5, 1.22], [11.8, 53.5, 1.18], [25.6, 52.8, 1.24], [24.5, 41.0, 1.15],
    ].forEach(([wx, wy, scale], idx) => {
      props.push({ kind: idx % 2 === 0 ? 'cliff' : 'deadTree', wx, wy, scale, phase: idx * 1.1, radius: 0.8 });
    });
  } else if (activeMapId === 'tang_kiem') {
    // Kim Lôi Sơn Trang — Imperial archway, crimson maple grove & golden lightning sword pillars
    props.push({ kind: 'paifang', wx: tc.wx + 4.2, wy: tc.wy - 8.2, radius: 0 });
    props.push({ kind: 'swordPillar', wx: tc.wx - 5.2, wy: tc.wy - 7.4, radius: 0.55 });
    props.push({ kind: 'swordPillar', wx: tc.wx + 7.2, wy: tc.wy - 3.6, radius: 0.55 });
    props.push({ kind: 'swordPillar', wx: 27.6, wy: 27.6, radius: 0.55 });
    props.push({ kind: 'swordPillar', wx: 32.4, wy: 32.4, radius: 0.55 });
    [
      [12.4, 44.4, 1.16], [26.0, 52.8, 1.14], [13.2, 54.2, 1.12], [25.8, 41.4, 1.1],
    ].forEach(([wx, wy, scale], idx) => {
      props.push({ kind: 'mapleTree', wx, wy, scale, phase: idx * 1.1, radius: 0.72 });
    });
  } else if (activeMapId === 'huyet_nguc') {
    // Huyết Ngục Thâm Uyên — Cursed violet soul pools, glowing amethyst crystals & withered trees
    props.push({ kind: 'bloodPool', wx: tc.wx - 8.2, wy: tc.wy + 2.8, radius: 1.7 });
    props.push({ kind: 'bloodPool', wx: 24.4, wy: 34.8, radius: 1.7 });
    props.push({ kind: 'bloodPool', wx: 35.4, wy: 24.2, radius: 1.7 });
    [
      [11.4, 44.5, 1.15], [25.6, 52.4, 1.12], [12.0, 53.5, 1.18], [24.6, 41.2, 1.1],
    ].forEach(([wx, wy, scale], idx) => {
      props.push({ kind: idx % 2 === 0 ? 'soulCrystal' : 'deadTree', wx, wy, scale, phase: idx * 1.3, radius: 0.75 });
    });
  } else if (activeMapId === 'bang_phong') {
    // Hàn Băng Tuyết Lĩnh — Snow-capped pines, glacier ice crystals & frozen ancient swords
    props.push({ kind: 'iceSword', wx: tc.wx - 4.8, wy: tc.wy - 7.6, radius: 0.5 });
    props.push({ kind: 'iceSword', wx: tc.wx + 7.0, wy: tc.wy - 3.6, radius: 0.5 });
    props.push({ kind: 'iceSword', wx: 27.4, wy: 28.0, radius: 0.5 });
    props.push({ kind: 'iceSword', wx: 32.8, wy: 32.2, radius: 0.5 });
    [
      [12.4, 44.4, 1.16], [26.0, 52.8, 1.14], [13.2, 54.2, 1.12], [25.8, 41.2, 1.08],
    ].forEach(([wx, wy, scale], idx) => {
      props.push({ kind: idx % 3 === 0 ? 'iceCrystal' : 'snowPine', wx, wy, scale, phase: idx * 1.1, radius: 0.72 });
    });
  } else {
    // Thiên Ma Cấm Đỉnh — Demon obelisks, abyssal lava rifts & obsidian crags
    props.push({ kind: 'lavaPool', wx: tc.wx - 8.4, wy: tc.wy + 2.6, radius: 1.7 });
    props.push({ kind: 'lavaPool', wx: 24.8, wy: 35.4, radius: 1.7 });
    props.push({ kind: 'lavaPool', wx: 36.2, wy: 24.0, radius: 1.7 });
    props.push({ kind: 'demonObelisk', wx: tc.wx - 4.8, wy: tc.wy - 7.4, radius: 0.55 });
    props.push({ kind: 'demonObelisk', wx: tc.wx + 6.8, wy: tc.wy - 3.8, radius: 0.55 });
    [
      [11.2, 44.5, 1.22], [11.8, 53.5, 1.18], [25.6, 52.8, 1.24], [24.5, 41.0, 1.15],
    ].forEach(([wx, wy, scale]) => {
      props.push({ kind: 'cliff', wx, wy, scale, radius: 0.85 });
    });
  }
  props.push({ kind: 'stele', wx: tc.wx + 2.8, wy: tc.wy - 5.8, label: md.safeName, radius: 0.4 });

  // 2. Mid training zone scenic props (unique composition per map)
  const midSpots = [
    [11.2, 36.4, 1.14], [14.5, 24.8, 1.18], [9.4, 28.2, 1.12], [19.2, 18.6, 1.15],
    [23.5, 29.4, 1.02], [24.8, 15.2, 1.16], [30.8, 19.6, 1.05], [36.2, 27.4, 1.08],
    [42.5, 25.8, 1.16], [46.2, 31.5, 1.2], [44.8, 42.4, 1.12], [35.4, 44.8, 1.15],
    [29.2, 42.6, 1.04], [18.5, 38.8, 1.06], [10.8, 17.5, 1.2], [31.5, 9.8, 1.12],
    [49.5, 39.2, 1.18], [39.2, 49.8, 1.14], [52.2, 26.8, 1.15], [13.5, 12.4, 1.1],
  ];
  midSpots.forEach(([wx, wy, scale], idx) => {
    if (!isClearForProp(wx, wy, 1.8)) return;
    if (activeMapId === 'xich_diem') {
      if (idx % 4 === 0) props.push({ kind: 'lantern', wx, wy, phase: idx * 1.2, fire: true, radius: 0.35 });
      else if (idx % 4 === 1) props.push({ kind: 'deadTree', wx, wy, scale, phase: idx * 1.1, radius: 0.72 });
      else props.push({ kind: 'cliff', wx, wy, scale: scale * 1.05, radius: 0.82 });
    } else if (activeMapId === 'tang_kiem') {
      if (idx % 4 === 0) props.push({ kind: 'swordPillar', wx, wy, phase: idx * 1.1, radius: 0.55 });
      else if (idx % 4 === 1) props.push({ kind: 'lantern', wx, wy, phase: idx * 1.1, fire: false, radius: 0.35 });
      else props.push({ kind: 'mapleTree', wx, wy, scale, phase: idx * 1.15, radius: 0.72 });
    } else if (activeMapId === 'huyet_nguc') {
      if (idx % 4 === 0) props.push({ kind: 'ghostLantern', wx, wy, phase: idx * 1.2, radius: 0.35 });
      else if (idx % 4 === 1) props.push({ kind: 'soulCrystal', wx, wy, scale: scale * 1.05, phase: idx * 1.1, radius: 0.65 });
      else if (idx % 4 === 2) props.push({ kind: 'deadTree', wx, wy, scale, phase: idx * 1.1, radius: 0.72 });
      else props.push({ kind: 'cliff', wx, wy, scale, radius: 0.82 });
    } else if (activeMapId === 'bang_phong') {
      if (idx % 4 === 0) props.push({ kind: 'iceLantern', wx, wy, phase: idx * 1.1, radius: 0.35 });
      else if (idx % 4 === 1) props.push({ kind: 'iceCrystal', wx, wy, scale, phase: idx * 1.2, radius: 0.65 });
      else if (idx % 4 === 2) props.push({ kind: 'iceSword', wx, wy, scale: 0.95, phase: idx, radius: 0.5 });
      else props.push({ kind: 'snowPine', wx, wy, scale, phase: idx * 1.15, radius: 0.72 });
    } else if (activeMapId === 'thien_ma') {
      if (idx % 4 === 0) props.push({ kind: 'demonObelisk', wx, wy, phase: idx * 1.2, radius: 0.55 });
      else if (idx % 4 === 1) props.push({ kind: 'lantern', wx, wy, phase: idx * 1.2, fire: true, radius: 0.35 });
      else props.push({ kind: 'cliff', wx, wy, scale: scale * 1.1, radius: 0.85 });
    } else {
      props.push({ kind: 'tree', wx, wy, scale, phase: idx * 1.15 + 0.4, radius: 0.72 });
    }
  });

  const meadowRocks = [
    [17.4, 34.2, 0.95], [25.6, 26.2, 0.9], [34.4, 32.8, 1.05],
    [38.5, 23.4, 1.0], [21.8, 21.4, 0.92], [32.2, 38.6, 0.95],
    [13.8, 29.6, 1.0], [44.2, 35.4, 1.08],
  ];
  meadowRocks.forEach(([wx, wy, scale], idx) => {
    const rockKind =
      activeMapId === 'bang_phong'
        ? idx % 2 === 0 ? 'iceCrystal' : 'rock'
        : activeMapId === 'huyet_nguc'
          ? idx % 2 === 0 ? 'soulCrystal' : 'cliff'
          : isFireMap
            ? 'cliff'
            : 'rock';
    props.push({ kind: rockKind, wx, wy, scale, phase: idx, radius: 0.55 });
  });
  [[28.2, 28.2], [31.8, 31.8]].forEach(([wx, wy], i) => {
    props.push({ kind: lanternKind, wx, wy, phase: i * 1.9, fire: isFireMap, radius: 0.35 });
  });
  props.push({ kind: 'stele', wx: 28.4, wy: 31.6, label: md.midName, radius: 0.4 });

  // 3. Boss arena perimeter (themed per biome)
  for (let i = 0; i < 26; i++) {
    const ang = (i / 26) * Math.PI * 2;
    const rx = cc.wx + Math.cos(ang) * 11.4;
    const ry = cc.wy + Math.sin(ang) * 11.4;
    if (distToSeg(rx, ry, 36, 21, cc.wx, cc.wy) < 2.8) continue;
    if (rx > 1.8 && ry > 1.8 && rx < MAP_SIZE - 1.8 && ry < MAP_SIZE - 1.8) {
      if (activeMapId === 'bang_phong') {
        props.push({ kind: i % 2 === 0 ? 'iceCrystal' : 'snowPine', wx: rx, wy: ry, scale: 1.12 + (i % 3) * 0.1, phase: i * 0.7, radius: 0.75 });
      } else if (activeMapId === 'tang_kiem') {
        props.push({ kind: i % 3 === 0 ? 'swordPillar' : 'mapleTree', wx: rx, wy: ry, scale: 1.12 + (i % 3) * 0.1, phase: i * 0.7, radius: 0.72 });
      } else if (activeMapId === 'huyet_nguc') {
        props.push({ kind: i % 2 === 0 ? 'soulCrystal' : 'cliff', wx: rx, wy: ry, scale: 1.15 + (i % 3) * 0.14, phase: i * 0.7, radius: 0.82 });
      } else if (activeMapId === 'thien_ma') {
        props.push({ kind: i % 3 === 0 ? 'demonObelisk' : 'cliff', wx: rx, wy: ry, scale: 1.16 + (i % 3) * 0.15, phase: i * 0.7, radius: 0.85 });
      } else if (isFireMap || i % 2 === 0) {
        props.push({ kind: 'cliff', wx: rx, wy: ry, scale: 1.15 + (i % 3) * 0.16, radius: 0.85 });
      } else {
        props.push({ kind: 'tree', wx: rx, wy: ry, scale: 1.12 + (i % 3) * 0.1, phase: i * 0.7, radius: 0.72 });
      }
    }
  }
  [
    [-4.2, 2.4], [-1.4, 5.2], [-2.8, -2.8], [3.2, -2.8], [3.2, 3.2], [-5.8, 6.6],
  ].forEach(([dx, dy], i) => {
    const bossLampKind =
      activeMapId === 'bang_phong'
        ? 'iceLantern'
        : activeMapId === 'huyet_nguc'
          ? 'ghostLantern'
          : 'lantern';
    props.push({ kind: bossLampKind, wx: cc.wx + dx, wy: cc.wy + dy, phase: i * 1.6, fire: bossLampKind === 'lantern', radius: 0.35 });
  });
  props.push({ kind: 'stele', wx: cc.wx - 5.4, wy: cc.wy + 5.4, label: md.bossName, radius: 0.4 });
}

export function buildTerrainCache(): void {
  const padX = 4;
  const padY = 6;
  const cw = TILE_W + padX * 2;
  const ch = TILE_H + padY * 2;
  const cx = cw * 0.5;
  const cy = ch * 0.5;

  if (!tileSprites[0]) {
    for (let type = 0; type <= 4; type++) {
      tileSprites[type] = [];
      for (let v = 0; v < 4; v++) {
        const c = document.createElement('canvas');
        c.width = cw;
        c.height = ch;
        const tctx = c.getContext('2d')!;
        const seed = (type * 53 + v * 97 + 17) & 255;
        const shade = (v - 1.5) * 4;

        tctx.beginPath();
        tctx.moveTo(cx, cy - HALF_H);
        tctx.lineTo(cx + HALF_W, cy);
        tctx.lineTo(cx, cy + HALF_H);
        tctx.lineTo(cx - HALF_W, cy);
        tctx.closePath();

        if (type === 3) {
          const b = Math.round(166 + shade);
          tctx.fillStyle = `rgb(${b}, ${b - 8}, ${b - 22})`;
        } else if (type === 4) {
          const b = Math.round(44 + shade * 0.7);
          tctx.fillStyle = `rgb(${b + 6}, ${b + 2}, ${b + 4})`;
        } else if (type === 2) {
          tctx.fillStyle = `rgb(${Math.round(134 + shade)}, ${Math.round(104 + shade)}, ${Math.round(69 + shade * 0.7)})`;
        } else if (type === 1) {
          tctx.fillStyle = `rgb(${Math.round(50 + shade)}, ${Math.round(82 + shade)}, ${Math.round(44 + shade * 0.6)})`;
        } else {
          tctx.fillStyle = `rgb(${Math.round(62 + shade)}, ${Math.round(97 + shade)}, ${Math.round(50 + shade * 0.6)})`;
        }
        tctx.fill();

        if (type === 3) {
          tctx.strokeStyle = 'rgba(232, 224, 206, 0.32)';
          tctx.beginPath();
          tctx.moveTo(cx - HALF_W * 0.5, cy - HALF_H * 0.5);
          tctx.lineTo(cx + HALF_W * 0.5, cy + HALF_H * 0.5);
          tctx.moveTo(cx + HALF_W * 0.5, cy - HALF_H * 0.5);
          tctx.lineTo(cx - HALF_W * 0.5, cy + HALF_H * 0.5);
          tctx.stroke();
        } else if (type === 4) {
          tctx.strokeStyle = 'rgba(20, 16, 22, 0.48)';
          tctx.lineWidth = 1;
          tctx.beginPath();
          tctx.moveTo(cx - 10 + v * 3, cy - 3);
          tctx.lineTo(cx + 2, cy + 2);
          tctx.lineTo(cx + 12 - v * 2, cy - 2);
          tctx.stroke();
        } else if (type === 2) {
          for (let g = 0; g < 4; g++) {
            const s = (seed * 17 + g * 59) & 255;
            const dx = (s % 34) - 17;
            const dy = ((s >> 2) % 16) - 8;
            tctx.fillStyle = g % 2 === 0 ? 'rgba(176, 145, 102, 0.34)' : 'rgba(72, 52, 32, 0.28)';
            tctx.beginPath();
            tctx.ellipse(cx + dx, cy + dy, 2.2 + (s % 3), 1.1 + (s % 2) * 0.5, 0, 0, Math.PI * 2);
            tctx.fill();
          }
        }
        tileSprites[type].push(c);
      }
    }
  }

  // Minimap static terrain cache
  const mw = minimapCanvas.width;
  const mh = minimapCanvas.height;
  minimapTerrainCache.width = mw;
  minimapTerrainCache.height = mh;
  const mtc = minimapTerrainCache.getContext('2d')!;
  const activeMapId = worldState.activeMapId;

  mtc.fillStyle =
    activeMapId === 'thien_ma'
      ? '#1e0b0b'
      : activeMapId === 'bang_phong'
      ? '#0c1824'
      : activeMapId === 'huyet_nguc'
      ? '#160d18'
      : activeMapId === 'xich_diem'
      ? '#18100f'
      : activeMapId === 'tang_kiem'
      ? '#1a1814'
      : '#111810';
  mtc.fillRect(0, 0, mw, mh);

  const toMini = (wx: number, wy: number) => ({
    x: mw * 0.5 + (wx - wy) * (mw / (MAP_SIZE * 2.08)),
    y: 5 + (wx + wy) * ((mh - 10) / (MAP_SIZE * 2)),
  });

  for (let y = 0; y < MAP_SIZE; y++) {
    for (let x = 0; x < MAP_SIZE; x++) {
      const t = tiles[y][x].type;
      const p = toMini(x, y);
      if (activeMapId === 'thien_do') {
        mtc.fillStyle = t === 3 ? '#d6c5a3' : t === 4 ? '#4a3d33' : t === 2 ? '#b8a07a' : '#857863';
      } else if (activeMapId === 'thien_ma') {
        mtc.fillStyle = t === 3 ? '#c29c7c' : t === 4 ? '#7a1212' : t === 2 ? '#782b1c' : t === 1 ? '#301010' : '#401614';
      } else if (activeMapId === 'bang_phong') {
        mtc.fillStyle = t === 3 ? '#cbe3f5' : t === 4 ? '#1c4266' : t === 2 ? '#5482a6' : t === 1 ? '#233b52' : '#2e4e6b';
      } else if (activeMapId === 'huyet_nguc') {
        mtc.fillStyle = t === 3 ? '#9f8ba8' : t === 4 ? '#521738' : t === 2 ? '#592b45' : t === 1 ? '#261428' : '#311a33';
      } else if (activeMapId === 'xich_diem') {
        mtc.fillStyle = t === 3 ? '#b5a28c' : t === 4 ? '#5c1d18' : t === 2 ? '#6e4730' : t === 1 ? '#2e201d' : '#3b2822';
      } else if (activeMapId === 'tang_kiem') {
        mtc.fillStyle = t === 3 ? '#c2b69b' : t === 4 ? '#4d3326' : t === 2 ? '#8f7b58' : t === 1 ? '#575245' : '#6b6250';
      } else {
        mtc.fillStyle = t === 3 ? '#b9ae95' : t === 4 ? '#342c33' : t === 2 ? '#8f7048' : t === 1 ? '#294223' : '#33522b';
      }
      mtc.fillRect(p.x - 1.6, p.y - 1.1, 3.4, 2.3);
    }
  }

  const c0 = toMini(0, 0);
  const c1 = toMini(MAP_SIZE, 0);
  const c2 = toMini(MAP_SIZE, MAP_SIZE);
  const c3 = toMini(0, MAP_SIZE);
  mtc.strokeStyle = 'rgba(196, 152, 82, 0.55)';
  mtc.lineWidth = 1.2;
  mtc.beginPath();
  mtc.moveTo(c0.x, c0.y);
  mtc.lineTo(c1.x, c1.y);
  mtc.lineTo(c2.x, c2.y);
  mtc.lineTo(c3.x, c3.y);
  mtc.closePath();
  mtc.stroke();
}

export function buildFeatheredIsoRegionPatch(
  tileCanvas: HTMLCanvasElement,
  centerWorld: { wx: number; wy: number },
  outerRadiusTiles: number,
  innerRatio: number,
  seedOffset: number
) {
  const rx = Math.ceil(outerRadiusTiles * Math.SQRT2 * HALF_W);
  const ry = Math.ceil(outerRadiusTiles * Math.SQRT2 * HALF_H);
  const pad = 16;
  const cw = (rx + pad) * 2;
  const ch = (ry + pad) * 2;
  const cx = cw * 0.5;
  const cy = ch * 0.5;

  const c = document.createElement('canvas');
  c.width = cw;
  c.height = ch;
  const g = c.getContext('2d')!;

  const pat = g.createPattern(tileCanvas, 'repeat')!;
  const cIso = isoToScreen(centerWorld.wx, centerWorld.wy);
  const patOffX = -((cIso.x - cx) % tileCanvas.width);
  const patOffY = -((cIso.y - cy) % tileCanvas.height);
  g.save();
  g.translate(patOffX, patOffY);
  g.fillStyle = pat;
  g.fillRect(-patOffX, -patOffY, cw, ch);
  g.restore();

  const mask = document.createElement('canvas');
  mask.width = cw;
  mask.height = ch;
  const m = mask.getContext('2d')!;

  m.save();
  m.translate(cx, cy);
  m.scale(1, ry / rx);
  const mainGrad = m.createRadialGradient(0, 0, rx * innerRatio, 0, 0, rx);
  mainGrad.addColorStop(0, 'rgba(0, 0, 0, 1)');
  mainGrad.addColorStop(0.55, 'rgba(0, 0, 0, 0.88)');
  mainGrad.addColorStop(0.82, 'rgba(0, 0, 0, 0.34)');
  mainGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  m.fillStyle = mainGrad;
  m.beginPath();
  m.arc(0, 0, rx, 0, Math.PI * 2);
  m.fill();

  const lobeCount = 14;
  for (let i = 0; i < lobeCount; i++) {
    const ang = (i / lobeCount) * Math.PI * 2 + seedOffset;
    const distR = rx * (innerRatio + 0.08 + ((i * 37) % 10) * 0.012);
    const lx = Math.cos(ang) * distR;
    const ly = Math.sin(ang) * distR;
    const lr = rx * (0.2 + ((i * 19) % 7) * 0.014);
    const lg = m.createRadialGradient(lx, ly, lr * 0.15, lx, ly, lr);
    lg.addColorStop(0, 'rgba(0, 0, 0, 0.85)');
    lg.addColorStop(0.65, 'rgba(0, 0, 0, 0.35)');
    lg.addColorStop(1, 'rgba(0, 0, 0, 0)');
    m.fillStyle = lg;
    m.beginPath();
    m.arc(lx, ly, lr, 0, Math.PI * 2);
    m.fill();
  }
  m.restore();

  g.globalCompositeOperation = 'destination-in';
  g.drawImage(mask, 0, 0);
  g.globalCompositeOperation = 'source-over';

  return { canvas: c, halfW: cx, halfH: cy };
}

function loadSeamlessGroundTexture(
  key: string,
  src: string,
  tileW: number,
  tileH: number,
  onLoaded?: (tc: HTMLCanvasElement) => void
): void {
  const img = new Image();
  img.decoding = 'async';
  img.referrerPolicy = 'no-referrer';
  img.onload = () => {
    const tc = document.createElement('canvas');
    tc.width = tileW;
    tc.height = tileH;
    const tctx = tc.getContext('2d')!;
    tctx.drawImage(img, 0, 0, tileW, tileH);
    groundTex[key].tileCanvas = tc;
    groundTex[key].ready = true;
    if (onLoaded) onLoaded(tc);
  };
  img.src = src;
}

export async function loadAllPrebakedAssets(): Promise<void> {
  const res = await fetch('/assets/manifest.json');
  const manifest: AssetManifest = await res.json();

  // 1. Ground tiles
  loadSeamlessGroundTexture('grass', manifest.tiles.grass.url, manifest.tiles.grass.w, manifest.tiles.grass.h, (tc) => {
    groundTex.grass.pattern = ctx.createPattern(tc, 'repeat');
  });
  loadSeamlessGroundTexture('volcanic', manifest.tiles.volcanic.url, manifest.tiles.volcanic.w, manifest.tiles.volcanic.h, (tc) => {
    groundTex.volcanic.pattern = ctx.createPattern(tc, 'repeat');
  });
  loadSeamlessGroundTexture('tangkiem', manifest.tiles.tangkiem.url, manifest.tiles.tangkiem.w, manifest.tiles.tangkiem.h, (tc) => {
    groundTex.tangkiem.pattern = ctx.createPattern(tc, 'repeat');
  });
  loadSeamlessGroundTexture('town', manifest.tiles.town.url, manifest.tiles.town.w, manifest.tiles.town.h, (tc) => {
    const patch = buildFeatheredIsoRegionPatch(tc, getTownCenter(), 9.8, 0.64, 0.3);
    groundTex.town.patchCanvas = patch.canvas;
    groundTex.town.halfW = patch.halfW;
    groundTex.town.halfH = patch.halfH;
  });
  loadSeamlessGroundTexture('boss', manifest.tiles.boss.url, manifest.tiles.boss.w, manifest.tiles.boss.h, (tc) => {
    const patch = buildFeatheredIsoRegionPatch(tc, getCampCenter(), 12.6, 0.62, 1.1);
    groundTex.boss.patchCanvas = patch.canvas;
    groundTex.boss.halfW = patch.halfW;
    groundTex.boss.halfH = patch.halfH;
  });

  // 2. Hero, NPC, Mob & Boss pre-baked WebP sprites (ZERO runtime BFS)
  const sp = manifest.sprites;
  loadPrebakedSprite(heroPoses.idle, sp['hero.idle'], () => hooks.renderHeroAvatar());
  loadPrebakedSprite(heroPoses.runFrontA, sp['hero.runFrontA']);
  loadPrebakedSprite(heroPoses.runFrontB, sp['hero.runFrontB']);
  loadPrebakedSprite(heroPoses.runBackA, sp['hero.runBackA']);
  loadPrebakedSprite(heroPoses.runBackB, sp['hero.runBackB']);
  loadPrebakedSprite(heroPoses.castFront, sp['hero.castFront']);
  loadPrebakedSprite(heroPoses.castBack, sp['hero.castBack']);
  if (sp['hero.mountFront']) loadPrebakedSprite(heroPoses.mountFront, sp['hero.mountFront']);
  if (sp['hero.mountBack']) loadPrebakedSprite(heroPoses.mountBack, sp['hero.mountBack']);

  loadPrebakedSprite(npcSprites.blacksmith, sp['npc.blacksmith']);
  loadPrebakedSprite(npcSprites.apothecary, sp['npc.apothecary']);
  if (sp['npc.xaphu']) loadPrebakedSprite(npcSprites.xaphu, sp['npc.xaphu']);
  if (sp['npc.storyElder']) loadPrebakedSprite(npcSprites.storyElder, sp['npc.storyElder']);
  if (sp['npc.sectMaster']) loadPrebakedSprite(npcSprites.sectMaster, sp['npc.sectMaster']);
  if (sp['npc.warehouse']) loadPrebakedSprite(npcSprites.warehouse, sp['npc.warehouse']);
  if (sp['npc.innkeeper']) loadPrebakedSprite(npcSprites.innkeeper, sp['npc.innkeeper']);
  if (sp['npc.arenaMaster']) loadPrebakedSprite(npcSprites.arenaMaster, sp['npc.arenaMaster']);
  loadPrebakedSprite(npcSprites.forgeStation, sp['npc.forgeStation']);
  loadPrebakedSprite(npcSprites.apothecaryStall, sp['npc.apothecaryStall']);

  loadPrebakedSprite(entitySprites.tree, sp['entity.tree']);
  if (sp['entity.palace']) loadPrebakedSprite(entitySprites.palace, sp['entity.palace']);
  loadPrebakedSprite(entitySprites.boar, sp['entity.boar']);
  loadPrebakedSprite(entitySprites.bandit, sp['entity.bandit']);
  loadPrebakedSprite(entitySprites.assassin, sp['entity.assassin']);
  loadPrebakedSprite(bossPoses.idle, sp['boss.idle']);
  loadPrebakedSprite(bossPoses.run, sp['boss.run']);
  loadPrebakedSprite(bossPoses.slam, sp['boss.slam']);
  loadPrebakedSprite(entitySprites.flameWolf, sp['entity.flameWolf']);
  loadPrebakedSprite(entitySprites.moltenGuard, sp['entity.moltenGuard']);
  loadPrebakedSprite(entitySprites.flameEmperor, sp['entity.flameEmperor']);

  // 3. VFX sprite
  loadPrebakedSprite(vfxSprites.spamDragons, manifest.vfx.spamDragons);

  // 4. Pre-sliced 128x128 WebP icons (ZERO runtime slicing or toDataURL)
  for (const [key, url] of Object.entries(manifest.icons)) {
    ICON_ART_URLS[key] = url;
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      ICON_ART_CANVASES[key] = img;
      hooks.applyPotionArtIcons();
      hooks.renderPaperdoll();
      hooks.renderInventory();
    };
    img.src = url;
  }
  hooks.applyPotionArtIcons();
}

export function spawnMonsters(): void {
  monsters.length = 0;
  monsters.push(...createMonstersForMap(worldState.activeMapId));
}

export function switchMap(mapId: string, opts: { keepPos?: boolean; silent?: boolean } = {}): boolean {
  if (!WORLD_MAPS[mapId]) return false;
  const changing = worldState.activeMapId !== mapId;
  worldState.activeMapId = mapId;
  state.hero.currentMap = mapId;
  const md = getCurrentMapDef();
  const tc = md.townCenter;
  const cc = md.campCenter;

  generateMap();
  buildTerrainCache();
  if (groundTex.town.ready && groundTex.town.tileCanvas) {
    const patch = buildFeatheredIsoRegionPatch(groundTex.town.tileCanvas, tc, 9.8, 0.64, 0.3);
    groundTex.town.patchCanvas = patch.canvas;
    groundTex.town.halfW = patch.halfW;
    groundTex.town.halfH = patch.halfH;
  }
  if (groundTex.boss.ready && groundTex.boss.tileCanvas) {
    const patch = buildFeatheredIsoRegionPatch(groundTex.boss.tileCanvas, cc, 12.6, 0.62, 1.1);
    groundTex.boss.patchCanvas = patch.canvas;
    groundTex.boss.halfW = patch.halfW;
    groundTex.boss.halfH = patch.halfH;
  }

  groundLoots.length = 0;
  projectiles.length = 0;
  particles.length = 0;
  shockwaves.length = 0;
  vfxEffects.length = 0;
  clickIndicators.length = 0;
  state.moveTarget = null;
  state.targetMonsterId = null;
  state.targetLootId = null;
  state.targetNpcId = null;

  spawnMonsters();

  if (!opts.keepPos) {
    state.hero.wx = tc.wx;
    state.hero.wy = tc.wy;
  }
  hooks.snapCameraToHero();

  if (state.hero.bounty) {
    state.hero.bounty.idx = 0;
    state.hero.bounty.kills = 0;
  }

  if (!opts.silent) {
    Sound.buff();
    shockwaves.push({ wx: state.hero.wx, wy: state.hero.wy, radius: 0.25, maxRadius: 2.8, color: '#fde047', life: 0.62, maxLife: 0.62 });
    spawnBurstParticles(state.hero.wx, state.hero.wy, 22, '#fde047', 22, 85);
    if (changing) {
      pushLog(`Đã dịch chuyển tới [${md.name}] (${md.recLevel})!`, 'hoangkim');
      if (state.hero.level < md.minRecLv) {
        pushLog(`Lưu ý: Cấp đề nghị của bản đồ này là ${md.recLevel} — hãy cẩn trọng và mang đủ thuốc!`, 'warn');
      }
    }
  }
  hooks.renderBountyPanel();
  hooks.renderStoryTracker();
  hooks.renderWorldMapModal();
  hooks.updateHUD();
  hooks.saveGame();
  return true;
}
