import { clamp } from './isoMath';
import { LING_SHI_DEFS, SET_EQUIP_SLOTS, VALID_EQUIP_SLOTS } from './items';

export function getHeroTitleForHero(hero: any): string {
  const st = hero.story || {};
  if (st.completed || (st.fragments || 0) >= 3) return 'Võ Lâm Minh Chủ';
  if ((st.fragments || 0) >= 2) return 'Xích Diệm Chiến Thần';
  if ((st.fragments || 0) >= 1) return 'Phá Trại Tiên Phong';
  if (hero.level >= 5) return 'Xích Diễm Thiếu Hiệp';
  return 'Tân Thủ Giang Hồ';
}

export function getEquippedSetCountsForHero(hero: any): Record<string, number> {
  const counts: Record<string, number> = {};
  const eq = hero.equipped || {};
  for (const slotKey of SET_EQUIP_SLOTS) {
    const it = eq[slotKey];
    if (it && it.setId) {
      counts[it.setId] = (counts[it.setId] || 0) + 1;
    }
  }
  return counts;
}

export function calculateDerivedStats(hero: any) {
  const h = hero;
  const p = h.potential;
  const s: any = {
    maxHp: 150 + (h.level - 1) * 42 + p.vit * 6,
    maxMp: 95 + (h.level - 1) * 20 + p.ene * 4,
    atk: 16 + (h.level - 1) * 5 + Math.floor(p.str * 1.6),
    fireDmg: 10 + (h.level - 1) * 4 + Math.floor(p.ene * 1.25),
    def: 6 + (h.level - 1) * 3 + Math.floor(p.vit * 0.65),
    atkSpeedPct: Math.floor(p.dex * 0.6),
    critPct: 8 + Math.floor(p.dex * 0.5),
    critDmgPct: 160,
    armorPenPct: 0,
    cdrPct: 0,
    elemResPct: 0,
    lifeStealPct: 0,
    manaStealPct: 0,
    moveSpeedPct: 0,
    weaponRefine: 0,
    setCounts: getEquippedSetCountsForHero(h),
  };

  let refineAtkPct = 0;
  for (const slotKey of VALID_EQUIP_SLOTS) {
    const item = h.equipped[slotKey];
    if (!item) continue;
    if (slotKey === 'weapon') s.weaponRefine = item.refine || 0;
    if (s[item.baseStat] !== undefined) {
      s[item.baseStat] += item.baseValue;
    }
    for (const af of item.affixes || []) {
      if (s[af.key] !== undefined) {
        s[af.key] += af.value;
      }
    }
    if ((item.refine || 0) >= 7) {
      refineAtkPct += 4;
      s.maxHp += 70;
    }
    if ((item.refine || 0) >= 10) {
      s.critDmgPct += 8;
      s.armorPenPct += 4;
    }
    if (item.socketGem && LING_SHI_DEFS[item.socketGem]) {
      const gStats = LING_SHI_DEFS[item.socketGem].stats;
      for (const gk of Object.keys(gStats)) {
        if (s[gk] !== undefined) s[gk] += gStats[gk];
      }
    }
  }

  if (refineAtkPct > 0) {
    s.atk = Math.round(s.atk * (1 + refineAtkPct / 100));
    s.fireDmg = Math.round(s.fireDmg * (1 + refineAtkPct / 100));
  }

  const mb = h.secretBook || { level: 1, exp: 0, maxLevel: 10, precept: 'q' };
  const mbLv = clamp(mb.level || 1, 1, 10);
  const mbPct = (mbLv - 1) * 0.035;
  if (mbPct > 0) {
    s.atk = Math.round(s.atk * (1 + mbPct));
    s.fireDmg = Math.round(s.fireDmg * (1 + mbPct));
  }
  s.maxHp += (mbLv - 1) * 35;
  s.cdrPct += mbLv - 1;

  const sc = s.setCounts;
  if ((sc.phan_thien || 0) >= 2) {
    s.fireDmg = Math.round(s.fireDmg * 1.18);
    s.critPct += 6;
  }
  if ((sc.phan_thien || 0) >= 4) s.armorPenPct += 12;
  if ((sc.thuong_lan || 0) >= 2) {
    s.atkSpeedPct += 12;
    s.moveSpeedPct += 10;
  }
  if ((sc.thuong_lan || 0) >= 4) {
    s.manaStealPct += 5;
    s.cdrPct += 12;
  }
  if ((sc.huyen_thiet || 0) >= 2) {
    s.maxHp += 220;
    s.def += 25;
  }
  if ((sc.huyen_thiet || 0) >= 4) {
    s.lifeStealPct += 5;
    s.elemResPct += 15;
  }
  if ((sc.tang_kiem || 0) >= 2) {
    s.atk = Math.round(s.atk * 1.15);
    s.critPct += 10;
  }
  if ((sc.tang_kiem || 0) >= 4) {
    s.armorPenPct += 16;
    s.critDmgPct += 24;
  }

  if (h.hp < s.maxHp * 0.5) {
    s.armorPenPct += 10;
  }

  const slv = h.skillLevels || { q: 1, w: 1, e: 1, r: 1, f: 1, g: 1 };
  if (h.buffs && h.buffs.f > 0) {
    const lvF = slv.f || 1;
    const dmgMult = 1 + (0.2 + lvF * 0.04);
    s.atk = Math.round(s.atk * dmgMult);
    s.fireDmg = Math.round(s.fireDmg * dmgMult);
    s.critPct += 8 + lvF * 2;
    s.armorPenPct += 6 + lvF * 2;
  }
  if (h.buffs && h.buffs.g > 0) {
    const lvG = slv.g || 1;
    s.moveSpeedPct += 12 + lvG * 4;
    s.atkSpeedPct += 10 + lvG * 4;
  }
  if (h.buffs && h.buffs.pill > 0) {
    s.atk = Math.round(s.atk * 1.18);
    s.fireDmg = Math.round(s.fireDmg * 1.18);
    s.def = Math.round(s.def * 1.18);
  }

  s.moveSpeed = 3.95 * (1 + clamp(s.moveSpeedPct, 0, 80) / 100);
  s.attackInterval = Math.max(0.24, 0.7 / (1 + clamp(s.atkSpeedPct, 0, 140) / 100));
  s.critPct = clamp(s.critPct, 0, 82);
  s.critDmgPct = clamp(s.critDmgPct, 160, 320);
  s.armorPenPct = clamp(s.armorPenPct, 0, 72);
  s.cdrPct = clamp(s.cdrPct, 0, 45);
  s.elemResPct = clamp(s.elemResPct, 0, 60);
  s.lifeStealPct = clamp(s.lifeStealPct, 0, 38);
  s.manaStealPct = clamp(s.manaStealPct, 0, 32);

  s.combatPower = Math.round(
    (s.atk + s.fireDmg) * 6.5 +
      s.maxHp * 0.45 +
      s.def * 4.2 +
      s.critPct * 9 +
      (s.critDmgPct - 160) * 3.5 +
      s.armorPenPct * 11 +
      s.cdrPct * 8 +
      s.atkSpeedPct * 4
  );
  return s;
}
