import { Sound } from '../audio/sound';
import { BAG_CAPACITY, HALF_H, HALF_W, MAP_SIZE } from '../shared/constants';
import { computeMonsterHitDamage } from '../shared/combatFormula';
import { clamp, dist, isoToScreen, rand, screenToIso, snapIso8Dir, worldAngleToIso8Dir } from '../shared/isoMath';
import { SKILLS } from '../shared/skills';
import { resolvePropCollision } from './collision';
import {
  applyDamageToMonster,
  castSkill,
  drinkPotion,
  handleMonsterDeath,
  pickupLoot,
  shouldAutoSellItem,
} from './combat';
import {
  addFloatingText,
  camera,
  clickIndicators,
  floatingTexts,
  getCurrentMapDef,
  getDerivedStats,
  groundLoots,
  heroAnim,
  hooks,
  invalidateStats,
  isCampZone,
  isSafeZone,
  mobileInput,
  monsters,
  npcs,
  particles,
  projectiles,
  props,
  pushLog,
  pushParticle,
  shockwaves,
  spawnBurstParticles,
  state,
  vfxEffects,
  viewport,
} from './runtime';

export function updateHeroAnimator(dt, stats) {
  const h = state.hero;
  if (h.dead) {
    heroAnim.state = 'idle';
    heroAnim.castSfxStage = 0;
    return;
  }
  heroAnim.dir = worldAngleToIso8Dir(h.facing);

  // Sync Web Audio cast SFX cleanly once per attack cycle (no overlap even at high TTĐ)
  if (h.castAnim > 0) {
    const castDur = Math.max(0.18, h.castMaxAnim || stats.attackInterval * 0.88);
    const prog = clamp(1 - h.castAnim / castDur, 0, 1);
    heroAnim.state = 'attack';
    if (h.castSkill !== 'f' && h.castSkill !== 'g') {
      if (heroAnim.castSfxStage < 1) {
        heroAnim.castSfxStage = 1;
        Sound.heroGatherFire();
      }
      if (prog >= 0.24 && heroAnim.castSfxStage < 2) {
        heroAnim.castSfxStage = 2;
        Sound.heroCastFireSlash(h.castSkill || 'q');
        const sparkWx = h.wx + Math.cos(h.facing) * 0.52;
        const sparkWy = h.wy + Math.sin(h.facing) * 0.52;
        spawnBurstParticles(sparkWx, sparkWy, 30, '#fde047', 6, 56);
      }
    }
    return;
  }
  heroAnim.castSfxStage = 0;
  heroAnim.state = h.isMoving ? 'move' : 'idle';
}


export function findNearestLivingMonster(wx, wy) {
  let best = null;
  let bestD = Infinity;
  for (const m of monsters) {
    if (!m.alive) continue;
    const d = dist(wx, wy, m.wx, m.wy);
    if (d < bestD) {
      bestD = d;
      best = m;
    }
  }
  return best;
}

export function findNearestLoot(wx, wy, maxRange = 6.5) {
  const bagFull = state.hero.bag.length >= BAG_CAPACITY;
  let best = null;
  let bestScore = Infinity;
  for (const l of groundLoots) {
    if (bagFull && l.kind === 'equip' && !shouldAutoSellItem(l.item)) continue;
    const d = dist(wx, wy, l.wx, l.wy);
    if (d > maxRange) continue;
    // Prioritize Hoàng Kim weapons first, then Blue gear
    const score = d - (l.isGold ? 4.8 : (l.isBlue ? 2.2 : 0));
    if (score < bestScore) {
      bestScore = score;
      best = l;
    }
  }
  return best;
}

export function spawnStepDust(wx, wy, scale = 1.0) {
  const count = scale > 1.1 ? 3 : 2;
  for (let i = 0; i < count; i++) {
    pushParticle({
      wx: wx + rand(-0.18, 0.18),
      wy: wy + rand(-0.18, 0.18),
      z: rand(2, 6),
      vx: rand(-0.12, 0.12),
      vy: rand(-0.12, 0.12),
      vz: rand(12, 24) * scale,
      size: rand(2.2, 3.8) * scale,
      color: i % 2 === 0 ? 'rgba(205, 190, 152, 0.72)' : 'rgba(154, 146, 118, 0.58)',
      additive: false,
      life: 0.34,
      maxLife: 0.34
    });
  }
}

export function moveTowards(entity, tx, ty, speed, dt, isRunning = false) {
  const dx = tx - entity.wx;
  const dy = ty - entity.wy;
  const d = Math.hypot(dx, dy);
  if (d < 0.06) {
    entity.isMoving = false;
    entity.isRunning = false;
    return true;
  }
  const step = Math.min(d, speed * dt);
  const rawNx = entity.wx + (dx / d) * step;
  const rawNy = entity.wy + (dy / d) * step;
  const entityRadius = entity.isBoss ? 0.55 : 0.36;
  const resolved = resolvePropCollision(rawNx, rawNy, entityRadius, props);
  entity.wx = resolved.wx;
  entity.wy = resolved.wy;

  // Classic 8-direction isometric facing snap
  const rawAngle = Math.atan2(dy, dx);
  entity.facing = snapIso8Dir(rawAngle);
  entity.isMoving = true;
  entity.isRunning = isRunning;

  // Authentic martial-arts stride cadence + foot-plant dust puffs
  const prevBeat = Math.floor((entity.walkCycle || 0) / Math.PI);
  const cadence = isRunning ? 4.35 : 3.25;
  entity.walkCycle = (entity.walkCycle || 0) + dt * speed * cadence;
  const curBeat = Math.floor(entity.walkCycle / Math.PI);
  if (curBeat !== prevBeat && isRunning) {
    const dustScale = entity.kind === 'boar' ? 1.3 : 0.9;
    spawnStepDust(entity.wx - (dx / d) * 0.16, entity.wy - (dy / d) * 0.16, dustScale);
  }

  return step >= d - 0.02;
}

export function updateGame(dt) {
  const h = state.hero;
  const stats = getDerivedStats();
  h.isMoving = false;
  h.isRunning = false;

  // Cooldowns & Buff Timers
  state.skillCd.q = Math.max(0, state.skillCd.q - dt);
  state.skillCd.w = Math.max(0, state.skillCd.w - dt);
  state.skillCd.e = Math.max(0, state.skillCd.e - dt);
  state.skillCd.r = Math.max(0, state.skillCd.r - dt);
  state.skillCd.f = Math.max(0, state.skillCd.f - dt);
  state.skillCd.g = Math.max(0, state.skillCd.g - dt);
  state.potionCd.hp = Math.max(0, state.potionCd.hp - dt);
  state.potionCd.mp = Math.max(0, state.potionCd.mp - dt);
  state.potionCd.rejuv = Math.max(0, (state.potionCd.rejuv || 0) - dt);
  state.potionCd.pill = Math.max(0, (state.potionCd.pill || 0) - dt);
  if (h.castAnim > 0) h.castAnim = Math.max(0, h.castAnim - dt);
  if ((h.castPoseTimer || 0) > 0) h.castPoseTimer = Math.max(0, h.castPoseTimer - dt);
  // Dynamically shift Pentatonic Wuxia BGM intensity when entering Hắc Phong Trại
  Sound.setBgmIntensity(isCampZone(h.wx, h.wy));
  if (h.buffs) {
    const hadF = h.buffs.f > 0;
    const hadG = h.buffs.g > 0;
    const hadPill = (h.buffs.pill || 0) > 0;
    h.buffs.f = Math.max(0, h.buffs.f - dt);
    h.buffs.g = Math.max(0, h.buffs.g - dt);
    h.buffs.pill = Math.max(0, (h.buffs.pill || 0) - dt);
    if ((hadF && h.buffs.f <= 0) || (hadG && h.buffs.g <= 0) || (hadPill && h.buffs.pill <= 0)) {
      invalidateStats();
      hooks.renderAttributes();
      hooks.renderSkills();
    }
  }
  if ((h.shieldTimer || 0) > 0) {
    h.shieldTimer = Math.max(0, h.shieldTimer - dt);
    if (h.shieldTimer <= 0) h.shieldHp = 0;
  }
  if ((h.ironBuffTimer || 0) > 0) h.ironBuffTimer = Math.max(0, h.ironBuffTimer - dt);
  if ((h.ironBuffCd || 0) > 0) h.ironBuffCd = Math.max(0, h.ironBuffCd - dt);

  // Passive gentle regen (boosted rapidly inside Mộc Khê Trấn Safe Zone)
  if (!h.dead) {
    const inSafe = isSafeZone(h.wx, h.wy);
    h.hp = Math.min(stats.maxHp, h.hp + stats.maxHp * (inSafe ? 0.085 : 0.008) * dt);
    h.mp = Math.min(stats.maxMp, h.mp + stats.maxMp * (inSafe ? 0.12 : 0.032) * dt);
  }

  // AUTO-TRAIN LOGIC
  if (state.autoTrain && !h.dead) {
    // 1. Auto drink Rejuv when both HP & MP low (or HP critical & out of HP pots), then HP / MP
    if (
      ((h.hp / stats.maxHp < 0.45 && h.mp / stats.maxMp < 0.45) || (h.hp / stats.maxHp < 0.35 && h.hpPotions <= 0)) &&
      (h.rejuvPotions || 0) > 0 && (state.potionCd.rejuv || 0) <= 0
    ) {
      drinkPotion('rejuv');
    }
    if (h.hp / stats.maxHp < 0.5 && h.hpPotions > 0 && state.potionCd.hp <= 0) {
      drinkPotion('hp');
    }
    if (h.mp / stats.maxMp < 0.3 && h.mpPotions > 0 && state.potionCd.mp <= 0) {
      drinkPotion('mp');
    }

    // 2. Auto pick up nearby loot if no manual walk override
    if (!state.moveTarget) {
      const nearLoot = findNearestLoot(h.wx, h.wy, 6.8);
      if (nearLoot) {
        state.targetLootId = nearLoot.id;
        state.targetMonsterId = null;
      } else {
        // 3. Auto acquire nearest living monster
        let mob = monsters.find(m => m.id === state.targetMonsterId && m.alive);
        if (!mob) {
          mob = findNearestLivingMonster(h.wx, h.wy);
          state.targetMonsterId = mob ? mob.id : null;
        }
      }
    }
  }

  // HERO MOVEMENT & ACTIONS (Virtual Joystick + Walk/Run momentum)
  if (!h.dead) {
    // Hold-to-attack on Mobile primary Q button (can cast while moving!)
    if (mobileInput.attackHeld && state.skillCd.q <= 0) {
      const lockedMob = monsters.find((m) => m.id === state.targetMonsterId && m.alive);
      const nearMob = lockedMob || findNearestLivingMonster(h.wx, h.wy);
      const inRangeMob =
        nearMob && dist(h.wx, h.wy, nearMob.wx, nearMob.wy) <= SKILLS.q.range + 0.9 ? nearMob : null;
      if (inRangeMob) state.targetMonsterId = inRangeMob.id;
      castSkill('q', inRangeMob, true);
    }

    if (mobileInput.joyActive && mobileInput.joyMag > 0.12) {
      // Manual joystick immediately overrides auto-walk / NPC / loot walk
      state.moveTarget = null;
      state.targetNpcId = null;
      state.targetLootId = null;
      const isoVec = screenToIso(mobileInput.joyScreenX * 2, mobileInput.joyScreenY * 2);
      const vLen = Math.hypot(isoVec.wx, isoVec.wy) || 1;
      const dirWx = isoVec.wx / vLen;
      const dirWy = isoVec.wy / vLen;
      const runMode = mobileInput.joyMag > 0.45;
      const effSpeed = stats.moveSpeed * (0.48 + 0.52 * mobileInput.joyMag);
      moveTowards(h, h.wx + dirWx * 2.2, h.wy + dirWy * 2.2, effSpeed, dt, runMode);
    } else if (state.targetNpcId) {
      const npc = npcs.find(n => n.id === state.targetNpcId);
      if (!npc) {
        state.targetNpcId = null;
      } else {
        const d = dist(h.wx, h.wy, npc.wx, npc.wy);
        if (d <= 2.15) {
          state.targetNpcId = null;
          hooks.openNpcWindow(npc.kind);
        } else {
          moveTowards(h, npc.wx, npc.wy, stats.moveSpeed, dt, d > 1.2);
        }
      }
    } else if (state.targetLootId) {
      const loot = groundLoots.find(l => l.id === state.targetLootId);
      if (!loot) {
        state.targetLootId = null;
      } else {
        const d = dist(h.wx, h.wy, loot.wx, loot.wy);
        if (d <= 0.95) {
          pickupLoot(loot);
        } else {
          moveTowards(h, loot.wx, loot.wy, stats.moveSpeed, dt, d > 1.2);
        }
      }
    } else if (state.moveTarget) {
      const dTarget = dist(h.wx, h.wy, state.moveTarget.wx, state.moveTarget.wy);
      const runMode = dTarget > 1.15;
      const effSpeed = runMode ? stats.moveSpeed : stats.moveSpeed * 0.72;
      const arrived = moveTowards(h, state.moveTarget.wx, state.moveTarget.wy, effSpeed, dt, runMode);
      if (arrived) state.moveTarget = null;
    } else if (state.targetMonsterId) {
      const mob = monsters.find(m => m.id === state.targetMonsterId && m.alive);
      if (!mob) {
        state.targetMonsterId = null;
      } else {
        // Decide which skill to cast
        let useKey = state.activeSkill;
        if (state.autoTrain) {
          // Auto-cast active buffs F / G before engaging when ready
          if ((!h.buffs || h.buffs.f <= 0) && state.skillCd.f <= 0 && h.mp >= SKILLS.f.mpCost) {
            castSkill('f', null);
          } else if ((!h.buffs || h.buffs.g <= 0) && state.skillCd.g <= 0 && h.mp >= SKILLS.g.mpCost) {
            castSkill('g', null);
          }

          // Smart skill rotation in Auto-Train: R Ultimate -> E AoE -> W Dragon -> Q Spam
          const nearbyCount = monsters.filter(m => m.alive && dist(h.wx, h.wy, m.wx, m.wy) <= 2.9).length;
          const clusterCount = monsters.filter(m => m.alive && dist(mob.wx, mob.wy, m.wx, m.wy) <= 2.8).length;
          if (state.skillCd.r <= 0 && h.mp >= SKILLS.r.mpCost && (mob.tier >= 2 || clusterCount >= 2 || mob.hp > mob.maxHp * 0.55)) {
            useKey = 'r';
          } else if (nearbyCount >= 2 && state.skillCd.e <= 0 && h.mp >= SKILLS.e.mpCost) {
            useKey = 'e';
          } else if (state.skillCd.w <= 0 && h.mp >= SKILLS.w.mpCost) {
            useKey = 'w';
          } else {
            useKey = 'q';
          }
        }

        const skRange = SKILLS[useKey].range;
        const d = dist(h.wx, h.wy, mob.wx, mob.wy);
        if (d > skRange - 0.15) {
          moveTowards(h, mob.wx, mob.wy, stats.moveSpeed, dt, true);
        } else {
          castSkill(useKey, mob);
        }
      }
    }
  }

  // Update 6-Frame Hero Sprite Animator (0-1: Idle, 2-3: Move, 4-5: Attack synced with TTĐ)
  updateHeroAnimator(dt, stats);

  // MONSTER AI & RESPAWN
  for (const mob of monsters) {
    if (!mob.alive) {
      mob.respawnTimer -= dt;
      if (mob.respawnTimer <= 0) {
        mob.alive = true;
        mob.hp = mob.maxHp;
        mob.wx = clamp(mob.homeX + rand(-0.9, 0.9), 1.5, MAP_SIZE - 2);
        mob.wy = clamp(mob.homeY + rand(-0.9, 0.9), 1.5, MAP_SIZE - 2);
        mob.aggro = false;
        mob.hitFlash = 0;
        mob.enraged = false;
        if (mob.isBoss) {
          shockwaves.push({ wx: mob.wx, wy: mob.wy, radius: 0.3, maxRadius: 3.4, color: '#ef4444', life: 0.75, maxLife: 0.75 });
          spawnBurstParticles(mob.wx, mob.wy, 22, '#ffd43b', 22, 95);
          pushLog(`☠ [BOSS TÁI XUẤT] ${mob.name} đã hồi sinh tại ${getCurrentMapDef().bossName}!`, 'hoangkim');
        } else {
          spawnBurstParticles(mob.wx, mob.wy, 12, '#cbd5e1', 8, 45);
        }
      }
      continue;
    }

    if (mob.hitFlash > 0) mob.hitFlash = Math.max(0, mob.hitFlash - dt);
    if (mob.attackAnim > 0) mob.attackAnim = Math.max(0, mob.attackAnim - dt);
    if (mob.cdTimer > 0) mob.cdTimer = Math.max(0, mob.cdTimer - dt);
    if ((mob.slowTimer || 0) > 0) mob.slowTimer = Math.max(0, mob.slowTimer - dt);

    // Boss Enrage (< 40% HP): +32% ATK & faster slam cadence!
    if (mob.isBoss && !mob.enraged && mob.hp > 0 && mob.hp <= mob.maxHp * 0.4) {
      mob.enraged = true;
      shockwaves.push({ wx: mob.wx, wy: mob.wy, radius: 0.25, maxRadius: 3.8, color: '#ef4444', life: 0.65, maxLife: 0.65 });
      spawnBurstParticles(mob.wx, mob.wy, 26, '#ef4444', 24, 115);
      addFloatingText(mob.wx, mob.wy, '☠ CUỒNG BẠO!', '#ef4444', 1.38, '+32% Sát thương · Đánh nhanh hơn');
      pushLog(`☠ [BOSS CUỒNG BẠO] ${mob.name} nổi giận dưới 40% máu — sát thương tăng mạnh!`, 'warn');
    }

    // Helper: apply monster melee/cleave hit to hero (balanced defense mitigation)
    const applyHitToHero = (isBossHeavy = false) => {
      const heroMit = 140 / (140 + Math.max(0, stats.def * 1.15));
      const enrageMult = (mob.isBoss && mob.enraged) ? 1.32 : 1.0;
      const isBossCrit = isBossHeavy && Math.random() < 0.32;
      const isEliteCrit = !isBossHeavy && !!mob.isElite && Math.random() < 0.22;
      const strikeMult = isBossCrit
        ? 1.55
        : (isBossHeavy ? 1.32 : (isEliteCrit ? 1.35 : 1.0));
      let rawHit = Math.max(
        3,
        Math.round(mob.atk * enrageMult * rand(0.88, 1.12) * strikeMult * heroMit * (1 - stats.elemResPct / 100))
      );

      if ((stats.setCounts.huyen_thiet || 0) >= 6 && h.hp < stats.maxHp * 0.4 && (h.ironBuffCd || 0) <= 0) {
        h.ironBuffTimer = 6.0;
        h.ironBuffCd = 25.0;
        shockwaves.push({ wx: h.wx, wy: h.wy, radius: 0.2, maxRadius: 2.0, color: '#fbbf24', life: 0.5, maxLife: 0.5 });
        pushLog('★ Kích hoạt Sơn Nhạc Bất Diệt (-30% sát thương & phản 20% trong 6s)!', 'hoangkim');
      }

      if ((h.ironBuffTimer || 0) > 0) {
        const reflect = Math.max(2, Math.round(rawHit * 0.2));
        rawHit = Math.max(1, Math.round(rawHit * 0.7));
        mob.hp = Math.max(0, mob.hp - reflect);
        addFloatingText(mob.wx, mob.wy, `-${reflect}`, '#fde047', 0.9, 'Phản Đòn');
        if (mob.hp <= 0) handleMonsterDeath(mob);
      }

      if ((h.shieldTimer || 0) > 0 && (h.shieldHp || 0) > 0) {
        const absorbed = Math.min(h.shieldHp, rawHit);
        h.shieldHp -= absorbed;
        rawHit -= absorbed;
      }

      if (rawHit > 0) {
        h.hp = Math.max(0, h.hp - rawHit);
        const isHeavyCrit = isBossCrit || isEliteCrit;
        addFloatingText(h.wx, h.wy, `-${rawHit}`, isHeavyCrit ? '#fb7185' : '#f87171', isHeavyCrit ? 1.22 : 1.0, isHeavyCrit ? 'Chí mạng!' : '');
      } else {
        addFloatingText(h.wx, h.wy, 'Hấp thụ', '#7dd3fc', 0.88);
      }

      if (h.hp <= 0) {
        h.dead = true;
        state.autoTrain = false;
        state.moveTarget = null;
        state.targetMonsterId = null;
        document.getElementById('death-overlay').classList.add('show');
        pushLog('Kiếm khách đã trọng thương!', 'warn');
        hooks.updateAutoButton();
      }
    };

    // Hỏa Vân Chi Diệm (4pc) / R Thiêu Đốt DoT tick
    if (mob.burnTimer > 0) {
      mob.burnTimer -= dt;
      mob.burnTick -= dt;
      if (mob.burnTick <= 0) {
        mob.burnTick = 1.0;
        const statBurn = Math.round(stats.atk * 0.45 + stats.fireDmg * 0.55);
        const hpCap = Math.round(mob.maxHp * (mob.isBoss ? 0.012 : 0.035));
        const burnDmg = Math.max(8, Math.min(statBurn, hpCap));
        mob.hp = Math.max(0, mob.hp - burnDmg);
        addFloatingText(mob.wx, mob.wy, `-${burnDmg}`, '#fb923c', 0.92, 'Thiêu Đốt');
        spawnBurstParticles(mob.wx, mob.wy, 18, '#f97316', 5, 45);
        if (mob.hp <= 0) {
          mob.burnTimer = 0;
          handleMonsterDeath(mob);
          continue;
        }
      }
    }

    mob.isMoving = false;
    mob.isRunning = false;
    const distHero = dist(mob.wx, mob.wy, h.wx, h.wy);
    const distHome = dist(mob.wx, mob.wy, mob.homeX, mob.homeY);
    const heroInSafe = isSafeZone(h.wx, h.wy);

    // BOSS THỦ LĨNH: 0.70s Red Fan Warning Telegraph -> 0.32s boss_slam.png Heavy Cleave
    if (mob.isBoss && (mob.telegraphTimer || 0) > 0) {
      mob.telegraphTimer = Math.max(0, mob.telegraphTimer - dt);
      mob.facing = snapIso8Dir(mob.telegraphAngle || mob.facing);
      if (mob.telegraphTimer <= 0) {
        // Execute heavy slam cleave right as telegraph fills to 100%
        mob.cdTimer = (mob.attackCd + 0.35) * (mob.enraged ? 0.82 : 1.0);
        mob.attackMaxAnim = 0.32;
        mob.attackAnim = 0.32;
        const cleaveAng = mob.telegraphAngle || mob.facing;
        const impactWx = clamp(mob.wx + Math.cos(cleaveAng) * 1.35, 1.2, MAP_SIZE - 1.5);
        const impactWy = clamp(mob.wy + Math.sin(cleaveAng) * 1.35, 1.2, MAP_SIZE - 1.5);

        Sound.bossGroundCleave(distHero);
        vfxEffects.push({
          kind: 'bossCleave',
          wx: mob.wx,
          wy: mob.wy,
          worldAngle: cleaveAng,
          radius: 2.65,
          life: 0.32,
          maxLife: 0.32
        });
        shockwaves.push({ wx: impactWx, wy: impactWy, radius: 0.25, maxRadius: 2.55, color: '#ef4444', life: 0.42, maxLife: 0.42 });
        shockwaves.push({ wx: impactWx, wy: impactWy, radius: 0.14, maxRadius: 1.75, color: '#f97316', life: 0.30, maxLife: 0.30 });
        spawnBurstParticles(impactWx, impactWy, 10, '#f97316', 14, 96);
        spawnBurstParticles(impactWx, impactWy, 8, '#cbd5e1', 8, 74, false);
        if (distHero < 14) {
          triggerCameraShake(clamp(6.4 * (1 - distHero / 15), 1.8, 6.2), 0.22);
        }

        // Check whether Hero is still inside the crimson fan cone (radius 2.75, half-angle 0.88 rad)
        if (!h.dead && !heroInSafe) {
          const angToHero = Math.atan2(h.wy - mob.wy, h.wx - mob.wx);
          let angDiff = Math.abs(angToHero - cleaveAng);
          while (angDiff > Math.PI) angDiff = Math.abs(angDiff - Math.PI * 2);
          if (distHero <= 2.75 && angDiff <= 0.88) {
            applyHitToHero(true);
          } else if (distHero <= 4.2) {
            addFloatingText(h.wx, h.wy, 'Né đòn!', '#86efac', 1.02);
          }
        }
      }
      continue;
    }

    if (!h.dead && !heroInSafe && (mob.aggro || distHero < mob.aggroRange)) {
      mob.aggro = true;
      if (distHome > 9.5 && distHero > 6.0) {
        mob.aggro = false;
      } else if (mob.isBoss && distHero <= mob.attackRange + 0.6 && mob.cdTimer <= 0 && mob.attackAnim <= 0) {
        // Boss enters 0.70s crimson fan warning telegraph!
        mob.telegraphMax = 0.70;
        mob.telegraphTimer = 0.70;
        mob.telegraphAngle = Math.atan2(h.wy - mob.wy, h.wx - mob.wx);
        mob.facing = snapIso8Dir(mob.telegraphAngle);
        Sound.bossWindupWhoosh(distHero);
      } else if (distHero > mob.attackRange) {
        if (typeof mob.flankAngle !== 'number') {
          mob.flankAngle = ((monsters.indexOf(mob) * 1.37) % (Math.PI * 2));
        }
        const flankDist = Math.max(0.75, mob.attackRange * 0.82);
        const goalX = distHero > 2.2 ? h.wx : clamp(h.wx + Math.cos(mob.flankAngle) * flankDist, 1.0, MAP_SIZE - 1.4);
        const goalY = distHero > 2.2 ? h.wy : clamp(h.wy + Math.sin(mob.flankAngle) * flankDist, 1.0, MAP_SIZE - 1.4);
        const slowFactor = (mob.slowTimer || 0) > 0 ? (mob.isBoss ? 0.78 : 0.55) : 1.0;
        const effMobSpeed = mob.speed * slowFactor * 1.12;
        moveTowards(mob, goalX, goalY, effMobSpeed, dt, true);
      } else if (!mob.isBoss && mob.cdTimer <= 0) {
        mob.cdTimer = mob.attackCd;
        mob.attackMaxAnim = 0.28;
        mob.attackAnim = 0.28;
        mob.facing = snapIso8Dir(Math.atan2(h.wy - mob.wy, h.wx - mob.wx));
        applyHitToHero(false);
      }
    } else {
      // Peaceful idle patrol near spawn (disengage if hero entered Mộc Khê Trấn safe zone)
      if (heroInSafe) {
        mob.aggro = false;
        mob.telegraphTimer = 0;
      }
      mob.wanderTimer -= dt;
      if (mob.wanderTimer <= 0) {
        mob.wanderTimer = rand(2.2, 5.0);
        let wx = clamp(mob.homeX + rand(-2.2, 2.2), 1.5, MAP_SIZE - 2);
        let wy = clamp(mob.homeY + rand(-2.2, 2.2), 1.5, MAP_SIZE - 2);
        if (isSafeZone(wx, wy)) {
          wx = mob.homeX;
          wy = mob.homeY;
        }
        mob.wanderTarget = { wx, wy };
      }
      if (mob.wanderTarget) {
        const reached = moveTowards(mob, mob.wanderTarget.wx, mob.wanderTarget.wy, mob.speed * 0.52, dt, false);
        if (reached) mob.wanderTarget = null;
      }
    }
  }

  // SOFT ENTITY SPACING (prevents monsters stacking on top of each other or the hero)
  for (let i = 0; i < monsters.length; i++) {
    const a = monsters[i];
    if (!a.alive) continue;
    // Push slightly apart from other living monsters
    for (let j = i + 1; j < monsters.length; j++) {
      const b = monsters[j];
      if (!b.alive) continue;
      const dx = b.wx - a.wx;
      const dy = b.wy - a.wy;
      const d = Math.hypot(dx, dy);
      const minSep = 0.98;
      if (d > 0.001 && d < minSep) {
        const push = (minSep - d) * 0.5 * Math.min(1, dt * 7);
        const nx = dx / d, ny = dy / d;
        a.wx = clamp(a.wx - nx * push, 1.0, MAP_SIZE - 1.5);
        a.wy = clamp(a.wy - ny * push, 1.0, MAP_SIZE - 1.5);
        b.wx = clamp(b.wx + nx * push, 1.0, MAP_SIZE - 1.5);
        b.wy = clamp(b.wy + ny * push, 1.0, MAP_SIZE - 1.5);
      }
    }
    // Keep personal melee ring around hero so sprites never overlap hero body
    if (!h.dead) {
      const dx = a.wx - h.wx;
      const dy = a.wy - h.wy;
      const d = Math.hypot(dx, dy);
      const minHeroSep = 0.88;
      if (d > 0.001 && d < minHeroSep) {
        const push = (minHeroSep - d) * Math.min(1, dt * 9);
        a.wx = clamp(a.wx + (dx / d) * push, 1.0, MAP_SIZE - 1.5);
        a.wy = clamp(a.wy + (dy / d) * push, 1.0, MAP_SIZE - 1.5);
      }
    }
  }

  // PROJECTILES
  for (let i = projectiles.length - 1; i >= 0; i--) {
    const p = projectiles[i];
    p.age += dt;
    p.life -= dt;

    // Post-impact fly-through glide so Triple Golden Fire Dragons always soar visibly even at point-blank melee!
    if (p.impacted) {
      p.fadeTimer -= dt;
      const glideStep = p.speed * 0.72 * dt;
      p.wx += (p.dirX || 0) * glideStep;
      p.wy += (p.dirY || 0) * glideStep;
      p.trail.push({ wx: p.wx, wy: p.wy, z: p.z });
      if (p.trail.length > 14) p.trail.shift();
      if (p.fadeTimer <= 0) {
        projectiles.splice(i, 1);
      }
      continue;
    }

    const target = p.targetId ? monsters.find(m => m.id === p.targetId && m.alive) : null;
    if (target) {
      p.tx = target.wx;
      p.ty = target.wy;
    }

    // Mid-flight collision check for free-aimed skillshots (targetId === null)
    let freeHitMob = null;
    if (!target) {
      for (const mob of monsters) {
        if (!mob.alive) continue;
        if (dist(p.wx, p.wy, mob.wx, mob.wy) <= (p.kind === 'dragon' ? 0.85 : 0.68)) {
          freeHitMob = mob;
          p.tx = mob.wx;
          p.ty = mob.wy;
          break;
        }
      }
    }

    const dx = p.tx - p.wx;
    const dy = p.ty - p.wy;
    const d = Math.hypot(dx, dy);
    if (d > 0.01) {
      p.dirX = dx / d;
      p.dirY = dy / d;
      p.angle = Math.atan2(dy, dx);
    }

    // Store smooth ribbon trail for fireball & fire dragon
    p.trail.push({ wx: p.wx, wy: p.wy, z: p.z });
    const maxTrail = p.kind === 'dragon' ? 16 : 14;
    if (p.trail.length > maxTrail) p.trail.shift();

    if (freeHitMob || d < 0.40 || p.life <= 0) {
      const directMob = target || freeHitMob;
      if (p.kind === 'dragon') {
        // Fire Dragon impact explosion + splash! (Yếu Quyết W expands splash radius +20%)
        const hasWPrecept = state.hero.secretBook && state.hero.secretBook.precept === 'w';
        const wSplashR = hasWPrecept ? 2.58 : 2.15;
        shockwaves.push({ wx: p.tx, wy: p.ty, radius: 0.2, maxRadius: hasWPrecept ? 2.55 : 2.1, color: '#fde047', life: 0.36, maxLife: 0.36 });
        spawnBurstParticles(p.tx, p.ty, 22, '#f97316', 22, 95);
        spawnBurstParticles(p.tx, p.ty, 24, '#fde047', 12, 85);
        for (const mob of monsters) {
          if (!mob.alive) continue;
          const md = dist(p.tx, p.ty, mob.wx, mob.wy);
          if (directMob && mob.id === directMob.id) {
            applyDamageToMonster(mob, p.dmgMult, false);
          } else if (md <= wSplashR) {
            applyDamageToMonster(mob, p.dmgMult * 0.65, true);
          }
        }
        projectiles.splice(i, 1);
      } else {
        // Triple Golden Fire Dragons impact burst + piercing fly-through fade!
        shockwaves.push({ wx: p.tx, wy: p.ty, radius: 0.14, maxRadius: 1.35, color: '#fb923c', life: 0.28, maxLife: 0.28 });
        if (directMob) {
          applyDamageToMonster(directMob, p.dmgMult, false);
        } else {
          spawnBurstParticles(p.tx, p.ty, 18, '#f97316', 8, 60);
        }
        p.impacted = true;
        p.fadeTimer = p.fadeMax || 0.28;
      }
      continue;
    }

    const step = p.speed * dt;
    p.wx += (dx / d) * step;
    p.wy += (dy / d) * step;

    // Occasional ember shed (capped cleanly inside MAX_PARTICLES = 150)
    if (Math.random() < (p.kind === 'dragon' ? 0.65 : 0.36)) {
      pushParticle({
        wx: p.wx + rand(-0.1, 0.1),
        wy: p.wy + rand(-0.1, 0.1),
        z: p.z + rand(-3, 4),
        vx: rand(-0.3, 0.3),
        vy: rand(-0.3, 0.3),
        vz: rand(10, 26),
        size: p.kind === 'dragon' ? rand(2.5, 4.4) : rand(1.8, 3.2),
        color: Math.random() < 0.5 ? '#fde047' : '#ea580c',
        additive: true,
        life: 0.25,
        maxLife: 0.25
      });
    }
  }

  // GROUND LOOT TIMERS
  for (let i = groundLoots.length - 1; i >= 0; i--) {
    groundLoots[i].age += dt;
    groundLoots[i].ttl -= dt;
    if (groundLoots[i].ttl <= 0) {
      groundLoots.splice(i, 1);
    }
  }

  // PARTICLES
  for (let i = particles.length - 1; i >= 0; i--) {
    const pt = particles[i];
    pt.life -= dt;
    if (pt.life <= 0) {
      particles.splice(i, 1);
      continue;
    }
    pt.wx += pt.vx * dt * 8;
    pt.wy += pt.vy * dt * 8;
    pt.z += pt.vz * dt;
    pt.vz -= 120 * dt;
    if (pt.z < 2) pt.z = 2;
  }

  // FLOATING COMBAT TEXTS
  for (let i = floatingTexts.length - 1; i >= 0; i--) {
    const ft = floatingTexts[i];
    ft.life -= dt;
    ft.z += 36 * dt;
    if (ft.life <= 0) floatingTexts.splice(i, 1);
  }

  // CLICK INDICATORS & SHOCKWAVES
  for (let i = clickIndicators.length - 1; i >= 0; i--) {
    clickIndicators[i].life -= dt;
    if (clickIndicators[i].life <= 0) clickIndicators.splice(i, 1);
  }
  for (let i = shockwaves.length - 1; i >= 0; i--) {
    const sw = shockwaves[i];
    sw.life -= dt;
    const prog = 1 - sw.life / sw.maxLife;
    sw.radius = 0.25 + (sw.maxRadius - 0.25) * prog;
    if (sw.life <= 0) shockwaves.splice(i, 1);
  }
  for (let i = vfxEffects.length - 1; i >= 0; i--) {
    const fx = vfxEffects[i];
    fx.life -= dt;
    if (fx.followHero) {
      fx.wx = h.wx;
      fx.wy = h.wy;
    }
    if (fx.life <= 0) vfxEffects.splice(i, 1);
  }

  // Subtle ambient jade sword-qi / crimson ember motes around living hero
  if (!h.dead && Math.random() < (h.buffs && h.buffs.f > 0 ? 0.30 : 0.11)) {
    const isBuffF = h.buffs && h.buffs.f > 0;
    const isBuffG = h.buffs && h.buffs.g > 0;
    const col = isBuffF
      ? (Math.random() < 0.55 ? '#fb923c' : '#fde047')
      : (isBuffG && Math.random() < 0.5 ? '#7dd3fc' : '#6ee7b7');
    pushParticle({
      wx: h.wx + rand(-0.32, 0.32),
      wy: h.wy + rand(-0.32, 0.32),
      z: rand(12, 42),
      vx: rand(-0.08, 0.08),
      vy: rand(-0.08, 0.08),
      vz: rand(18, 36),
      size: rand(1.3, 2.5),
      color: col,
      additive: true,
      life: 0.42,
      maxLife: 0.42
    });
  }
}

/* =========================================================================
   10. CAMERA & 2.5D ISOMETRIC RENDERING ENGINE
========================================================================= */
export function clampCameraPos(cx, cy) {
  // Keep camera cleanly locked inside the playable 60x60 Isometric map bounds
  const maxIsoX = MAP_SIZE * HALF_W;
  const maxIsoY = MAP_SIZE * HALF_H * 2;
  const marginX = Math.min(viewport.viewW * 0.34, 460);
  const marginY = Math.min(viewport.viewH * 0.34, 300);
  return {
    x: clamp(cx, -maxIsoX + marginX, maxIsoX - marginX),
    y: clamp(cy, marginY, maxIsoY - marginY)
  };
}

export function triggerCameraShake(intensity = 5.5, duration = 0.20) {
  camera.shake = Math.min(11, Math.max(camera.shake, intensity));
  camera.shakeTimer = Math.max(camera.shakeTimer || 0, duration);
  camera.shakeMax = Math.max(duration, 0.1);
}

export function snapCameraToHero() {
  const p = isoToScreen(state.hero.wx, state.hero.wy);
  const clamped = clampCameraPos(p.x, p.y);
  camera.x = clamped.x;
  camera.y = clamped.y;
  camera.shake = 0;
  camera.shakeTimer = 0;
  camera.shakeX = 0;
  camera.shakeY = 0;
}

export function updateCamera(dt) {
  const p = isoToScreen(state.hero.wx, state.hero.wy);
  const target = clampCameraPos(p.x, p.y);
  const lerp = 1 - Math.exp(-8 * dt);
  camera.x += (target.x - camera.x) * lerp;
  camera.y += (target.y - camera.y) * lerp;
  const clamped = clampCameraPos(camera.x, camera.y);
  camera.x = clamped.x;
  camera.y = clamped.y;

  if (camera.shakeTimer > 0) {
    camera.shakeTimer = Math.max(0, camera.shakeTimer - dt);
    const mag = camera.shake * (camera.shakeTimer / Math.max(0.05, camera.shakeMax));
    camera.shakeX = (Math.random() * 2 - 1) * mag;
    camera.shakeY = (Math.random() * 2 - 1) * mag;
    if (camera.shakeTimer <= 0) {
      camera.shake = 0;
      camera.shakeX = 0;
      camera.shakeY = 0;
    }
  } else {
    camera.shake = 0;
    camera.shakeX = 0;
    camera.shakeY = 0;
  }
}

export function worldToCanvas(wx, wy, z = 0) {
  const iso = isoToScreen(wx, wy);
  return {
    x: iso.x - camera.x + viewport.viewW * 0.5 + camera.shakeX,
    y: iso.y - camera.y + viewport.viewH * 0.5 - z + camera.shakeY
  };
}

export function canvasToWorld(cx, cy) {
  const sx = cx - viewport.viewW * 0.5 + camera.x;
  const sy = cy - viewport.viewH * 0.5 + camera.y;
  return screenToIso(sx, sy);
}

// Fast Camera Frustum Culling Helper (60 FPS on 60x60 world)
export function isOnScreen(wx, wy, padX = 140, padY = 180) {
  const p = worldToCanvas(wx, wy);
  return p.x >= -padX && p.x <= viewport.viewW + padX && p.y >= -padY && p.y <= viewport.viewH + padY;
}

