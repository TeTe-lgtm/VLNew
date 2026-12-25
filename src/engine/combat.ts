import { Sound } from '../audio/sound';
import { BAG_CAPACITY, HALF_H, HALF_W, MAP_SIZE } from '../shared/constants';
import { computePlayerDamage } from '../shared/combatFormula';
import { clamp, dist, generateUniqueId, rand, randInt, worldAngleToIso8Dir } from '../shared/isoMath';
import {
  generateEquipment,
  generateHoangKimWeapon,
  generateSetItem,
  getItemPowerScore,
  getManualExpNext,
  LING_SHI_DEFS,
  RARITY_META,
  RARITY_RANK,
  SET_DEFS,
} from '../shared/items';
import { getExpNext } from '../shared/maps';
import { SKILLS } from '../shared/skills';
import {
  addFloatingText,
  getCurrentMapDef,
  getDerivedStats,
  groundLoots,
  heroAnim,
  hooks,
  invalidateStats,
  monsters,
  projectiles,
  pushLog,
  shockwaves,
  spawnBurstParticles,
  state,
  vfxEffects,
  worldState,
} from './runtime';
import { findNearestLivingMonster } from './updateLoop';

export function getSkillLevel(skillKey) {
  return (state.hero.skillLevels && state.hero.skillLevels[skillKey]) || 1;
}

export function getSkillEffectiveMult(skillKey) {
  const sk = SKILLS[skillKey];
  const lv = getSkillLevel(skillKey);
  return sk.dmgMult * (1 + (lv - 1) * 0.14);
}

export function getSkillDuration(skillKey) {
  const sk = SKILLS[skillKey];
  const lv = getSkillLevel(skillKey);
  return sk.duration > 0 ? sk.duration + (lv - 1) * 1.0 : 0;
}

export function drinkPotion(kind) {
  const h = state.hero;
  if (h.dead) return false;
  const stats = getDerivedStats();
  if (kind === 'hp') {
    if (h.hpPotions <= 0 || state.potionCd.hp > 0 || h.hp >= stats.maxHp) return false;
    h.hpPotions--;
    state.potionCd.hp = 1.2;
    const gain = Math.round(stats.maxHp * 0.55);
    h.hp = Math.min(stats.maxHp, h.hp + gain);
    addFloatingText(h.wx, h.wy, `+${gain} HP`, '#4ade80', 1.05);
    spawnBurstParticles(h.wx, h.wy, 18, '#4ade80', 10, 48);
    Sound.potion();
    hooks.updateHUD();
    return true;
  } else if (kind === 'mp') {
    if (h.mpPotions <= 0 || state.potionCd.mp > 0 || h.mp >= stats.maxMp) return false;
    h.mpPotions--;
    state.potionCd.mp = 1.2;
    const gain = Math.round(stats.maxMp * 0.6);
    h.mp = Math.min(stats.maxMp, h.mp + gain);
    addFloatingText(h.wx, h.wy, `+${gain} MP`, '#60a5fa', 1.05);
    spawnBurstParticles(h.wx, h.wy, 18, '#60a5fa', 10, 48);
    Sound.potion();
    hooks.updateHUD();
    return true;
  } else if (kind === 'rejuv') {
    if ((h.rejuvPotions || 0) <= 0 || state.potionCd.rejuv > 0) return false;
    if (h.hp >= stats.maxHp && h.mp >= stats.maxMp) return false;
    h.rejuvPotions--;
    state.potionCd.rejuv = 1.6;
    const gainHp = Math.round(stats.maxHp * 0.5);
    const gainMp = Math.round(stats.maxMp * 0.5);
    h.hp = Math.min(stats.maxHp, h.hp + gainHp);
    h.mp = Math.min(stats.maxMp, h.mp + gainMp);
    addFloatingText(h.wx, h.wy, `+${gainHp} HP · +${gainMp} MP`, '#e879f9', 1.08);
    spawnBurstParticles(h.wx, h.wy, 22, '#d946ef', 12, 56);
    Sound.potion();
    hooks.updateHUD();
    return true;
  } else if (kind === 'pill') {
    if ((h.pillPotions || 0) <= 0 || state.potionCd.pill > 0) return false;
    h.pillPotions--;
    state.potionCd.pill = 4.0;
    if (!h.buffs) h.buffs = { f: 0, g: 0, pill: 0 };
    h.buffs.pill = 20;
    invalidateStats();
    const nextStats = getDerivedStats();
    h.hp = nextStats.maxHp;
    addFloatingText(h.wx, h.wy, 'Kim Đan Hộ Thể (+18%)', '#fde047', 1.15);
    spawnBurstParticles(h.wx, h.wy, 26, '#facc15', 14, 64);
    shockwaves.push({ wx: h.wx, wy: h.wy, radius: 0.2, maxRadius: 2.0, color: '#facc15', life: 0.45, maxLife: 0.45 });
    Sound.potion();
    pushLog('Đã dùng [Kim Đan Dược]: Hồi đầy Huyết Khí, +18% Võ Lực, Diễm Sát & Hộ Giáp trong 20s!', 'gold');
    hooks.renderAttributes();
    hooks.updateHUD();
    return true;
  }
  return false;
}

export function castSkill(skillKey, targetMob, isManual = false) {
  const h = state.hero;
  if (h.dead) return false;
  const stats = getDerivedStats();
  const sk = SKILLS[skillKey];
  if (!sk) return false;

  if (state.skillCd[skillKey] > 0) return false;

  // Auto-fallback to basic attack without MP cost if MP depleted on Q
  let mpUsed = sk.mpCost;
  let lowMpPenalty = 1.0;
  if (h.mp < mpUsed) {
    if (skillKey === 'q') {
      mpUsed = 0;
      lowMpPenalty = 0.78;
    } else {
      if (isManual) pushLog(`Không đủ ${sk.mpCost} Linh Nguyên để thi triển ${sk.name}!`, 'warn');
      return false;
    }
  }

  const lv = getSkillLevel(skillKey);
  const effMult = getSkillEffectiveMult(skillKey);
  const cdrFactor = 1 - (stats.cdrPct || 0) / 100;

  const atkSpeedScale = 1 + clamp(stats.atkSpeedPct || 0, 0, 130) / 100;
  const syncAttackDur = (baseDur, isPrimary = false) => {
    if (isPrimary) {
      // Sync primary attack slash cycle tightly with current attackInterval (TTĐ)
      return clamp(stats.attackInterval * 0.88, 0.22, 0.54);
    }
    return clamp(baseDur / Math.pow(atkSpeedScale, 0.72), 0.24, 0.56);
  };

  const setHeroCast = (key, dur, worldAng) => {
    h.castSkill = key;
    h.castMaxAnim = dur;
    h.castAnim = dur;
    h.castPoseTimer = 0.22;
    const ang = typeof worldAng === 'number' ? worldAng : h.facing;
    heroAnim.state = 'attack';
    heroAnim.attackSkill = key;
    heroAnim.timer = 0;
    heroAnim.frame = 0;
    heroAnim.col = 10;
    heroAnim.dir = worldAngleToIso8Dir(ang);
    heroAnim.lastTriggeredFrame = -1;
    heroAnim.castSfxStage = 0;
    const sdx = (Math.cos(ang) - Math.sin(ang)) * HALF_W;
    const sdy = (Math.cos(ang) + Math.sin(ang)) * HALF_H;
    h.castScreenAngle = Math.atan2(sdy, sdx);
  };

  // ACTIVE BUFF SKILLS (F / G) — Self-cast immediately
  if (sk.category === 'buff') {
    h.mp = Math.max(0, h.mp - mpUsed);
    state.skillCd[skillKey] = Math.max(2.0, sk.cd * cdrFactor);
    setHeroCast(skillKey, syncAttackDur(0.38, false), h.facing);
    const dur = getSkillDuration(skillKey);
    if (!h.buffs) h.buffs = { f: 0, g: 0, pill: 0 };
    h.buffs[skillKey] = dur;
    invalidateStats();
    Sound.buff();

    if (skillKey === 'f') {
      shockwaves.push({ wx: h.wx, wy: h.wy, radius: 0.2, maxRadius: 2.1, color: '#f97316', life: 0.48, maxLife: 0.48 });
      vfxEffects.push({ kind: 'qiPillar', wx: h.wx, wy: h.wy, followHero: true, primary: '#f97316', secondary: '#fde047', life: 0.72, maxLife: 0.72 });
      spawnBurstParticles(h.wx, h.wy, 20, '#fbbf24', 18, 92);
      addFloatingText(h.wx, h.wy, 'Hỏa Mạch Phần Tâm!', '#fb923c', 1.15, `+${20 + lv * 4}% Võ Lực`);
      pushLog(`Kích hoạt [Hỏa Mạch Phần Tâm Lv.${lv}] trong ${dur.toFixed(0)}s (+${20 + lv * 4}% Võ Lực, +${8 + lv * 2}% Bạo Kích, +${6 + lv * 2}% Xuyên Giáp).`, 'gold');
    } else if (skillKey === 'g') {
      const shieldVal = Math.round(stats.maxHp * (0.19 + lv * 0.03));
      h.shieldHp = Math.max(h.shieldHp || 0, shieldVal);
      h.shieldTimer = Math.max(h.shieldTimer || 0, dur);
      shockwaves.push({ wx: h.wx, wy: h.wy, radius: 0.2, maxRadius: 2.2, color: '#38bdf8', life: 0.5, maxLife: 0.5 });
      vfxEffects.push({ kind: 'qiPillar', wx: h.wx, wy: h.wy, followHero: true, primary: '#38bdf8', secondary: '#a7f3d0', life: 0.75, maxLife: 0.75 });
      spawnBurstParticles(h.wx, h.wy, 20, '#7dd3fc', 18, 92);
      addFloatingText(h.wx, h.wy, `Hộ Hỏa Thuẫn +${shieldVal}`, '#7dd3fc', 1.12, `+${12 + lv * 4}% Tốc độ`);
      pushLog(`Kích hoạt [Xích Diệm Hộ Thể Lv.${lv}] trong ${dur.toFixed(0)}s (Thuẫn ${shieldVal} HP, +${12 + lv * 4}% Khinh Thân, +${10 + lv * 4}% Xuất Chiêu).`, 'blue');
    }

    hooks.renderAttributes();
    hooks.renderSkills();
    hooks.updateHUD();
    return true;
  }

  h.mp = Math.max(0, h.mp - mpUsed);
  state.skillCd[skillKey] = skillKey === 'q' ? stats.attackInterval : Math.max(0.4, sk.cd * cdrFactor);

  // Phong Ảnh Lưu Quang (6pc): Every 5 skill casts grants Thủy Kính Shield (18% maxHp for 5s)
  if ((stats.setCounts.thuong_lan || 0) >= 6) {
    h.castCounter = (h.castCounter || 0) + 1;
    if (h.castCounter >= 5) {
      h.castCounter = 0;
      h.shieldHp = Math.max(h.shieldHp || 0, Math.round(stats.maxHp * 0.18));
      h.shieldTimer = Math.max(h.shieldTimer || 0, 5.0);
      shockwaves.push({ wx: h.wx, wy: h.wy, radius: 0.25, maxRadius: 1.5, color: '#60a5fa', life: 0.45, maxLife: 0.45 });
      addFloatingText(h.wx, h.wy, `Thủy Kính +${h.shieldHp}`, '#7dd3fc', 1.0);
    }
  }

  if (skillKey === 'e') {
    // Liên Diễm Bộc + Yếu Quyết E (hồi 10% Huyết Khí & tăng hộ thuẫn)
    setHeroCast('e', syncAttackDur(0.42, false), h.facing);
    Sound.lotus();
    if (h.secretBook && h.secretBook.precept === 'e') {
      const healAmt = Math.round(stats.maxHp * 0.10);
      h.hp = Math.min(stats.maxHp, h.hp + healAmt);
      h.shieldHp = Math.max(h.shieldHp || 0, Math.round(stats.maxHp * 0.14));
      h.shieldTimer = Math.max(h.shieldTimer || 0, 4.5);
      addFloatingText(h.wx, h.wy, `+${healAmt} HP`, '#86efac', 0.96, 'Liên Diễm Quyết');
    }
    shockwaves.push({ wx: h.wx, wy: h.wy, radius: 0.3, maxRadius: 3.1, color: '#f97316', life: 0.48, maxLife: 0.48 });
    vfxEffects.push({ kind: 'lotus', wx: h.wx, wy: h.wy, radius: 3.1, life: 0.65, maxLife: 0.65 });
    vfxEffects.push({ kind: 'ash', wx: h.wx, wy: h.wy, radius: 3.05, seed: Math.random() * 100, life: 1.0, maxLife: 1.0 });
    spawnBurstParticles(h.wx, h.wy, 16, '#fb923c', 18, 110);
    spawnBurstParticles(h.wx, h.wy, 18, '#fde047', 12, 92);
    let hitAny = false;
    for (const mob of monsters) {
      if (!mob.alive) continue;
      const d = dist(h.wx, h.wy, mob.wx, mob.wy);
      if (d <= 3.15) {
        applyDamageToMonster(mob, effMult, true);
        if (d > 0.05 && !mob.isBoss) {
          mob.wx = clamp(mob.wx + ((mob.wx - h.wx) / d) * 0.7, 1, MAP_SIZE - 2);
          mob.wy = clamp(mob.wy + ((mob.wy - h.wy) / d) * 0.7, 1, MAP_SIZE - 2);
        }
        hitAny = true;
      }
    }
    if (!hitAny) pushLog('Thi triển Liên Diễm Bộc!');
    hooks.updateHUD();
    return true;
  }

  if (skillKey === 'r') {
    // Hỏa Vân Giáng Thế (Ultimate AoE meteor strike + burn + slow)
    let anchorMob = (targetMob && targetMob.alive) ? targetMob : findNearestLivingMonster(h.wx, h.wy);
    let cx = h.wx + Math.cos(h.facing) * 2.2;
    let cy = h.wy + Math.sin(h.facing) * 2.2;
    if (anchorMob && dist(h.wx, h.wy, anchorMob.wx, anchorMob.wy) <= sk.range + 1.4) {
      cx = anchorMob.wx;
      cy = anchorMob.wy;
      h.facing = Math.atan2(cy - h.wy, cx - h.wx);
    }
    cx = clamp(cx, 1.2, MAP_SIZE - 1.5);
    cy = clamp(cy, 1.2, MAP_SIZE - 1.5);

    setHeroCast('r', syncAttackDur(0.50, false), h.facing);
    Sound.meteor();
    hooks.triggerCameraShake(5.8, 0.24);
    shockwaves.push({ wx: cx, wy: cy, radius: 0.25, maxRadius: 3.3, color: '#dc2626', life: 0.58, maxLife: 0.58 });
    shockwaves.push({ wx: cx, wy: cy, radius: 0.12, maxRadius: 2.3, color: '#fde047', life: 0.44, maxLife: 0.44 });
    vfxEffects.push({ kind: 'meteor', wx: cx, wy: cy, radius: 3.1, life: 0.85, maxLife: 0.85 });
    vfxEffects.push({ kind: 'ash', wx: cx, wy: cy, radius: 2.9, seed: Math.random() * 100, life: 1.0, maxLife: 1.0 });
    vfxEffects.push({ kind: 'qiPillar', wx: h.wx, wy: h.wy, followHero: true, primary: '#ef4444', secondary: '#fde047', life: 0.48, maxLife: 0.48 });
    spawnBurstParticles(cx, cy, 34, '#ef4444', 22, 130);
    spawnBurstParticles(cx, cy, 24, '#fde047', 16, 110);
    addFloatingText(cx, cy, 'HỎA VÂN GIÁNG THẾ!', '#fde047', 1.28, 'Thiêu Đốt · Làm Chậm');

    let hitCount = 0;
    for (const mob of monsters) {
      if (!mob.alive) continue;
      if (dist(cx, cy, mob.wx, mob.wy) <= 3.15) {
        applyDamageToMonster(mob, effMult, true);
        if (mob.alive) {
          mob.burnTimer = Math.max(mob.burnTimer || 0, 3.0);
          mob.burnTick = 0.65;
          mob.slowTimer = Math.max(mob.slowTimer || 0, 2.5);
        }
        hitCount++;
      }
    }
    if (hitCount > 0) {
      pushLog(`★ Tuyệt kỹ [Hỏa Vân Giáng Thế Lv.${lv}] thiêu rụi ${hitCount} yêu thú!`, 'hoangkim');
    } else {
      pushLog('Thi triển Hỏa Vân Giáng Thế!');
    }
    hooks.updateHUD();
    return true;
  }

  let tx, ty, targetId = null;
  if (targetMob && targetMob.alive) {
    tx = targetMob.wx;
    ty = targetMob.wy;
    targetId = targetMob.id;
    h.facing = Math.atan2(ty - h.wy, tx - h.wx);
  } else if (skillKey === 'q' || skillKey === 'w') {
    let aimAngle = h.facing;
    if (worldState.lastPointerWorld && dist(h.wx, h.wy, worldState.lastPointerWorld.wx, worldState.lastPointerWorld.wy) > 0.25) {
      aimAngle = Math.atan2(worldState.lastPointerWorld.wy - h.wy, worldState.lastPointerWorld.wx - h.wx);
      h.facing = aimAngle;
    }
    tx = clamp(h.wx + Math.cos(aimAngle) * sk.range, 0.8, MAP_SIZE - 1.2);
    ty = clamp(h.wy + Math.sin(aimAngle) * sk.range, 0.8, MAP_SIZE - 1.2);
  } else {
    return false;
  }

  const tipWx = h.wx + Math.cos(h.facing) * 0.48;
  const tipWy = h.wy + Math.sin(h.facing) * 0.48;

  if (skillKey === 'q') {
    const isPreceptQ = !!(h.secretBook && h.secretBook.precept === 'q');
    setHeroCast('q', syncAttackDur(0.36, true), h.facing);
    vfxEffects.push({
      kind: 'slash',
      wx: h.wx,
      wy: h.wy,
      screenAngle: h.castScreenAngle,
      radius: 44,
      dir: Math.random() < 0.5 ? 1 : -1,
      primary: '#fb923c',
      secondary: '#ef4444',
      life: 0.24,
      maxLife: 0.24
    });
    spawnBurstParticles(tipWx, tipWy, 30, '#fde047', 6, 52);
    projectiles.push({
      kind: 'fireball',
      wx: h.wx + Math.cos(h.facing) * 0.22,
      wy: h.wy + Math.sin(h.facing) * 0.22,
      z: 30,
      targetId,
      tx,
      ty,
      dirX: Math.cos(h.facing),
      dirY: Math.sin(h.facing),
      speed: isPreceptQ ? 11.2 : 9.8,
      dmgMult: effMult * lowMpPenalty * (isPreceptQ ? 1.22 : 1.0),
      life: 2.2,
      age: 0,
      impacted: false,
      fadeTimer: 0,
      fadeMax: 0.28,
      lastScreenAng: h.castScreenAngle,
      trail: []
    });
  } else if (skillKey === 'w') {
    const isPreceptW = !!(h.secretBook && h.secretBook.precept === 'w');
    if (isPreceptW) {
      state.skillCd.w = Math.max(0.5, state.skillCd.w - 0.6);
    }
    setHeroCast('w', syncAttackDur(0.40, false), h.facing);
    // Rotating fire rune circle under target feet + ascending spiraling Fire Dragon column + 0.20s camera shake!
    hooks.triggerCameraShake(5.0, 0.20);
    vfxEffects.push({
      kind: 'twinSlash',
      wx: h.wx,
      wy: h.wy,
      screenAngle: h.castScreenAngle,
      radius: 56,
      primary: '#f97316',
      secondary: '#fde047',
      life: 0.34,
      maxLife: 0.34
    });
    vfxEffects.push({
      kind: 'dragonRune',
      wx: tx,
      wy: ty,
      radius: 1.9,
      life: 0.78,
      maxLife: 0.78
    });
    vfxEffects.push({
      kind: 'dragonPillar',
      wx: tx,
      wy: ty,
      life: 0.72,
      maxLife: 0.72
    });
    spawnBurstParticles(tipWx, tipWy, 30, '#fde047', 10, 72);
    projectiles.push({
      kind: 'dragon',
      wx: tipWx,
      wy: tipWy,
      z: 30,
      targetId,
      tx,
      ty,
      speed: 10.4,
      dmgMult: effMult,
      life: 2.4,
      age: 0,
      trail: []
    });
  }

  hooks.updateHUD();
  return true;
}

export function grantManualExp(amt) {
  const h = state.hero;
  if (!h.secretBook) h.secretBook = { level: 1, exp: 0, maxLevel: 10, precept: 'q' };
  const mb = h.secretBook;
  if (mb.level >= (mb.maxLevel || 10)) return;
  mb.exp = (mb.exp || 0) + amt;
  let up = false;
  while (mb.level < (mb.maxLevel || 10) && mb.exp >= getManualExpNext(mb.level)) {
    mb.exp -= getManualExpNext(mb.level);
    mb.level++;
    invalidateStats();
    up = true;
  }
  if (up) {
    Sound.levelUp();
    addFloatingText(h.wx, h.wy, `MẬT TỊCH ĐẠT THÀNH ${mb.level}!`, '#38bdf8', 1.24, '+3.5% Công · +35 HP · +1% Hồi Khí');
    pushLog(`★ Lĩnh ngộ [Hỏa Vân Chân Kinh] đạt Thành ${mb.level}/10!`, 'blue');
    hooks.renderSkills();
    hooks.renderAttributes();
  }
}

export function applyDamageToMonster(mob: any, dmgMult: number, isAoE = false, fromSetProc: boolean | string = false) {
  if (!mob.alive) return;
  const h = state.hero;
  const stats = getDerivedStats();

  // Balanced attack power with Ngũ Hành 5-element affinity
  const rawBase = (stats.atk * 0.88 + stats.fireDmg * 0.76) * dmgMult;
  const variance = rand(0.92, 1.08);
  const isCounter = mob.element === 'Hàn Thiết';
  const isWood = mob.element === 'Mộc Linh';
  const counterMult = isCounter ? 1.20 : (isWood ? 1.08 : 1.0);

  const effArmor = Math.max(0, (mob.armor || 0) * (1 - stats.armorPenPct / 100));
  const armorMit = 135 / (135 + effArmor);
  const bossToughness = mob.isBoss ? 0.72 : (mob.isElite ? 0.82 : 1.0);

  const isCrit = !fromSetProc && Math.random() * 100 < stats.critPct;
  const critMult = isCrit ? (stats.critDmgPct / 100) : 1.0;

  const finalDmg = Math.max(1, Math.round(rawBase * variance * counterMult * armorMit * bossToughness * critMult));
  mob.hp = Math.max(0, mob.hp - finalDmg);
  mob.hitFlash = 0.15;
  mob.aggro = true;

  const showYellow = isCrit || isCounter;
  let subTag = '';
  if (fromSetProc === 'tang_kiem') subTag = 'Kiếm Ảnh Kim Lôi!';
  else if (fromSetProc) subTag = 'Tàn Hỏa!';
  else if (isCrit && isCounter) subTag = 'Bạo Kích · Hỏa Khắc Kim!';
  else if (isCrit) subTag = 'Bạo Kích!';
  else if (isCounter && Math.random() < 0.45) subTag = 'Hỏa Khắc Kim (+20%)';

  addFloatingText(
    mob.wx,
    mob.wy,
    `-${finalDmg}`,
    fromSetProc === 'tang_kiem' ? '#fde047' : (fromSetProc ? '#fb923c' : (showYellow ? '#fde047' : '#ffffff')),
    isCrit ? 1.32 : (isCounter ? 1.12 : 1.0),
    subTag
  );

  Sound.hit(isCrit);
  spawnBurstParticles(mob.wx, mob.wy, 20, isCrit ? '#fde047' : '#f97316', isCrit ? 14 : 8, 70);

  // Hỏa Vân Chi Diệm (4pc): 25% chance to inflict Thiêu Đốt
  if (!fromSetProc && (stats.setCounts.phan_thien || 0) >= 4 && Math.random() < 0.25) {
    mob.burnTimer = 3.0;
    mob.burnTick = 0.7;
  }

  // Hỏa Vân Chi Diệm (6pc): Crit reduces W/E/R cooldown by 1s & triggers Tàn Hỏa splash
  if (isCrit && (stats.setCounts.phan_thien || 0) >= 6) {
    state.skillCd.w = Math.max(0, state.skillCd.w - 1.0);
    state.skillCd.e = Math.max(0, state.skillCd.e - 1.0);
    state.skillCd.r = Math.max(0, state.skillCd.r - 1.0);
    shockwaves.push({ wx: mob.wx, wy: mob.wy, radius: 0.15, maxRadius: 1.85, color: '#fb7185', life: 0.34, maxLife: 0.34 });
    for (const other of monsters) {
      if (!other.alive || other.id === mob.id) continue;
      if (dist(mob.wx, mob.wy, other.wx, other.wy) <= 1.85) {
        applyDamageToMonster(other, 0.85, true, true);
      }
    }
  }

  // Kim Lôi Chiến Giáp (6pc): 22% chance to unleash Kiếm Ảnh Kim Lôi (140% AoE + restore 4% HP/MP)
  if (!fromSetProc && (stats.setCounts.tang_kiem || 0) >= 6 && Math.random() < 0.22) {
    shockwaves.push({ wx: mob.wx, wy: mob.wy, radius: 0.2, maxRadius: 2.3, color: '#fde047', life: 0.42, maxLife: 0.42 });
    spawnBurstParticles(mob.wx, mob.wy, 22, '#fde047', 16, 95);
    h.hp = Math.min(stats.maxHp, h.hp + Math.round(stats.maxHp * 0.04));
    h.mp = Math.min(stats.maxMp, h.mp + Math.round(stats.maxMp * 0.04));
    for (const other of monsters) {
      if (!other.alive || other.id === mob.id) continue;
      if (dist(mob.wx, mob.wy, other.wx, other.wy) <= 2.3) {
        applyDamageToMonster(other, 1.40, true, 'tang_kiem');
      }
    }
  }

  // Hấp Huyết & Hấp Linh
  if (stats.lifeStealPct > 0 && !isAoE) {
    const leechHp = Math.max(1, Math.round(finalDmg * stats.lifeStealPct / 100));
    if (h.hp < stats.maxHp) {
      h.hp = Math.min(stats.maxHp, h.hp + leechHp);
      addFloatingText(h.wx, h.wy, `+${leechHp}`, '#86efac', 0.88);
    }
  }
  if (stats.manaStealPct > 0 && !isAoE) {
    const leechMp = Math.max(1, Math.round(finalDmg * stats.manaStealPct / 100));
    if (h.mp < stats.maxMp) {
      h.mp = Math.min(stats.maxMp, h.mp + leechMp);
    }
  }

  if (mob.hp <= 0) {
    handleMonsterDeath(mob);
  }
}

export function handleMonsterDeath(mob) {
  mob.alive = false;
  mob.respawnTimer = mob.isBoss ? 55.0 : 5.0;
  mob.aggro = false;
  state.hero.kills++;

  if (state.targetMonsterId === mob.id) {
    state.targetMonsterId = null;
  }

  if (mob.isBoss) {
    shockwaves.push({ wx: mob.wx, wy: mob.wy, radius: 0.3, maxRadius: 3.8, color: '#ffd43b', life: 0.78, maxLife: 0.78 });
    shockwaves.push({ wx: mob.wx, wy: mob.wy, radius: 0.2, maxRadius: 2.8, color: '#ef4444', life: 0.62, maxLife: 0.62 });
    spawnBurstParticles(mob.wx, mob.wy, 28, '#ffd43b', 34, 130);
    spawnBurstParticles(mob.wx, mob.wy, 24, '#f97316', 24, 110);
    addFloatingText(mob.wx, mob.wy, `★ ĐÁNH BẠI ${mob.name.toUpperCase()}! ★`, '#ffd43b', 1.35, 'Hồi sinh sau 55 giây');
    pushLog(`★ Chúc mừng! Đã hạ gục [BOSS ${mob.name}] tại ${getCurrentMapDef().bossName} — bảo vật rơi đầy đất!`, 'hoangkim');
  } else {
    spawnBurstParticles(mob.wx, mob.wy, 16, '#fbbf24', 18, 85);
  }
  grantExp(mob.exp, mob.wx, mob.wy);
  grantManualExp(mob.isBoss ? 95 : (14 + mob.tier * 6));
  spawnMonsterLoot(mob);
  hooks.recordBountyKill(mob);
  hooks.recordStoryProgress(mob);
  hooks.updateHUD();
  hooks.saveGame();
}

export function grantExp(amount, wx, wy) {
  const h = state.hero;
  h.exp += amount;
  addFloatingText(wx, wy, `+${amount} EXP`, '#e9d5ff', 0.95);

  let leveled = false;
  while (h.exp >= h.expNext) {
    h.exp -= h.expNext;
    h.level++;
      invalidateStats();
    h.expNext = getExpNext(h.level);
    h.statPoints += 5;
    h.skillPoints = (h.skillPoints || 0) + 1;
    leveled = true;
  }

  if (leveled) {
    const stats = getDerivedStats();
    h.hp = stats.maxHp;
    h.mp = stats.maxMp;
    Sound.levelUp();
    shockwaves.push({ wx: h.wx, wy: h.wy, radius: 0.2, maxRadius: 3.4, color: '#fde047', life: 0.75, maxLife: 0.75 });
    spawnBurstParticles(h.wx, h.wy, 24, '#fde047', 32, 120);
    addFloatingText(h.wx, h.wy, `THĂNG CẤP ${h.level}!`, '#fde047', 1.45, '+5 Tiềm Năng · +1 Võ Học');
    pushLog(`Chúc mừng! Đạt Cấp ${h.level} — hồi đầy Huyết Khí, Linh Nguyên (+5 Tiềm Năng, +1 Điểm Võ Học).`, 'gold');
    hooks.renderAttributes();
    hooks.renderSkills();
    hooks.renderWorldMapModal();
  }
}

export function spawnMonsterLoot(mob) {
  const drops = [];

  // 1. Silver (Ngân lượng) scaled cleanly with map tier
  if (mob.isBoss || Math.random() < 0.84) {
    const amt = mob.isBoss ? randInt(160, 260) * Math.max(1, Math.floor(mob.tier / 2)) : randInt(14, 28) * mob.tier;
    drops.push({
      id: generateUniqueId('loot'),
      kind: 'silver',
      amount: amt,
      label: `${amt} Bạc`,
      color: '#f5cd6a'
    });
  }

  // 1B. Thiên Thạch (Refining Stone) drops
  const stoneChance = mob.isBoss ? 1.0 : (mob.isElite ? 0.56 : (0.14 + mob.tier * 0.03));
  if (Math.random() < stoneChance) {
    const qty = mob.isBoss
      ? (mob.tier >= 12 ? 8 : (mob.tier >= 10 ? 6 : (mob.tier >= 9 ? 5 : (mob.tier >= 7 ? 4 : 2))))
      : (mob.isElite ? (mob.tier >= 11 ? 3 : 2) : (mob.tier >= 5 && Math.random() < 0.35 ? 2 : 1));
    drops.push({
      id: generateUniqueId('loot'),
      kind: 'tianshi',
      amount: qty,
      label: `◆ Thiên Thạch x${qty}`,
      color: '#38bdf8',
      isBlue: true,
      isGold: false
    });
  }

  // 1C. Linh Thạch (Socket Gem) drops on elites & bosses
  const gemChance = mob.isBoss ? (mob.tier >= 7 ? 1.0 : 0.65) : (mob.isElite ? 0.22 : (mob.tier >= 4 ? 0.075 : 0.025));
  if (Math.random() < gemChance) {
    const gKeys = Object.keys(LING_SHI_DEFS);
    const gId = gKeys[randInt(0, gKeys.length - 1)];
    const gDef = LING_SHI_DEFS[gId];
    drops.push({
      id: generateUniqueId('loot'),
      kind: 'lingshi',
      gemId: gId,
      label: `◈ ${gDef.name}`,
      color: gDef.color,
      isBlue: false,
      isGold: true
    });
    pushLog(`◈ Rơi Linh Thạch Khảm: [${gDef.name}] (${gDef.desc})!`, 'hoangkim');
  }

  // 2. Potions (HP, MP, Rejuv, Kim Đan)
  if (mob.isBoss) {
    const isPill = Math.random() < 0.55;
    drops.push({
      id: generateUniqueId('loot'),
      kind: isPill ? 'pot_pill' : 'pot_rejuv',
      label: isPill ? 'Kim Đan Dược' : 'Tử Hà Linh Lộ',
      color: isPill ? '#fde047' : '#e879f9'
    });
  } else if (Math.random() < 0.45) {
    const rPot = Math.random();
    if (mob.tier >= 3 && rPot < 0.16) {
      drops.push({ id: generateUniqueId('loot'), kind: 'pot_pill', label: 'Kim Đan Dược', color: '#fde047' });
    } else if (mob.tier >= 2 && rPot < 0.36) {
      drops.push({ id: generateUniqueId('loot'), kind: 'pot_rejuv', label: 'Tử Hà Linh Lộ', color: '#e879f9' });
    } else {
      const isHp = Math.random() < 0.55;
      drops.push({
        id: generateUniqueId('loot'),
        kind: isHp ? 'pot_hp' : 'pot_mp',
        label: isHp ? 'Huyết Hoàn Đan' : 'Linh Tuyền Đan',
        color: isHp ? '#fca5a5' : '#93c5fd'
      });
    }
  }

  // 3. Equipment (Tier-scaled across Maps 1–3; Kim Lôi Set drops in Xích Diệm Cốc & Kim Lôi Sơn Trang!)
  const preferSet = worldState.activeMapId === 'tang_kiem'
    ? 'tang_kiem'
    : ((worldState.activeMapId === 'huyet_nguc' || worldState.activeMapId === 'bang_phong' || worldState.activeMapId === 'thien_ma')
      ? null
      : (worldState.activeMapId === 'xich_diem' && Math.random() < 0.55 ? 'tang_kiem' : null));

  if (mob.isBoss) {
    if (worldState.activeMapId === 'tang_kiem' || worldState.activeMapId === 'huyet_nguc' || worldState.activeMapId === 'bang_phong' || worldState.activeMapId === 'thien_ma' || Math.random() < 0.62) {
      const setIt = generateSetItem(preferSet, mob.tier);
      drops.push({
        id: generateUniqueId('loot'),
        kind: 'equip',
        item: setIt,
        label: `✦ ${setIt.name} ✦`,
        color: '#fda4af',
        isBlue: false,
        isGold: true
      });
      pushLog(`✦ [BOSS RỚT TRUYỀN THẾ] ${setIt.name} (${SET_DEFS[setIt.setId].shortName} · Bậc ${setIt.tier})!`, 'mythic');
    } else {
      const tp = generateHoangKimWeapon(mob.tier);
      drops.push({
        id: generateUniqueId('loot'),
        kind: 'equip',
        item: tp,
        label: `★ ${tp.name} ★`,
        color: '#ffd43b',
        isBlue: false,
        isGold: true
      });
      pushLog(`★ [BOSS RỚT TUYỆT PHẨM] ${tp.name} (Bậc ${tp.tier})!`, 'hoangkim');
    }

    const bRoll = Math.random();
    if (bRoll < 0.38) {
      const tp2 = generateHoangKimWeapon(mob.tier);
      drops.push({
        id: generateUniqueId('loot'),
        kind: 'equip',
        item: tp2,
        label: `★ ${tp2.name} ★`,
        color: '#ffd43b',
        isBlue: false,
        isGold: true
      });
    } else {
      const forceRarity = bRoll < 0.85 ? 'purple' : 'blue';
      const eq2 = generateEquipment(mob.tier, forceRarity);
      const rm2 = RARITY_META[eq2.rarity] || RARITY_META.purple;
      drops.push({
        id: generateUniqueId('loot'),
        kind: 'equip',
        item: eq2,
        label: eq2.name,
        color: rm2.color,
        isBlue: true,
        isGold: false
      });
    }
    Sound.dropGold();
  } else {
    const mythicChance = mob.tier >= 5 ? 0.12 : (mob.tier >= 3 ? 0.08 : (mob.tier === 2 ? 0.05 : 0.025));
    const goldChance = mob.tier >= 5 ? 0.13 : (mob.tier >= 3 ? 0.09 : (mob.tier === 2 ? 0.06 : 0.035));
    const pitySpecial = state.hero.kills > 0 && state.hero.kills % 10 === 0;
    const specialRoll = Math.random();

    if (pitySpecial || specialRoll < mythicChance) {
      const setIt = generateSetItem(preferSet, mob.tier);
      drops.push({
        id: generateUniqueId('loot'),
        kind: 'equip',
        item: setIt,
        label: `✦ ${setIt.name} ✦`,
        color: '#fda4af',
        isBlue: false,
        isGold: true
      });
      Sound.dropGold();
      shockwaves.push({ wx: mob.wx, wy: mob.wy, radius: 0.2, maxRadius: 2.7, color: '#fb7185', life: 0.65, maxLife: 0.65 });
      spawnBurstParticles(mob.wx, mob.wy, 22, '#fda4af', 24, 95);
      pushLog(`✦ [TRUYỀN THẾ] Rơi bộ trang bị: ${setIt.name} (${SET_DEFS[setIt.setId].shortName} · Bậc ${setIt.tier})!`, 'mythic');
    } else if (specialRoll < mythicChance + goldChance) {
      const tp = generateHoangKimWeapon(mob.tier);
      drops.push({
        id: generateUniqueId('loot'),
        kind: 'equip',
        item: tp,
        label: `★ ${tp.name} ★`,
        color: '#ffd43b',
        isBlue: false,
        isGold: true
      });
      Sound.dropGold();
      shockwaves.push({ wx: mob.wx, wy: mob.wy, radius: 0.2, maxRadius: 2.6, color: '#ffd43b', life: 0.65, maxLife: 0.65 });
      spawnBurstParticles(mob.wx, mob.wy, 22, '#fde047', 24, 95);
      pushLog(`★ [TUYỆT PHẨM] Rơi thần binh: ${tp.name} (Bậc ${tp.tier})!`, 'hoangkim');
    } else if (Math.random() < mob.dropChance) {
      const eq = generateEquipment(mob.tier);
      const rm = RARITY_META[eq.rarity] || RARITY_META.white;
      drops.push({
        id: generateUniqueId('loot'),
        kind: 'equip',
        item: eq,
        label: eq.name,
        color: rm.color,
        isBlue: eq.rarity === 'blue' || eq.rarity === 'purple',
        isGold: false
      });
      if (eq.rarity === 'purple') {
        Sound.dropBlue();
        pushLog(`Rơi [Linh Phẩm]: ${eq.name} (Bậc ${eq.tier})!`, 'purple');
      } else if (eq.rarity === 'blue') {
        Sound.dropBlue();
        pushLog(`Rơi [Tinh Phẩm]: ${eq.name} (Bậc ${eq.tier})!`, 'blue');
      }
    }
  }

  drops.forEach((d, idx) => {
    const ang = (idx / Math.max(1, drops.length)) * Math.PI * 2 + rand(-0.35, 0.35);
    const rad = rand(0.55, 1.15);
    d.wx = clamp(mob.wx + Math.cos(ang) * rad, 1.2, MAP_SIZE - 1.8);
    d.wy = clamp(mob.wy + Math.sin(ang) * rad, 1.2, MAP_SIZE - 1.8);
    d.age = 0;
    d.ttl = d.isGold ? 180 : 55;
    d.screenBox = null;
    groundLoots.push(d);
  });
}

export function shouldAutoSellItem(item: any, modeOverride?: any) {
  if (!item || item.locked) return false;
  const mode = modeOverride !== undefined ? modeOverride : (state.hero.autoSellMode || 'power');
  if (mode === 'off') return false;
  const rank = RARITY_RANK[item.rarity] ?? 0;

  if (mode === 'power') {
    const cur = state.hero.equipped[item.slot];
    if (!cur) return false;
    return getItemPowerScore(item) < getItemPowerScore(cur);
  }
  if (mode === 'equipped') {
    const eq = state.hero.equipped;
    const cur = eq[item.slot];
    if (!cur) return false;
    // Never auto-sell higher-tier upgrades from new training maps!
    if ((item.tier || 1) > (cur.tier || 1) && rank >= 2) return false;
    return rank < (RARITY_RANK[cur.rarity] ?? 0);
  }
  if (mode === 'blue') return rank < 1;
  if (mode === 'purple') return rank < 2;
  if (mode === 'gold') return rank < 3;
  return false;
}

export function pickupLoot(loot) {
  const idx = groundLoots.indexOf(loot);
  if (idx === -1) return false;
  const h = state.hero;

  if (loot.kind === 'silver') {
    h.silver += loot.amount;
    Sound.coin();
    addFloatingText(h.wx, h.wy, `+${loot.amount} Bạc`, '#f5cd6a', 0.95);
  } else if (loot.kind === 'tianshi') {
    h.tianShi = (h.tianShi || 0) + (loot.amount || 1);
    Sound.dropBlue();
    addFloatingText(h.wx, h.wy, `+${loot.amount || 1} Thiên Thạch`, '#38bdf8', 1.0);
    hooks.renderInventory();
    hooks.renderForgeModal();
  } else if (loot.kind === 'lingshi') {
    if (!h.lingShi) h.lingShi = { fire: 0, iron: 0, wind: 0, pen: 0 };
    h.lingShi[loot.gemId] = (h.lingShi[loot.gemId] || 0) + 1;
    const gDef = LING_SHI_DEFS[loot.gemId] || { name: 'Linh Thạch', color: '#67e8f9' };
    Sound.dropGold();
    addFloatingText(h.wx, h.wy, `◈ +1 ${gDef.name}`, gDef.color, 1.08);
    pushLog(`◈ Đã nhặt Linh Thạch [${gDef.name}] — tới Thợ Rèn để khảm lên trang bị!`, 'hoangkim');
    hooks.renderInventory();
    hooks.renderForgeModal();
  } else if (loot.kind === 'pot_hp') {
    h.hpPotions++;
    Sound.equip();
    addFloatingText(h.wx, h.wy, '+1 Huyết Đan', '#fca5a5', 0.92);
  } else if (loot.kind === 'pot_mp') {
    h.mpPotions++;
    Sound.equip();
    addFloatingText(h.wx, h.wy, '+1 Linh Đan', '#93c5fd', 0.92);
  } else if (loot.kind === 'pot_rejuv') {
    h.rejuvPotions = (h.rejuvPotions || 0) + 1;
    Sound.equip();
    addFloatingText(h.wx, h.wy, '+1 Tử Hà Lộ', '#e879f9', 0.96);
  } else if (loot.kind === 'pot_pill') {
    h.pillPotions = (h.pillPotions || 0) + 1;
    Sound.dropBlue();
    addFloatingText(h.wx, h.wy, '+1 Kim Đan', '#fde047', 1.0);
  } else if (loot.kind === 'equip') {
    const rm = RARITY_META[loot.item.rarity] || RARITY_META.white;
    if (shouldAutoSellItem(loot.item)) {
      h.silver += loot.item.price;
      Sound.coin();
      addFloatingText(h.wx, h.wy, `+${loot.item.price} Bạc`, '#f5cd6a', 0.92, 'Tự bán');
      pushLog(`Tự bán [${rm.name}] ${loot.item.name} → +${loot.item.price} Bạc.`, 'gold');
    } else {
      if (h.bag.length >= BAG_CAPACITY) {
        pushLog(`Hành trang đã đầy (${BAG_CAPACITY}/${BAG_CAPACITY})! Hãy bán hoặc phân giải bớt đồ.`, 'warn');
        return false;
      }
      h.bag.push(loot.item);
      if (loot.item.rarity === 'mythic' || loot.item.rarity === 'gold') {
        Sound.dropGold();
        addFloatingText(h.wx, h.wy, `★ Nhặt: ${loot.item.name}`, rm.color, 1.12, rm.name);
        pushLog(`★ Đã thu thập [${rm.name}] ${loot.item.name} — mở Hành Trang (F3) để mặc!`, rm.logCls);
      } else {
        Sound.equip();
        addFloatingText(h.wx, h.wy, `Nhặt: ${loot.item.name}`, rm.color, 0.96);
        if (loot.item.rarity === 'purple' || loot.item.rarity === 'blue') {
          pushLog(`Đã nhặt [${loot.item.name}] vào Hành Trang (F3).`, rm.logCls);
        }
      }
      hooks.renderInventory();
    }
  }

  if (loot.id === 'loot_hk_showcase') {
    state.hero.showcaseClaimed = true;
  }
  groundLoots.splice(idx, 1);
  if (state.targetLootId === loot.id) state.targetLootId = null;
  hooks.updateHUD();
  hooks.saveGame();
  return true;
}

