import { SAVE_KEY } from '../shared/constants';
import { LING_SHI_DEFS, PAPERDOLL_LABELS, VALID_EQUIP_SLOTS } from '../shared/items';
import { getExpNext, WORLD_MAPS } from '../shared/maps';
import {
  createDefaultEquipped,
  createDefaultState,
  getDerivedStats,
  getTownCenter,
  groundLoots,
  invalidateStats,
  state,
  worldState,
} from '../engine/runtime';

export function saveGame(): void {
  try {
    localStorage.setItem(
      SAVE_KEY,
      JSON.stringify({
        hero: state.hero,
      })
    );
  } catch (_) {}
}

export function normalizeEquippedItem(item: any): any {
  if (!item || !VALID_EQUIP_SLOTS.includes(item.slot)) return null;
  item.slotLabel = PAPERDOLL_LABELS[item.slot];
  if (!Array.isArray(item.affixes)) item.affixes = [];
  if (item.slot === 'horse') {
    if (item.setId) {
      delete item.setId;
      if (item.rarity === 'mythic') item.rarity = 'gold';
      if (item.name === 'Sơn Nhạc Chiến Kỵ') item.name = 'Xích Diệm Chiến Kỵ';
    }
    if (item.baseStat === 'moveSpeedPct') {
      item.affixes = item.affixes.filter((af: any) => af && af.key !== 'moveSpeedPct');
    }
  } else {
    item.affixes = item.affixes.filter((af: any) => af && af.key !== 'moveSpeedPct');
  }
  return item;
}

export function loadGame(): boolean {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw);
    if (parsed && parsed.hero && typeof parsed.hero.level === 'number') {
      const defHero = createDefaultState().hero;
      state.hero = Object.assign(defHero, parsed.hero);
      state.hero.skillLevels = Object.assign({ q: 1, w: 1, e: 1, r: 1, f: 1, g: 1 }, parsed.hero.skillLevels || {});
      state.hero.buffs = Object.assign({ f: 0, g: 0, pill: 0 }, parsed.hero.buffs || {});
      state.hero.bounty = Object.assign({ idx: 0, kills: 0, round: 1 }, parsed.hero.bounty || {});
      if (typeof state.hero.rejuvPotions !== 'number') state.hero.rejuvPotions = 4;
      if (typeof state.hero.pillPotions !== 'number') state.hero.pillPotions = 3;
      if (typeof state.hero.skillPoints !== 'number') state.hero.skillPoints = 2;
      if (typeof state.hero.tianShi !== 'number') state.hero.tianShi = 6;
      const rawLs = parsed.hero.lingShi || {};
      state.hero.lingShi = {
        fire: (Number(rawLs.fire) || 0) + (Number(rawLs.hoa_long) || 0),
        iron: (Number(rawLs.iron) || 0) + (Number(rawLs.huyen_thiet) || 0),
        wind: (Number(rawLs.wind) || 0) + (Number(rawLs.thanh_phong) || 0),
        pen: (Number(rawLs.pen) || 0) + (Number(rawLs.pha_giap) || 0),
      };
      if (!parsed.hero.lingShi) state.hero.lingShi.fire = 1;

      const cleanEquipped = createDefaultEquipped();
      const rawEq = parsed.hero.equipped || {};
      let migratedItems = 0;
      let refundSilver = 0;
      let refundGems = 0;
      let oldBootsSpeed = 0;

      const refundDeprecatedItem = (it: any, slotHint: string) => {
        if (!it) return;
        migratedItems++;
        refundSilver += typeof it.price === 'number' && it.price > 0 ? Math.round(it.price) : 50;
        if (it.socketGem && LING_SHI_DEFS[it.socketGem]) {
          state.hero.lingShi[it.socketGem] = (state.hero.lingShi[it.socketGem] || 0) + 1;
          refundGems++;
        }
        if ((slotHint === 'boots' || it.slot === 'boots') && it.baseStat === 'moveSpeedPct') {
          oldBootsSpeed = Math.max(oldBootsSpeed, Number(it.baseValue) || 0);
        }
      };

      for (const key of Object.keys(rawEq)) {
        const it = rawEq[key];
        if (!it) continue;
        if (VALID_EQUIP_SLOTS.includes(key) && it.slot === key) {
          cleanEquipped[key] = normalizeEquippedItem(it);
        } else {
          refundDeprecatedItem(it, key);
        }
      }

      const cleanBag: any[] = [];
      const rawBag = Array.isArray(parsed.hero.bag) ? parsed.hero.bag : [];
      for (const it of rawBag) {
        if (!it) continue;
        if (VALID_EQUIP_SLOTS.includes(it.slot)) {
          cleanBag.push(normalizeEquippedItem(it));
        } else {
          refundDeprecatedItem(it, it.slot);
        }
      }

      if (!cleanEquipped.horse && oldBootsSpeed > 0) {
        cleanEquipped.horse = {
          id: 'st_horse',
          slot: 'horse',
          slotLabel: PAPERDOLL_LABELS.horse,
          name: 'Xích Diệm Chiến Kỵ',
          rarity: 'gold',
          tier: 2,
          baseStat: 'moveSpeedPct',
          baseLabel: 'Khinh Thân cơ bản',
          baseValue: Math.max(22, oldBootsSpeed),
          affixes: [
            { key: 'maxHp', label: 'Huyết Khí', value: 95, suffix: '' },
            { key: 'def', label: 'Hộ Giáp', value: 12, suffix: '' },
          ],
          price: 280,
          locked: false,
          refine: 0,
        };
      }

      const cleanStash: any[] = [];
      const rawStash = Array.isArray(parsed.hero.stash) ? parsed.hero.stash : [];
      for (const it of rawStash) {
        if (!it) continue;
        if (VALID_EQUIP_SLOTS.includes(it.slot)) {
          cleanStash.push(normalizeEquippedItem(it));
        }
      }

      state.hero.equipped = cleanEquipped;
      state.hero.bag = cleanBag;
      state.hero.stash = cleanStash;
      state.hero.claimedAchievements = Array.isArray(parsed.hero.claimedAchievements)
        ? parsed.hero.claimedAchievements.filter((lv: any) => typeof lv === 'number')
        : [];
      state.hero.sectGiftClaimed = !!parsed.hero.sectGiftClaimed;
      if (refundSilver > 0) state.hero.silver = (Number(state.hero.silver) || 0) + refundSilver;

      state.hero.secretBook = Object.assign({ level: 1, exp: 0, maxLevel: 10, precept: 'q' }, parsed.hero.secretBook || {});
      const rawStory = parsed.hero.story || {};
      state.hero.story = Object.assign(
        {
          chapter:
            typeof rawStory.chapter === 'number'
              ? rawStory.chapter
              : typeof rawStory.chapterIdx === 'number'
              ? rawStory.chapterIdx
              : 0,
          killsA: 0,
          killsB: 0,
          scrolls: 0,
          refined3: false,
          completed: false,
          fragments: 0,
        },
        rawStory
      );
      if (typeof state.hero.story.chapter !== 'number') state.hero.story.chapter = 0;
      if (!state.hero.currentMap || !WORLD_MAPS[state.hero.currentMap]) state.hero.currentMap = 'thien_do';
      const smoothNext = getExpNext(state.hero.level);
      if (!state.hero.expNext || state.hero.expNext > smoothNext * 1.5) state.hero.expNext = smoothNext;
      if (!state.hero.autoSellMode) state.hero.autoSellMode = 'equipped';
      state.hero.pdHidden = !!parsed.hero.pdHidden;
      state.hero.dead = false;
      if (!parsed.hero.worldV3Migrated) {
        const tc = getTownCenter();
        state.hero.wx = tc.wx;
        state.hero.wy = tc.wy;
        state.hero.worldV3Migrated = true;
      }
      invalidateStats();
      const stats = getDerivedStats();
      if (state.hero.hp <= 0) state.hero.hp = stats.maxHp;
      if (migratedItems > 0) {
        worldState.pendingMigrationNotice = `Đã quy đổi ${migratedItems} trang bị thuộc ô cũ thành +${refundSilver} Bạc${
          refundGems > 0 ? ` và hoàn lại ${refundGems} Linh Thạch đã khảm` : ''
        }.`;
        saveGame();
      }
      return true;
    }
  } catch (_) {}
  return false;
}

export function ensureClassicStarterSet(): void {
  const eq = state.hero.equipped;
  if (!eq.helm) {
    eq.helm = {
      id: 'st_helm', slot: 'helm', slotLabel: 'Nón', name: 'Hỏa Vân Xích Khôi',
      rarity: 'mythic', setId: 'phan_thien', tier: 1, baseStat: 'maxHp', baseLabel: 'Huyết Khí cơ bản', baseValue: 52,
      affixes: [{ key: 'def', label: 'Hộ Giáp', value: 10, suffix: '' }, { key: 'armorPenPct', label: 'Xuyên Giáp', value: 7, suffix: '%' }],
      price: 185, locked: false, refine: 0,
    };
  }
  if (!eq.armor) {
    eq.armor = {
      id: 'st_armor', slot: 'armor', slotLabel: 'Áo', name: 'Hỏa Vân Chiến Y',
      rarity: 'mythic', setId: 'phan_thien', tier: 1, baseStat: 'def', baseLabel: 'Hộ Giáp cơ bản', baseValue: 16,
      affixes: [{ key: 'maxHp', label: 'Huyết Khí', value: 65, suffix: '' }, { key: 'elemResPct', label: 'Ngự Linh', value: 8, suffix: '%' }],
      price: 210, locked: false, refine: 0,
    };
  }
  if (!eq.pants) {
    eq.pants = {
      id: 'st_pants', slot: 'pants', slotLabel: 'Quần', name: 'Hỏa Vân Chiến Khố',
      rarity: 'mythic', setId: 'phan_thien', tier: 1, baseStat: 'def', baseLabel: 'Hộ Giáp cơ bản', baseValue: 13,
      affixes: [{ key: 'maxHp', label: 'Huyết Khí', value: 54, suffix: '' }, { key: 'cdrPct', label: 'Hồi Khí', value: 6, suffix: '%' }],
      price: 190, locked: false, refine: 0,
    };
  }
  if (!eq.pendant) {
    eq.pendant = {
      id: 'st_pendant', slot: 'pendant', slotLabel: 'Ngọc Bội', name: 'Phong Ảnh Linh Bội',
      rarity: 'mythic', setId: 'thuong_lan', tier: 1, baseStat: 'fireDmg', baseLabel: 'Diễm Sát cơ bản', baseValue: 18,
      affixes: [{ key: 'manaStealPct', label: 'Hấp Linh', value: 4, suffix: '%' }, { key: 'armorPenPct', label: 'Xuyên Giáp', value: 6, suffix: '%' }],
      price: 195, locked: false, refine: 0,
    };
  }
  if (!eq.amulet) {
    eq.amulet = {
      id: 'st_amulet', slot: 'amulet', slotLabel: 'Dây Chuyền', name: 'Phong Ảnh Hàn Liên',
      rarity: 'mythic', setId: 'thuong_lan', tier: 1, baseStat: 'maxMp', baseLabel: 'Linh Nguyên cơ bản', baseValue: 38,
      affixes: [{ key: 'critPct', label: 'Bạo Kích', value: 6, suffix: '%' }, { key: 'lifeStealPct', label: 'Hấp Huyết', value: 3, suffix: '%' }],
      price: 205, locked: false, refine: 0,
    };
  }
  if (!eq.horse) {
    eq.horse = {
      id: 'st_horse', slot: 'horse', slotLabel: 'Ngựa', name: 'Xích Diệm Chiến Kỵ',
      rarity: 'gold', tier: 2, baseStat: 'moveSpeedPct', baseLabel: 'Khinh Thân cơ bản', baseValue: 22,
      affixes: [{ key: 'maxHp', label: 'Huyết Khí', value: 95, suffix: '' }, { key: 'def', label: 'Hộ Giáp', value: 12, suffix: '' }],
      price: 280, locked: false, refine: 0,
    };
  }
  if (!eq.weapon) {
    eq.weapon = {
      id: 'st_weapon', slot: 'weapon', slotLabel: 'Vũ khí', name: 'Xích Tẫn Trường Thương',
      rarity: 'purple', tier: 1, baseStat: 'atk', baseLabel: 'Võ Lực cơ bản', baseValue: 18,
      affixes: [{ key: 'fireDmg', label: 'Diễm Sát', value: 18, suffix: '' }, { key: 'armorPenPct', label: 'Xuyên Giáp', value: 8, suffix: '%' }],
      price: 150, locked: false, refine: 0,
    };
  }
  invalidateStats();
}

export function spawnShowcaseHoangKim(): void {
  if (state.hero.showcaseClaimed) return;
  const ownsTopWeapon =
    (state.hero.equipped.weapon && (state.hero.equipped.weapon.rarity === 'gold' || state.hero.equipped.weapon.rarity === 'mythic')) ||
    state.hero.bag.some((it: any) => (it.rarity === 'gold' || it.rarity === 'mythic') && it.slot === 'weapon');
  if (ownsTopWeapon) {
    state.hero.showcaseClaimed = true;
    saveGame();
    return;
  }
  if (groundLoots.some((l) => l.isGold)) return;
  const tc = getTownCenter();
  const setWep = {
    id: 'set_showcase_wep',
    slot: 'weapon',
    slotLabel: 'Vũ khí',
    name: 'Hỏa Vân Hỏa Kiếm',
    rarity: 'mythic',
    setId: 'phan_thien',
    tier: 2,
    baseStat: 'atk',
    baseLabel: 'Võ Lực cơ bản',
    baseValue: 38,
    affixes: [
      { key: 'fireDmg', label: 'Diễm Sát', value: 42, suffix: '' },
      { key: 'armorPenPct', label: 'Xuyên Giáp', value: 14, suffix: '%' },
      { key: 'critDmgPct', label: 'Bạo Thương', value: 28, suffix: '%' },
      { key: 'manaStealPct', label: 'Hấp Linh', value: 5, suffix: '%' },
    ],
    price: 620,
    locked: false,
    refine: 0,
  };
  groundLoots.push({
    id: 'loot_hk_showcase',
    kind: 'equip',
    item: setWep,
    label: `✦ ${setWep.name} ✦`,
    color: '#fda4af',
    isBlue: false,
    isGold: true,
    wx: tc.wx + 2.2,
    wy: tc.wy + 0.5,
    age: 0,
    ttl: 300,
    screenBox: null,
  });
}

export function giveStarterGift(): void {
  ensureClassicStarterSet();
  const stats = getDerivedStats();
  state.hero.hp = stats.maxHp;
  state.hero.mp = stats.maxMp;
  spawnShowcaseHoangKim();
}
