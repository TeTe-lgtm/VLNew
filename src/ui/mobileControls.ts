import { Sound } from '../audio/sound';
import { clamp, dist } from '../shared/isoMath';
import { SKILLS } from '../shared/skills';
import { drinkPotion, pickupLoot } from '../engine/combat';
import { getDerivedStats, hooks, mobileInput, npcs, pushLog, state } from '../engine/runtime';
import { findNearestLoot } from '../engine/updateLoop';
import {
  openWorldMapModal,
  renderCharacterPanel,
  renderInventory,
  renderSkills,
} from './panels';

const MOBILE_UI_PREF_KEY = 'vlnew_mobile_ui_v1';

interface MobileHudRefs {
  layer: HTMLElement | null;
  toggleBtn: HTMLButtonElement | null;
  cd: Record<string, HTMLElement | null>;
  potCount: Record<string, HTMLElement | null>;
  btnAuto: HTMLButtonElement | null;
  btnF: HTMLButtonElement | null;
  btnG: HTMLButtonElement | null;
  expFill: HTMLElement | null;
}

const refs: MobileHudRefs = {
  layer: null,
  toggleBtn: null,
  cd: {},
  potCount: {},
  btnAuto: null,
  btnF: null,
  btnG: null,
  expFill: null,
};

function detectDefaultMobileMode(): boolean {
  try {
    const saved = localStorage.getItem(MOBILE_UI_PREF_KEY);
    if (saved === '1') return true;
    if (saved === '0') return false;
  } catch (_) {}
  const coarse = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  return coarse || window.innerWidth <= 920;
}

export function setMobileMode(enabled: boolean, persist = true): void {
  mobileInput.enabled = enabled;
  document.body.classList.toggle('mobile-ui', enabled);
  if (!enabled) {
    mobileInput.joyActive = false;
    mobileInput.joyMag = 0;
    mobileInput.joyScreenX = 0;
    mobileInput.joyScreenY = 0;
    mobileInput.attackHeld = false;
  }
  if (refs.toggleBtn) {
    refs.toggleBtn.classList.toggle('active-mobile', enabled);
    refs.toggleBtn.textContent = enabled ? '📱 Mobile: BẬT' : '📱 Mobile';
  }
  if (persist) {
    try {
      localStorage.setItem(MOBILE_UI_PREF_KEY, enabled ? '1' : '0');
    } catch (_) {}
  }
}

function handleSmartInteract(): void {
  const h = state.hero;
  if (h.dead) return;
  Sound.init();

  // 1. Check nearest NPC within interaction range
  let nearNpc: any = null;
  let bestNpcD = 3.2;
  for (const npc of npcs) {
    const d = dist(h.wx, h.wy, npc.wx, npc.wy);
    if (d < bestNpcD) {
      bestNpcD = d;
      nearNpc = npc;
    }
  }
  if (nearNpc) {
    hooks.openNpcWindow(nearNpc.kind);
    return;
  }

  // 2. Otherwise pick up nearest ground loot
  const nearLoot = findNearestLoot(h.wx, h.wy, 4.5);
  if (nearLoot) {
    if (dist(h.wx, h.wy, nearLoot.wx, nearLoot.wy) <= 1.45) {
      pickupLoot(nearLoot);
    } else {
      state.targetLootId = nearLoot.id;
      state.moveTarget = null;
      state.targetMonsterId = null;
    }
    return;
  }

  pushLog('Không có vật phẩm hoặc NPC ở gần.', '');
}

export function initMobileControls(): void {
  const gameWrap = document.getElementById('game-wrap');
  if (!gameWrap) return;

  // 1. Add Mobile Mode toggle button to top utility row so both PC & Phone users can toggle anytime
  const utilRow = document.querySelector('#hud-top-right .top-util-row');
  if (utilRow && !document.getElementById('btn-mobile-mode')) {
    const toggleBtn = document.createElement('button');
    toggleBtn.id = 'btn-mobile-mode';
    toggleBtn.className = 'util-btn';
    toggleBtn.type = 'button';
    toggleBtn.title = 'Bật/tắt giao diện điều khiển cảm ứng điện thoại (Joystick + Nút chiêu)';
    toggleBtn.textContent = '📱 Mobile';
    toggleBtn.addEventListener('click', () => {
      Sound.init();
      setMobileMode(!mobileInput.enabled, true);
      pushLog(
        mobileInput.enabled
          ? 'Đã BẬT giao diện Mobile (Joystick trái + Cụm chiêu phải).'
          : 'Đã chuyển về giao diện PC.',
        'gold'
      );
    });
    utilRow.appendChild(toggleBtn);
    refs.toggleBtn = toggleBtn;
  }

  // 2. Build the Mobile Controls Overlay Layer
  const layer = document.createElement('div');
  layer.id = 'mobile-controls-layer';
  layer.innerHTML = `
    <!-- LEFT VIRTUAL JOYSTICK -->
    <div id="mobile-joy-zone" aria-label="Cần điều khiển di chuyển">
      <div id="mobile-joy-base" class="m-joy-base">
        <div class="m-joy-cross"></div>
        <div id="mobile-joy-knob" class="m-joy-knob"></div>
      </div>
    </div>

    <!-- COMPACT BOTTOM MENU STRIP FOR MOBILE -->
    <div id="mobile-quick-menu">
      <button id="m-btn-auto" class="m-menu-pill" type="button">Auto</button>
      <button id="m-btn-attr" class="m-menu-pill" type="button">Nhân Vật</button>
      <button id="m-btn-inv" class="m-menu-pill" type="button">Túi Đồ</button>
      <button id="m-btn-skills" class="m-menu-pill" type="button">Võ Công</button>
      <button id="m-btn-map" class="m-menu-pill" type="button">Bản Đồ</button>
    </div>

    <!-- COMPACT MOBILE POTION STRIP -->
    <div id="mobile-potion-strip">
      <button class="m-pot-btn hp" data-mpot="hp" type="button" title="Huyết Hoàn Đan">
        <span class="m-pot-label">HP</span>
        <span id="m-cnt-hp" class="m-pot-cnt tabular">8</span>
      </button>
      <button class="m-pot-btn mp" data-mpot="mp" type="button" title="Linh Tuyền Đan">
        <span class="m-pot-label">MP</span>
        <span id="m-cnt-mp" class="m-pot-cnt tabular">8</span>
      </button>
      <button class="m-pot-btn rejuv" data-mpot="rejuv" type="button" title="Tử Hà Linh Lộ">
        <span class="m-pot-label">Lộ</span>
        <span id="m-cnt-rejuv" class="m-pot-cnt tabular">4</span>
      </button>
      <button class="m-pot-btn pill" data-mpot="pill" type="button" title="Kim Đan Dược">
        <span class="m-pot-label">Đan</span>
        <span id="m-cnt-pill" class="m-pot-cnt tabular">3</span>
      </button>
    </div>

    <!-- RIGHT WUXIA ARC SKILL & ATTACK CLUSTER -->
    <div id="mobile-action-pad" aria-label="Cụm nút chiến đấu">
      <button id="m-btn-interact" class="m-act-btn m-pos-interact" type="button">
        <span class="m-act-lbl">Nhặt</span>
      </button>
      <button id="m-btn-f" class="m-act-btn m-buff-btn m-pos-f" data-mskill="f" type="button">
        <span class="m-act-key">F</span>
        <span class="m-act-lbl">Hỏa Mạch</span>
        <div id="m-cd-f" class="m-cd-mask"></div>
      </button>
      <button id="m-btn-g" class="m-act-btn m-buff-btn m-pos-g" data-mskill="g" type="button">
        <span class="m-act-key">G</span>
        <span class="m-act-lbl">Hộ Thể</span>
        <div id="m-cd-g" class="m-cd-mask"></div>
      </button>

      <button class="m-act-btn m-skill-btn m-pos-w" data-mskill="w" type="button">
        <span class="m-act-key">W</span>
        <span class="m-act-lbl">Phần Long</span>
        <div id="m-cd-w" class="m-cd-mask"></div>
      </button>
      <button class="m-act-btn m-skill-btn m-pos-e" data-mskill="e" type="button">
        <span class="m-act-key">E</span>
        <span class="m-act-lbl">Liên Diễm</span>
        <div id="m-cd-e" class="m-cd-mask"></div>
      </button>
      <button class="m-act-btn m-skill-btn m-ult-btn m-pos-r" data-mskill="r" type="button">
        <span class="m-act-key">R</span>
        <span class="m-act-lbl">Giáng Thế</span>
        <div id="m-cd-r" class="m-cd-mask"></div>
      </button>

      <button id="m-btn-q" class="m-act-btn m-primary-btn m-pos-q" type="button">
        <span class="m-primary-title">ĐÁNH</span>
        <span class="m-primary-sub">Xích Tinh</span>
        <div id="m-cd-q" class="m-cd-mask"></div>
      </button>
    </div>

    <!-- SLIM MOBILE EXP STRIP AT VERY BOTTOM -->
    <div id="mobile-exp-bar"><div id="m-exp-fill"></div></div>
  `;
  gameWrap.appendChild(layer);
  refs.layer = layer;

  // Cache mobile HUD elements
  for (const k of ['q', 'w', 'e', 'r', 'f', 'g']) {
    refs.cd[k] = document.getElementById(`m-cd-${k}`);
  }
  for (const k of ['hp', 'mp', 'rejuv', 'pill']) {
    refs.potCount[k] = document.getElementById(`m-cnt-${k}`);
  }
  refs.btnAuto = document.getElementById('m-btn-auto') as HTMLButtonElement | null;
  refs.btnF = document.getElementById('m-btn-f') as HTMLButtonElement | null;
  refs.btnG = document.getElementById('m-btn-g') as HTMLButtonElement | null;
  refs.expFill = document.getElementById('m-exp-fill');

  // 3. Multi-touch Virtual Joystick (Pointer Capture)
  const joyZone = document.getElementById('mobile-joy-zone')!;
  const joyBase = document.getElementById('mobile-joy-base')!;
  const joyKnob = document.getElementById('mobile-joy-knob')!;
  const maxRadius = 46;
  let activePointerId: number | null = null;
  let originX = 0;
  let originY = 0;

  const resetJoy = () => {
    activePointerId = null;
    mobileInput.joyActive = false;
    mobileInput.joyScreenX = 0;
    mobileInput.joyScreenY = 0;
    mobileInput.joyMag = 0;
    joyBase.classList.remove('active');
    joyKnob.style.transform = 'translate3d(0px, 0px, 0px)';
  };

  const updateJoyFromPoint = (clientX: number, clientY: number) => {
    const dx = clientX - originX;
    const dy = clientY - originY;
    const d = Math.hypot(dx, dy);
    const clampedD = Math.min(d, maxRadius);
    const nx = d > 0.001 ? dx / d : 0;
    const ny = d > 0.001 ? dy / d : 0;
    const kx = nx * clampedD;
    const ky = ny * clampedD;
    joyKnob.style.transform = `translate3d(${kx.toFixed(1)}px, ${ky.toFixed(1)}px, 0px)`;
    mobileInput.joyActive = true;
    mobileInput.joyScreenX = nx;
    mobileInput.joyScreenY = ny;
    mobileInput.joyMag = clampedD / maxRadius;
  };

  joyZone.addEventListener('pointerdown', (e) => {
    if (activePointerId !== null) return;
    e.preventDefault();
    e.stopPropagation();
    Sound.init();
    activePointerId = e.pointerId;
    try {
      joyZone.setPointerCapture(e.pointerId);
    } catch (_) {}
    const rect = joyBase.getBoundingClientRect();
    originX = rect.left + rect.width * 0.5;
    originY = rect.top + rect.height * 0.5;
    joyBase.classList.add('active');
    updateJoyFromPoint(e.clientX, e.clientY);
  });

  joyZone.addEventListener('pointermove', (e) => {
    if (e.pointerId !== activePointerId) return;
    e.preventDefault();
    updateJoyFromPoint(e.clientX, e.clientY);
  });

  joyZone.addEventListener('pointerup', (e) => {
    if (e.pointerId !== activePointerId) return;
    resetJoy();
  });
  joyZone.addEventListener('pointercancel', (e) => {
    if (e.pointerId !== activePointerId) return;
    resetJoy();
  });

  // 4. Primary Attack Button (Press & Hold auto-fire Q)
  const btnQ = document.getElementById('m-btn-q')!;
  btnQ.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    Sound.init();
    mobileInput.attackHeld = true;
    btnQ.classList.add('pressed');
    hooks.setActiveSkill('q', true);
  });
  const releaseQ = () => {
    mobileInput.attackHeld = false;
    btnQ.classList.remove('pressed');
  };
  btnQ.addEventListener('pointerup', releaseQ);
  btnQ.addEventListener('pointercancel', releaseQ);
  btnQ.addEventListener('pointerleave', releaseQ);

  // 5. Skill & Buff buttons
  layer.querySelectorAll<HTMLButtonElement>('[data-mskill]').forEach((btn) => {
    const key = btn.getAttribute('data-mskill')!;
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      hooks.setActiveSkill(key, true);
    });
  });

  // 6. Smart Interact / Pickup button
  document.getElementById('m-btn-interact')?.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    handleSmartInteract();
  });

  // 7. Mobile Potion Buttons
  layer.querySelectorAll<HTMLButtonElement>('[data-mpot]').forEach((btn) => {
    const kind = btn.getAttribute('data-mpot')!;
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      drinkPotion(kind);
    });
  });

  // 8. Mobile Quick-Menu Bar
  refs.btnAuto?.addEventListener('click', () => {
    document.getElementById('btn-auto')?.click();
  });
  document.getElementById('m-btn-attr')?.addEventListener('click', () => {
    hooks.toggleWindow('win-attributes', 'btn-attr', renderCharacterPanel);
  });
  document.getElementById('m-btn-inv')?.addEventListener('click', () => {
    hooks.toggleWindow('win-inventory', 'btn-inv', renderInventory);
  });
  document.getElementById('m-btn-skills')?.addEventListener('click', () => {
    hooks.toggleWindow('win-skills', 'btn-skills', renderSkills);
  });
  document.getElementById('m-btn-map')?.addEventListener('click', () => {
    openWorldMapModal();
  });

  setMobileMode(detectDefaultMobileMode(), false);
}

export function syncMobileHUD(): void {
  if (!mobileInput.enabled || !refs.layer) return;
  const h = state.hero;
  const stats = getDerivedStats();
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
    const el = refs.cd[item.key];
    if (!el) continue;
    const val = state.skillCd[item.key] || 0;
    const pct = clamp((val / item.max) * 100, 0, 100);
    el.style.height = `${pct}%`;
    el.textContent = item.showNum && val > 0.05 ? (val >= 10 ? Math.ceil(val).toString() : val.toFixed(1)) : '';
  }

  if (refs.potCount.hp) refs.potCount.hp.textContent = String(h.hpPotions);
  if (refs.potCount.mp) refs.potCount.mp.textContent = String(h.mpPotions);
  if (refs.potCount.rejuv) refs.potCount.rejuv.textContent = String(h.rejuvPotions || 0);
  if (refs.potCount.pill) refs.potCount.pill.textContent = String(h.pillPotions || 0);

  if (refs.btnAuto) {
    refs.btnAuto.classList.toggle('active', !!state.autoTrain);
    refs.btnAuto.textContent = state.autoTrain ? 'Auto: BẬT' : 'Auto';
  }
  if (refs.btnF) refs.btnF.classList.toggle('buff-on', !!(h.buffs && h.buffs.f > 0));
  if (refs.btnG) refs.btnG.classList.toggle('buff-on-def', !!(h.buffs && h.buffs.g > 0));
  if (refs.expFill) {
    refs.expFill.style.width = `${clamp((h.exp / h.expNext) * 100, 0, 100)}%`;
  }
}
