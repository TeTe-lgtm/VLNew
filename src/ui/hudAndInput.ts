import { Sound } from '../audio/sound';
import { MAP_SIZE, SAVE_KEY } from '../shared/constants';
import { clamp, dist } from '../shared/isoMath';
import { STORY_CHAPTERS } from '../shared/quests';
import { SKILLS } from '../shared/skills';
import { castSkill, drinkPotion, pickupLoot, shouldAutoSellItem } from '../engine/combat';
import {
  canvas,
  clickIndicators,
  getCurrentMapDef,
  getDerivedStats,
  getHeroTitle,
  getRegionInfo,
  getTownCenter,
  groundLoots,
  hooks,
  minimapCanvas,
  monsters,
  npcs,
  projectiles,
  pushLog,
  resetRuntimeState,
  shockwaves,
  spawnBurstParticles,
  state,
  tooltipEl,
  worldState,
} from '../engine/runtime';
import { canvasToWorld, findNearestLivingMonster, findNearestLoot, worldToCanvas } from '../engine/updateLoop';
import {
  claimStoryChapter,
  closeNpcWindows,
  ensureHeroStory,
  equipItem,
  getStoryChapterStatus,
  hideTooltip,
  navigateToBounty,
  openNpcWindow,
  openStoryModal,
  openWorldMapModal,
  positionTooltip,
  refineEquippedSlot,
  renderAttributes,
  renderBountyPanel,
  renderCharacterPanel,
  renderInventory,
  renderPaperdoll,
  renderSkills,
  renderStoryTracker,
  renderWorldMapModal,
  salvageLowItems,
  sellBagItem,
  setCharTab,
  setForgeTab,
  showTooltip,
  tooltipAnchorMode,
  unequipItem,
} from './panels';
import { syncMobileHUD } from './mobileControls';

// Cached HUD element references (eliminates 25+ document.getElementById lookups every 80ms)
const hudEls = {
  level: document.getElementById('hud-level'),
  title: document.getElementById('hud-hero-title'),
  hpFill: document.getElementById('hp-fill') as HTMLElement | null,
  hpText: document.getElementById('hp-text'),
  mpFill: document.getElementById('mp-fill') as HTMLElement | null,
  mpText: document.getElementById('mp-text'),
  expFill: document.getElementById('exp-fill') as HTMLElement | null,
  expText: document.getElementById('exp-text'),
  countHp: document.getElementById('count-hp'),
  countMp: document.getElementById('count-mp'),
  countRejuv: document.getElementById('count-rejuv'),
  countPill: document.getElementById('count-pill'),
  silver: document.getElementById('hud-silver'),
  coords: document.getElementById('hud-coords'),
  region: document.getElementById('hud-region-name') as HTMLElement | null,
  cd: {
    q: document.getElementById('cd-q') as HTMLElement | null,
    w: document.getElementById('cd-w') as HTMLElement | null,
    e: document.getElementById('cd-e') as HTMLElement | null,
    r: document.getElementById('cd-r') as HTMLElement | null,
    f: document.getElementById('cd-f') as HTMLElement | null,
    g: document.getElementById('cd-g') as HTMLElement | null,
  } as Record<string, HTMLElement | null>,
  btnF: document.getElementById('btn-skill-f'),
  btnG: document.getElementById('btn-skill-g'),
  btnPill: document.getElementById('btn-pot-pill'),
  durF: document.getElementById('dur-f'),
  durG: document.getElementById('dur-g'),
  durPill: document.getElementById('dur-pill'),
  buffBar: document.getElementById('active-buffs'),
  btnAttr: document.getElementById('btn-attr'),
  btnSkills: document.getElementById('btn-skills'),
  targetHud: document.getElementById('target-hud'),
  targetName: document.getElementById('target-name'),
  targetElem: document.getElementById('target-elem'),
  targetHpFill: document.getElementById('target-hp-fill') as HTMLElement | null,
  targetHpText: document.getElementById('target-hp-text'),
};

let lastBuffBarHtml = '';

export function updateHUD(): void {
  const h = state.hero;
  const stats = getDerivedStats();

  if (hudEls.level) hudEls.level.textContent = `Cấp ${h.level}`;
  if (hudEls.title) hudEls.title.textContent = `· ${getHeroTitle()}`;
  if (hudEls.hpFill) hudEls.hpFill.style.width = `${clamp((h.hp / stats.maxHp) * 100, 0, 100)}%`;
  if (hudEls.hpText) hudEls.hpText.textContent = `${Math.ceil(h.hp)} / ${stats.maxHp}`;
  if (hudEls.mpFill) hudEls.mpFill.style.width = `${clamp((h.mp / stats.maxMp) * 100, 0, 100)}%`;
  if (hudEls.mpText) hudEls.mpText.textContent = `${Math.ceil(h.mp)} / ${stats.maxMp}`;

  const expPct = clamp((h.exp / h.expNext) * 100, 0, 100);
  if (hudEls.expFill) hudEls.expFill.style.width = `${expPct}%`;
  if (hudEls.expText) hudEls.expText.textContent = `Kinh nghiệm: ${h.exp} / ${h.expNext} (${expPct.toFixed(1)}%)`;

  if (hudEls.countHp) hudEls.countHp.textContent = String(h.hpPotions);
  if (hudEls.countMp) hudEls.countMp.textContent = String(h.mpPotions);
  if (hudEls.countRejuv) hudEls.countRejuv.textContent = String(h.rejuvPotions || 0);
  if (hudEls.countPill) hudEls.countPill.textContent = String(h.pillPotions || 0);
  if (hudEls.silver) hudEls.silver.textContent = `${h.silver} Bạc`;
  if (hudEls.coords) hudEls.coords.textContent = `${Math.floor(h.wx)}, ${Math.floor(h.wy)}`;
  if (hudEls.region) {
    const reg = getRegionInfo(h.wx, h.wy);
    hudEls.region.textContent = reg.name;
    hudEls.region.style.color = reg.color;
  }

  const cdrFactor = 1 - (stats.cdrPct || 0) / 100;
  const cdDefs = [
    { key: 'q', max: stats.attackInterval, showNum: false },
    { key: 'w', max: Math.max(0.4, SKILLS.w.cd * cdrFactor), showNum: true },
    { key: 'e', max: Math.max(0.4, SKILLS.e.cd * cdrFactor), showNum: true },
    { key: 'r', max: Math.max(0.4, SKILLS.r.cd * cdrFactor), showNum: true },
    { key: 'f', max: Math.max(2.0, SKILLS.f.cd * cdrFactor), showNum: true },
    { key: 'g', max: Math.max(2.0, SKILLS.g.cd * cdrFactor), showNum: true },
  ];
  for (const item of cdDefs) {
    const val = state.skillCd[item.key] || 0;
    const pct = clamp((val / item.max) * 100, 0, 100);
    const el = hudEls.cd[item.key];
    if (el) {
      el.style.height = `${pct}%`;
      el.textContent = item.showNum && val > 0.05 ? (val >= 10 ? Math.ceil(val).toString() : val.toFixed(1)) : '';
    }
  }

  const buffF = (h.buffs && h.buffs.f) || 0;
  const buffG = (h.buffs && h.buffs.g) || 0;
  const buffPill = (h.buffs && h.buffs.pill) || 0;
  if (hudEls.btnF) {
    hudEls.btnF.classList.toggle('buff-active', buffF > 0);
    if (hudEls.durF) hudEls.durF.textContent = buffF > 0 ? `${Math.ceil(buffF)}s` : '';
  }
  if (hudEls.btnG) {
    hudEls.btnG.classList.toggle('buff-active-def', buffG > 0);
    if (hudEls.durG) hudEls.durG.textContent = buffG > 0 ? `${Math.ceil(buffG)}s` : '';
  }
  if (hudEls.btnPill) {
    hudEls.btnPill.classList.toggle('buff-active', buffPill > 0);
    if (hudEls.durPill) hudEls.durPill.textContent = buffPill > 0 ? `${Math.ceil(buffPill)}s` : '';
  }

  if (hudEls.buffBar) {
    const chips: string[] = [];
    if (buffF > 0) {
      chips.push(`<div class="buff-chip"><span class="buff-dot"></span><span>Hỏa Mạch Phần Tâm</span><span class="buff-time">${buffF.toFixed(1)}s</span></div>`);
    }
    if (buffG > 0) {
      const shTxt = (h.shieldHp || 0) > 0 ? ` · Thuẫn ${Math.ceil(h.shieldHp)}` : '';
      chips.push(`<div class="buff-chip buff-def"><span class="buff-dot"></span><span>Xích Diệm Hộ Thể${shTxt}</span><span class="buff-time">${buffG.toFixed(1)}s</span></div>`);
    } else if ((h.shieldTimer || 0) > 0 && (h.shieldHp || 0) > 0) {
      chips.push(`<div class="buff-chip buff-def"><span class="buff-dot"></span><span>Thủy Kính Thuẫn (${Math.ceil(h.shieldHp)})</span><span class="buff-time">${h.shieldTimer.toFixed(1)}s</span></div>`);
    }
    if (buffPill > 0) {
      chips.push(`<div class="buff-chip buff-iron"><span class="buff-dot"></span><span>Kim Đan Hộ Thể (+18%)</span><span class="buff-time">${buffPill.toFixed(1)}s</span></div>`);
    }
    if ((h.ironBuffTimer || 0) > 0) {
      chips.push(`<div class="buff-chip buff-iron"><span class="buff-dot"></span><span>Sơn Nhạc Bất Diệt</span><span class="buff-time">${h.ironBuffTimer.toFixed(1)}s</span></div>`);
    }
    const nextHtml = chips.join('');
    if (nextHtml !== lastBuffBarHtml) {
      lastBuffBarHtml = nextHtml;
      hudEls.buffBar.innerHTML = nextHtml;
    }
  }

  if (hudEls.btnAttr) {
    hudEls.btnAttr.classList.toggle('has-pts', h.statPoints > 0);
    hudEls.btnAttr.textContent = h.statPoints > 0 ? `Nhân Vật (+${h.statPoints})` : 'Nhân Vật (C)';
  }
  if (hudEls.btnSkills) {
    const skPts = h.skillPoints || 0;
    hudEls.btnSkills.classList.toggle('has-pts', skPts > 0);
    hudEls.btnSkills.textContent = skPts > 0 ? `Kỹ Năng (+${skPts})` : 'Kỹ Năng (F2)';
  }

  const targetMob = monsters.find((m) => m.id === state.targetMonsterId && m.alive);
  if (hudEls.targetHud) {
    if (targetMob) {
      hudEls.targetHud.classList.add('visible');
      const tPrefix = targetMob.isBoss ? '[BOSS] ' : targetMob.isElite ? '[Tinh Anh] ' : '';
      if (hudEls.targetName) hudEls.targetName.textContent = `${tPrefix}${targetMob.name} (Cấp ${targetMob.level})`;
      if (hudEls.targetElem) hudEls.targetElem.textContent = `Hệ ${targetMob.element}`;
      if (hudEls.targetHpFill) hudEls.targetHpFill.style.width = `${clamp((targetMob.hp / targetMob.maxHp) * 100, 0, 100)}%`;
      if (hudEls.targetHpText) hudEls.targetHpText.textContent = `${targetMob.hp.toLocaleString('vi-VN')} / ${targetMob.maxHp.toLocaleString('vi-VN')}`;
    } else {
      hudEls.targetHud.classList.remove('visible');
    }
  }

  syncMobileHUD();
}

export function updateAutoButton() {
  const btn = document.getElementById('btn-auto');
  const lbl = document.getElementById('auto-label');
  btn.classList.toggle('auto-on', state.autoTrain);
  lbl.textContent = state.autoTrain ? 'Auto: BẬT' : 'Auto: TẮT';
  syncMobileHUD();
}

export function setActiveSkill(key, isManual = true) {
  Sound.init();
  if (key === 'f' || key === 'g') {
    castSkill(key, null, isManual);
    return;
  }
  if (key === 'e') {
    castSkill('e', null, isManual);
    return;
  }
  if (key === 'r') {
    const targetMob = monsters.find(m => m.id === state.targetMonsterId && m.alive) ||
      findNearestLivingMonster(state.hero.wx, state.hero.wy);
    castSkill('r', targetMob, isManual);
    return;
  }
  state.activeSkill = key;
  document.getElementById('btn-skill-q').classList.toggle('active-skill', key === 'q');
  document.getElementById('btn-skill-w').classList.toggle('active-skill', key === 'w');

  // Fire Q or W right away! Lock onto current/nearest mob in range, or fire free-aimed skillshot
  const lockedMob = monsters.find(m => m.id === state.targetMonsterId && m.alive);
  const nearMob = lockedMob || findNearestLivingMonster(state.hero.wx, state.hero.wy);
  const inRangeMob = (nearMob && dist(state.hero.wx, state.hero.wy, nearMob.wx, nearMob.wy) <= SKILLS[key].range + 0.8)
    ? nearMob
    : null;
  if (inRangeMob) {
    state.targetMonsterId = inRangeMob.id;
  }
  castSkill(key, inRangeMob, isManual);
}

export function toggleWindow(id: string, btnId: string, renderFn?: () => void) {
  const win = document.getElementById(id);
  const btn = document.getElementById(btnId);
  const nowOpen = !win.classList.contains('open');
  // Keep left-side windows mutually exclusive so they don't stack on top of each other
  if (nowOpen && id === 'win-skills') {
    document.getElementById('win-attributes').classList.remove('open');
    document.getElementById('btn-attr').classList.remove('panel-open');
  } else if (nowOpen && id === 'win-attributes') {
    document.getElementById('win-skills').classList.remove('open');
    document.getElementById('btn-skills').classList.remove('panel-open');
  }
  win.classList.toggle('open', nowOpen);
  btn.classList.toggle('panel-open', nowOpen);
  if (!nowOpen && id === 'win-inventory') {
    state.selectedBagIndex = null;
  }
  hideTooltip(true);
  if (nowOpen && renderFn) renderFn();
}

/* =========================================================================
   14. INPUT HANDLERS (MOUSE PICKING, MINIMAP, KEYBOARD, HUD BUTTONS)
========================================================================= */
export function handleCanvasPointer(cx, cy, isRightClick) {
  if (state.hero.dead) return;
  Sound.init();

  // 1. Check Ground Loot Click First (resolved non-overlapping label OR physical ground drop)
  for (let i = groundLoots.length - 1; i >= 0; i--) {
    const l = groundLoots[i];
    const b = l.screenBox;
    const hitLabel = b && cx >= b.x && cx <= b.x + b.w && cy >= b.y && cy <= b.y + b.h;
    const gp = l.groundPos;
    const hitGround = gp && Math.hypot(cx - gp.x, cy - (gp.y - 4)) <= 18;
    if (hitLabel || hitGround) {
      state.targetLootId = l.id;
      state.moveTarget = null;
      state.targetMonsterId = null;
      state.targetNpcId = null;
      return;
    }
  }

  // 1.5. Check NPC Click (Chủ Tiệm Thuốc & Thợ Rèn in Mộc Khê Trấn)
  for (const npc of npcs) {
    const np = worldToCanvas(npc.wx, npc.wy, 42);
    if (Math.hypot(cx - np.x, cy - np.y) <= 54) {
      state.moveTarget = null;
      state.targetMonsterId = null;
      state.targetLootId = null;
      if (dist(state.hero.wx, state.hero.wy, npc.wx, npc.wy) <= 2.5) {
        openNpcWindow(npc.kind);
      } else {
        state.targetNpcId = npc.id;
        clickIndicators.push({ wx: npc.wx, wy: npc.wy, life: 0.45, maxLife: 0.45 });
      }
      return;
    }
  }

  // 2. Check Monster Click (generous hitbox for 1.4x Boss Thủ Lĩnh)
  let clickedMob = null;
  let bestScreenDist = Infinity;
  for (const mob of monsters) {
    if (!mob.alive) continue;
    const mp = worldToCanvas(mob.wx, mob.wy, mob.isBoss ? 46 : 26);
    const hitRadius = mob.isBoss ? 56 : 40;
    const sd = Math.hypot(cx - mp.x, cy - mp.y);
    if (sd < hitRadius && sd < bestScreenDist) {
      bestScreenDist = sd;
      clickedMob = mob;
    }
  }

  if (clickedMob) {
    state.targetMonsterId = clickedMob.id;
    state.moveTarget = null;
    state.targetLootId = null;
    state.targetNpcId = null;
    if (isRightClick && state.skillCd.w <= 0) {
      castSkill('w', clickedMob);
    }
    updateHUD();
    return;
  }

  // 3. Click on Ground -> Move Hero
  const wpos = canvasToWorld(cx, cy);
  const tx = clamp(wpos.wx, 0.9, MAP_SIZE - 1.3);
  const ty = clamp(wpos.wy, 0.9, MAP_SIZE - 1.3);

  if (isRightClick) {
    // Right-click fires Dragon skill toward nearest enemy near cursor if any
    const nearMob = findNearestLivingMonster(tx, ty);
    if (nearMob && dist(tx, ty, nearMob.wx, nearMob.wy) < 3.5) {
      state.targetMonsterId = nearMob.id;
      state.moveTarget = null;
      state.targetNpcId = null;
      castSkill('w', nearMob);
      return;
    }
  }

  state.moveTarget = { wx: tx, wy: ty };
  state.targetMonsterId = null;
  state.targetLootId = null;
  state.targetNpcId = null;
  clickIndicators.push({ wx: tx, wy: ty, life: 0.45, maxLife: 0.45 });
}


export function bindAllInputs(): void {
  canvas.addEventListener('mousemove', e => {
    const rect = canvas.getBoundingClientRect();
    const cx = e.clientX - rect.left;
    const cy = e.clientY - rect.top;
    worldState.lastPointerWorld = canvasToWorld(cx, cy);

    // Track hovered monster so normal monster names appear cleanly only on hover or target
    let hoverMobId = null;
    let bestD = Infinity;
    for (const mob of monsters) {
      if (!mob.alive) continue;
      const mp = worldToCanvas(mob.wx, mob.wy, mob.isBoss ? 46 : 26);
      const hitR = mob.isBoss ? 56 : 40;
      const sd = Math.hypot(cx - mp.x, cy - mp.y);
      if (sd < hitR && sd < bestD) {
        bestD = sd;
        hoverMobId = mob.id;
      }
    }
    state.hoveredMonsterId = hoverMobId;

    let overInteractive = !!hoverMobId;
    if (!overInteractive) {
      for (const npc of npcs) {
        const np = worldToCanvas(npc.wx, npc.wy, 42);
        if (Math.hypot(cx - np.x, cy - np.y) <= 54) {
          overInteractive = true;
          break;
        }
      }
    }
    if (!overInteractive) {
      for (const l of groundLoots) {
        const b = l.screenBox;
        if (b && cx >= b.x && cx <= b.x + b.w && cy >= b.y && cy <= b.y + b.h) {
          overInteractive = true;
          break;
        }
      }
    }
    canvas.style.cursor = overInteractive ? 'pointer' : 'crosshair';
  });

  canvas.addEventListener('mouseleave', () => {
    state.hoveredMonsterId = null;
  });

  canvas.addEventListener('pointerdown', e => {
    const rect = canvas.getBoundingClientRect();
    handleCanvasPointer(e.clientX - rect.left, e.clientY - rect.top, e.button === 2);
  });

  canvas.addEventListener('contextmenu', e => e.preventDefault());

  // Click minimap to walk anywhere on the 60x60 world
  minimapCanvas.addEventListener('pointerdown', e => {
    if (state.hero.dead) return;
    const rect = minimapCanvas.getBoundingClientRect();
    const mx = (e.clientX - rect.left) * (minimapCanvas.width / rect.width);
    const my = (e.clientY - rect.top) * (minimapCanvas.height / rect.height);
    const mw = minimapCanvas.width;
    const mh = minimapCanvas.height;
    const dx = (mx - mw * 0.5) / (mw / (MAP_SIZE * 2.08));
    const dy = (my - 5) / ((mh - 10) / (MAP_SIZE * 2));
    const wx = clamp((dx + dy) * 0.5, 1, MAP_SIZE - 1.5);
    const wy = clamp((dy - dx) * 0.5, 1, MAP_SIZE - 1.5);
    state.moveTarget = { wx, wy };
    state.targetMonsterId = null;
    state.targetLootId = null;
    state.targetNpcId = null;
    clickIndicators.push({ wx, wy, life: 0.5, maxLife: 0.5 });
  });

  // Buttons Wiring
  document.getElementById('btn-pot-hp').addEventListener('click', () => drinkPotion('hp'));
  document.getElementById('btn-pot-mp').addEventListener('click', () => drinkPotion('mp'));
  document.getElementById('btn-pot-rejuv').addEventListener('click', () => drinkPotion('rejuv'));
  document.getElementById('btn-pot-pill').addEventListener('click', () => drinkPotion('pill'));
  document.getElementById('btn-skill-q').addEventListener('click', () => setActiveSkill('q'));
  document.getElementById('btn-skill-w').addEventListener('click', () => setActiveSkill('w'));
  document.getElementById('btn-skill-e').addEventListener('click', () => setActiveSkill('e'));
  document.getElementById('btn-skill-r').addEventListener('click', () => setActiveSkill('r'));
  document.getElementById('btn-skill-f').addEventListener('click', () => setActiveSkill('f'));
  document.getElementById('btn-skill-g').addEventListener('click', () => setActiveSkill('g'));

  document.getElementById('btn-auto').addEventListener('click', () => {
    Sound.init();
    state.autoTrain = !state.autoTrain;
    updateAutoButton();
    pushLog(state.autoTrain ? 'Đã BẬT Auto Đánh (Tự tìm quái, bật buff, tung chiêu, nhặt đồ & uống thuốc).' : 'Đã TẮT Auto Đánh.', state.autoTrain ? 'gold' : '');
  });


  const btnTabEquip = document.getElementById('tab-char-equip');
  const btnTabAttr = document.getElementById('tab-char-attr');
  if (btnTabEquip) btnTabEquip.addEventListener('click', () => setCharTab('equip'));
  if (btnTabAttr) btnTabAttr.addEventListener('click', () => setCharTab('attr'));

  document.getElementById('btn-skills').addEventListener('click', () => toggleWindow('win-skills', 'btn-skills', renderSkills));
  document.getElementById('close-skills').addEventListener('click', () => toggleWindow('win-skills', 'btn-skills'));
  document.getElementById('btn-inv').addEventListener('click', () => toggleWindow('win-inventory', 'btn-inv', renderInventory));
  document.getElementById('close-inv').addEventListener('click', () => toggleWindow('win-inventory', 'btn-inv'));
  document.getElementById('btn-attr').addEventListener('click', () => toggleWindow('win-attributes', 'btn-attr', renderCharacterPanel));
  document.getElementById('close-attr').addEventListener('click', () => toggleWindow('win-attributes', 'btn-attr'));

  document.getElementById('btn-inv-equip-sel').addEventListener('click', () => {
    if (state.selectedBagIndex !== null) equipItem(state.selectedBagIndex);
  });
  document.getElementById('btn-inv-sell-sel').addEventListener('click', () => {
    if (state.selectedBagIndex !== null) sellBagItem(state.selectedBagIndex);
  });
  document.getElementById('btn-inv-clear-sel').addEventListener('click', () => {
    state.selectedBagIndex = null;
    hideTooltip(true);
    renderInventory();
  });

  // Clicking outside Inventory unpins any selected bag comparison tooltip
  document.addEventListener('mousedown', e => {
    if (state.selectedBagIndex !== null) {
      const invWin = document.getElementById('win-inventory');
      if (invWin && !invWin.contains(e.target as Node)) {
        state.selectedBagIndex = null;
        hideTooltip(true);
        renderInventory();
      }
    }
  });

  window.addEventListener('resize', () => {
    if (tooltipEl.classList.contains('show')) {
      positionTooltip(null);
    }
  });

  document.getElementById('btn-buy-hp').addEventListener('click', () => {
    if (state.hero.silver < 30) {
      pushLog('Không đủ 30 Bạc để mua Huyết Hoàn Đan.', 'warn');
      return;
    }
    state.hero.silver -= 30;
    state.hero.hpPotions++;
    Sound.coin();
    updateHUD();
    hooks.saveGame();
  });

  document.getElementById('btn-buy-mp').addEventListener('click', () => {
    if (state.hero.silver < 25) {
      pushLog('Không đủ 25 Bạc để mua Linh Tuyền Đan.', 'warn');
      return;
    }
    state.hero.silver -= 25;
    state.hero.mpPotions++;
    Sound.coin();
    updateHUD();
    hooks.saveGame();
  });

  document.getElementById('btn-buy-rejuv').addEventListener('click', () => {
    if (state.hero.silver < 50) {
      pushLog('Không đủ 50 Bạc để mua Tử Hà Linh Lộ.', 'warn');
      return;
    }
    state.hero.silver -= 50;
    state.hero.rejuvPotions = (state.hero.rejuvPotions || 0) + 1;
    Sound.coin();
    updateHUD();
    hooks.saveGame();
  });

  document.getElementById('btn-buy-pill').addEventListener('click', () => {
    if (state.hero.silver < 80) {
      pushLog('Không đủ 80 Bạc để mua Kim Đan Dược.', 'warn');
      return;
    }
    state.hero.silver -= 80;
    state.hero.pillPotions = (state.hero.pillPotions || 0) + 1;
    Sound.coin();
    updateHUD();
    hooks.saveGame();
  });

  document.getElementById('btn-sell-mode').addEventListener('click', () => {
    state.sellMode = !state.sellMode;
    const btn = document.getElementById('btn-sell-mode');
    btn.classList.toggle('active', state.sellMode);
    btn.textContent = state.sellMode ? 'Bán từng món: Bật' : 'Bán từng món: Tắt';
    document.getElementById('inv-mode-hint').textContent = state.sellMode
      ? 'Đang ở chế độ BÁN — Click món đồ để bán'
      : 'Click: So sánh · Đúp: Mặc · Phải: Bán';
    renderInventory();
  });

  const selAutoSellEl = document.getElementById('sel-auto-sell') as HTMLSelectElement;
  selAutoSellEl.addEventListener('change', () => {
    state.hero.autoSellMode = selAutoSellEl.value;
    const labels = {
      power: 'tự bán đồ có Lực Chiến yếu hơn đồ đang mặc',
      equipped: 'tự bán đồ phẩm chất thấp hơn trang bị đang mặc',
      blue: 'tự bán đồ dưới Tinh Phẩm (Phàm)',
      purple: 'tự bán đồ dưới Linh Phẩm (Phàm + Tinh)',
      gold: 'tự bán đồ dưới Tuyệt Phẩm',
      off: 'đã TẮT tự bán đồ'
    };
    pushLog(`Cập nhật bộ lọc tự bán: ${labels[state.hero.autoSellMode] || state.hero.autoSellMode}.`, 'gold');
    hooks.saveGame();
  });

  document.getElementById('btn-sell-white').addEventListener('click', () => {
    const h = state.hero;
    let earned = 0;
    let soldCount = 0;
    h.bag = h.bag.filter(it => {
      if (shouldAutoSellItem(it, 'power')) {
        earned += it.price;
        soldCount++;
        return false;
      }
      return true;
    });
    if (soldCount === 0) {
      pushLog('Không có trang bị chưa khóa nào có Lực Chiến yếu hơn đồ đang mặc.');
      return;
    }
    state.selectedBagIndex = null;
    h.silver += earned;
    Sound.coin();
    pushLog(`Đã tự bán ${soldCount} món Lực Chiến yếu hơn đồ đang mặc, thu về +${earned} Bạc!`, 'gold');
    renderInventory();
    updateHUD();
    hooks.saveGame();
  });

  // NPC SHOP, BLACKSMITH FORGE (+12 THIÊN THẠCH & KHẢM LINH THẠCH), WORLD MAP (XA PHU) & STORYLINE MODALS

  const btnCloseWorldMap = document.getElementById('close-worldmap');
  if (btnCloseWorldMap) btnCloseWorldMap.addEventListener('click', closeNpcWindows);
  const btnCloseStory = document.getElementById('close-story');
  if (btnCloseStory) btnCloseStory.addEventListener('click', closeNpcWindows);
  const btnCloseCityNpc = document.getElementById('close-city-npc');
  if (btnCloseCityNpc) btnCloseCityNpc.addEventListener('click', closeNpcWindows);

  const tabRef = document.getElementById('tab-forge-refine');
  const tabSock = document.getElementById('tab-forge-socket');
  const tabCraft = document.getElementById('tab-forge-craft');
  if (tabRef) tabRef.addEventListener('click', () => setForgeTab('refine'));
  if (tabSock) tabSock.addEventListener('click', () => setForgeTab('socket'));
  if (tabCraft) tabCraft.addEventListener('click', () => setForgeTab('craft'));

  const btnSalvage = document.getElementById('btn-salvage-low');
  if (btnSalvage) btnSalvage.addEventListener('click', salvageLowItems);

  const btnWorldMapHud = document.getElementById('btn-worldmap');
  if (btnWorldMapHud) btnWorldMapHud.addEventListener('click', openWorldMapModal);

  const storyPanelEl = document.getElementById('story-panel');
  if (storyPanelEl) {
    const handleStoryPanelClick = () => {
      const st = ensureHeroStory();
      if (!st.completed && st.chapter < STORY_CHAPTERS.length && getStoryChapterStatus(st.chapter).done) {
        claimStoryChapter();
      } else {
        openStoryModal();
      }
    };
    storyPanelEl.addEventListener('click', handleStoryPanelClick);
    storyPanelEl.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' || ev.key === ' ') {
        ev.preventDefault();
        handleStoryPanelClick();
      }
    });
  }

  document.getElementById('btn-town-return').addEventListener('click', () => {
    if (state.hero.dead) return;
    Sound.buff();
    state.autoTrain = false;
    state.moveTarget = null;
    state.targetMonsterId = null;
    state.targetLootId = null;
    state.targetNpcId = null;
    const stats = getDerivedStats();
    state.hero.hp = stats.maxHp;
    state.hero.mp = stats.maxMp;
    if (worldState.activeMapId !== 'thien_do') {
      hooks.switchMap('thien_do', { keepPos: false, silent: false });
      pushLog('Đã hồi thành về Hoàng Thành Thiên Đô — hồi phục 100% Huyết & Nội!', 'heal');
    } else {
      state.hero.wx = getTownCenter().wx;
      state.hero.wy = getTownCenter().wy;
      hooks.snapCameraToHero();
      shockwaves.push({ wx: state.hero.wx, wy: state.hero.wy, radius: 0.25, maxRadius: 2.3, color: '#6ee7b7', life: 0.55, maxLife: 0.55 });
      spawnBurstParticles(state.hero.wx, state.hero.wy, 22, '#6ee7b7', 18, 75);
      pushLog(`Đã trở về Quảng Trường Trung Tâm ${getCurrentMapDef().safeName} — hồi đầy Huyết & Nội!`, 'heal');
    }
    updateAutoButton();
    updateHUD();
  });

  const btnSoundEl = document.getElementById('btn-sound');
  const volSliderEl = document.getElementById('audio-volume') as HTMLInputElement | null;
  function syncAudioControlsUI() {
    const active = Sound.enabled && Sound.volume > 0.001;
    if (btnSoundEl) {
      btnSoundEl.textContent = active ? '🔊' : '🔇';
      btnSoundEl.classList.toggle('muted', !active);
      btnSoundEl.title = active ? 'Tắt âm thanh' : 'Bật âm thanh';
    }
    if (volSliderEl) {
      volSliderEl.value = String(Math.round(Sound.volume * 100));
    }
  }
  syncAudioControlsUI();

  if (btnSoundEl) {
    btnSoundEl.addEventListener('click', () => {
      Sound.init();
      Sound.enabled = !Sound.enabled;
      if (Sound.enabled && Sound.volume <= 0.01) Sound.volume = 0.65;
      Sound.syncMasterGain();
      Sound.savePrefs();
      syncAudioControlsUI();
    });
  }

  if (volSliderEl) {
    volSliderEl.addEventListener('input', () => {
      Sound.init();
      const v = clamp(Number(volSliderEl.value) / 100, 0, 1);
      Sound.volume = v;
      if (v > 0 && !Sound.enabled) Sound.enabled = true;
      Sound.syncMasterGain();
      Sound.savePrefs();
      syncAudioControlsUI();
    });
  }

  // Clickable Nhiệm Vụ Treo Thưởng panel -> auto-walk to target monster pack
  const bountyPanelEl = document.getElementById('bounty-panel');
  if (bountyPanelEl) {
    bountyPanelEl.addEventListener('click', () => navigateToBounty());
    bountyPanelEl.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' || ev.key === ' ') {
        ev.preventDefault();
        navigateToBounty();
      }
    });
  }

  document.getElementById('btn-respawn').addEventListener('click', () => {
    const h = state.hero;
    const stats = getDerivedStats();
    h.dead = false;
    h.wx = getTownCenter().wx;
    h.wy = getTownCenter().wy;
    h.hp = stats.maxHp;
    h.mp = stats.maxMp;
    document.getElementById('death-overlay').classList.remove('show');
    hooks.snapCameraToHero();
    spawnBurstParticles(h.wx, h.wy, 20, '#fde047', 22, 85);
    pushLog(`Đã hồi sinh tại trung tâm ${getCurrentMapDef().safeName} (Khu An Toàn)!`, 'heal');
    updateHUD();
  });

  // Safe 2-click Reset Save (no window.confirm)
  let resetConfirmTimer = 0;
  const btnReset = document.getElementById('btn-reset-save');
  btnReset.addEventListener('click', () => {
    if (resetConfirmTimer > 0) {
      clearTimeout(resetConfirmTimer);
      resetConfirmTimer = 0;
      btnReset.textContent = 'Chơi lại từ đầu';
      localStorage.removeItem(SAVE_KEY);
      resetRuntimeState();
      groundLoots.length = 0;
      projectiles.length = 0;
      hooks.switchMap('moc_khe', { keepPos: false, silent: true });
      hooks.giveStarterGift();
      hooks.snapCameraToHero();
      renderPaperdoll();
      renderInventory();
      renderAttributes();
      renderSkills();
      renderBountyPanel();
      renderStoryTracker();
      renderWorldMapModal();
      updateAutoButton();
      updateHUD();
      pushLog('Đã khởi tạo lại hành trình Xích Kiếm Sơn Hà!', 'gold');
    } else {
      btnReset.textContent = 'Nhấn lần nữa để xác nhận';
      resetConfirmTimer = setTimeout(() => {
        resetConfirmTimer = 0;
        btnReset.textContent = 'Chơi lại từ đầu';
      }, 3500);
    }
  });

  document.querySelectorAll('#jx-paperdoll [data-pd-slot]').forEach(node => {
    const slotKey = node.getAttribute('data-pd-slot');
    node.addEventListener('mouseenter', e => {
      const item = state.hero.equipped[slotKey];
      if (item) showTooltip(item, e, true, { source: 'paperdoll', anchorEl: node });
    });
    node.addEventListener('mousemove', e => {
      if (tooltipAnchorMode === 'paperdoll') positionTooltip(e);
    });
    node.addEventListener('mouseleave', () => hideTooltip(false));
    node.addEventListener('click', () => {
      const item = state.hero.equipped[slotKey];
      if (!item) {
        state.selectedPdSlot = null;
        renderPaperdoll();
        return;
      }
      if (state.pdUnequipMode) {
        unequipItem(slotKey);
        return;
      }
      state.selectedPdSlot = (state.selectedPdSlot === slotKey) ? null : slotKey;
      renderPaperdoll();
    });
    node.addEventListener('contextmenu', e => {
      e.preventDefault();
      if (state.hero.equipped[slotKey]) unequipItem(slotKey);
    });
  });

  document.getElementById('btn-pd-lock').addEventListener('click', () => {
    if (!state.selectedPdSlot || !state.hero.equipped[state.selectedPdSlot]) {
      pushLog('Hãy click chọn 1 món trang bị trong khung bên trái rồi bấm Bảo Vệ.', 'gold');
      return;
    }
    const item = state.hero.equipped[state.selectedPdSlot];
    item.locked = !item.locked;
    Sound.equip();
    pushLog(item.locked ? `Đã BẢO VỆ [${item.name}] chống tháo nhầm.` : `Đã MỞ KHÓA [${item.name}].`, 'gold');
    renderPaperdoll();
    hooks.saveGame();
  });

  document.getElementById('btn-pd-refine').addEventListener('click', () => {
    if (!state.selectedPdSlot || !state.hero.equipped[state.selectedPdSlot]) {
      pushLog('Hãy click chọn 1 món trang bị trong khung rồi bấm Cường Hóa (dùng Thiên Thạch + Bạc).', 'gold');
      return;
    }
    refineEquippedSlot(state.selectedPdSlot);
  });

  document.getElementById('btn-pd-unequip').addEventListener('click', () => {
    if (state.selectedPdSlot && state.hero.equipped[state.selectedPdSlot]) {
      unequipItem(state.selectedPdSlot);
      return;
    }
    state.pdUnequipMode = !state.pdUnequipMode;
    pushLog(state.pdUnequipMode ? 'Chế độ Gỡ nhanh: BẬT (click trang bị để đưa xuống túi).' : 'Chế độ Gỡ nhanh: TẮT.');
    renderPaperdoll();
  });

  // Download standalone single-file HTML
  document.getElementById('btn-export-html').addEventListener('click', () => {
    const clone = document.documentElement.cloneNode(true) as HTMLElement;
    // Strip any dev-server injected scripts (like Vite client) for a 100% pure offline HTML file
    clone.querySelectorAll('script[src], link[rel="modulepreload"]').forEach(el => el.remove());
    // Reset dynamic UI state in exported snapshot
    const logNode = clone.querySelector('#combat-log');
    if (logNode) logNode.innerHTML = '';
    const invWin = clone.querySelector('#win-inventory');
    if (invWin) invWin.classList.remove('open');
    const attrWin = clone.querySelector('#win-attributes');
    if (attrWin) attrWin.classList.remove('open');
    const skillsWin = clone.querySelector('#win-skills');
    if (skillsWin) skillsWin.classList.remove('open');
    const shopWin = clone.querySelector('#win-shop');
    if (shopWin) shopWin.classList.remove('open');
    const forgeWin = clone.querySelector('#win-forge');
    if (forgeWin) forgeWin.classList.remove('open');
    const mapWin = clone.querySelector('#win-worldmap');
    if (mapWin) mapWin.classList.remove('open');
    const storyWin = clone.querySelector('#win-story');
    if (storyWin) storyWin.classList.remove('open');
    const buffStrip = clone.querySelector('#active-buffs');
    if (buffStrip) buffStrip.innerHTML = '';
    const deathNode = clone.querySelector('#death-overlay');
    if (deathNode) deathNode.classList.remove('show');

    const htmlStr = '<!doctype html>\n' + clone.outerHTML;
    const blob = new Blob([htmlStr], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'vo-lam-new.html';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    pushLog('Đã xuất file đơn vo-lam-new.html!', 'gold');
  });

  // Keyboard Shortcuts
  window.addEventListener('keydown', e => {
    const key = e.key.toLowerCase();
    if (e.key === 'F1') {
      e.preventDefault();
      toggleWindow('win-attributes', 'btn-attr', renderCharacterPanel);
    } else if (e.key === 'F2') {
      e.preventDefault();
      toggleWindow('win-skills', 'btn-skills', renderSkills);
    } else if (e.key === 'F3') {
      e.preventDefault();
      toggleWindow('win-inventory', 'btn-inv', renderInventory);
    } else if (e.key === 'F4') {
      e.preventDefault();
      toggleWindow('win-attributes', 'btn-attr', renderCharacterPanel);
    } else if (key === 'c' || key === 't') {
      toggleWindow('win-attributes', 'btn-attr', renderCharacterPanel);
    } else if (key === 'k') {
      toggleWindow('win-skills', 'btn-skills', renderSkills);
    } else if (key === 'i' || key === 'b') {
      toggleWindow('win-inventory', 'btn-inv', renderInventory);
    } else if (key === 'm') {
      const wm = document.getElementById('win-worldmap');
      if (wm && wm.classList.contains('open')) closeNpcWindows();
      else openWorldMapModal();
    } else if (key === 'j') {
      const stw = document.getElementById('win-story');
      if (stw && stw.classList.contains('open')) closeNpcWindows();
      else openStoryModal();
    } else if (key === 'a') {
      document.getElementById('btn-auto').click();
    } else if (key === 'q') {
      setActiveSkill('q');
    } else if (key === 'w') {
      setActiveSkill('w');
    } else if (key === 'e') {
      setActiveSkill('e');
    } else if (key === 'r') {
      setActiveSkill('r');
    } else if (key === 'f') {
      setActiveSkill('f');
    } else if (key === 'g') {
      setActiveSkill('g');
    } else if (key === '1') {
      drinkPotion('hp');
    } else if (key === '2') {
      drinkPotion('mp');
    } else if (key === '3') {
      drinkPotion('rejuv');
    } else if (key === '4') {
      drinkPotion('pill');
    } else if (key === 'x') {
      if (state.hero.equipped && state.hero.equipped.horse) {
        const nextMounted = state.hero.mounted === false;
        state.hero.mounted = nextMounted;
        Sound.buff();
        pushLog(
          nextMounted
            ? `Đã lên ngựa [${state.hero.equipped.horse.name}]!`
            : 'Đã xuống ngựa đi bộ.',
          'gold'
        );
      } else {
        pushLog('Chưa trang bị Chiến Mã trong ô Ngựa (Phím C).', 'warn');
      }
    } else if (e.code === 'Space') {
      e.preventDefault();
      const near = findNearestLoot(state.hero.wx, state.hero.wy, 3.2);
      if (near) {
        if (dist(state.hero.wx, state.hero.wy, near.wx, near.wy) <= 1.2) pickupLoot(near);
        else state.targetLootId = near.id;
      }
    } else if (e.key === 'Escape') {
      document.getElementById('win-inventory').classList.remove('open');
      document.getElementById('btn-inv').classList.remove('panel-open');
      document.getElementById('win-attributes').classList.remove('open');
      document.getElementById('btn-attr').classList.remove('panel-open');
      document.getElementById('win-skills').classList.remove('open');
      document.getElementById('btn-skills').classList.remove('panel-open');
      closeNpcWindows();
      state.selectedBagIndex = null;
      hideTooltip(true);
    }
  });

}
