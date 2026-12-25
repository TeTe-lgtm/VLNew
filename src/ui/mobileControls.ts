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
  btnInteract: HTMLButtonElement | null;
  btnMore: HTMLButtonElement | null;
  moreDrawer: HTMLElement | null;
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
  btnInteract: null,
  btnMore: null,
  moreDrawer: null,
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

function setMoreDrawerOpen(open: boolean): void {
  if (!refs.moreDrawer || !refs.btnMore) return;
  refs.moreDrawer.classList.toggle('open', open);
  refs.btnMore.classList.toggle('active', open);
  document.body.classList.toggle('mobile-drawer-open', open);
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
    setMoreDrawerOpen(false);
  }
  if (refs.toggleBtn) {
    refs.toggleBtn.classList.toggle('active-mobile', enabled);
    refs.toggleBtn.textContent = enabled ? '📱' : '📱 Mobile';
    refs.toggleBtn.title = enabled
      ? 'Đang ở chế độ Mobile — bấm để về giao diện PC'
      : 'Bật giao diện điều khiển cảm ứng Mobile';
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

function bindQuestDockControls(): void {
  const dock = document.getElementById('quest-dock');
  const btnStory = document.getElementById('btn-qtab-story');
  const btnBounty = document.getElementById('btn-qtab-bounty');
  const btnToggle = document.getElementById('btn-quest-toggle');
  if (!dock || !btnStory || !btnBounty || !btnToggle) return;

  const setTab = (tab: 'story' | 'bounty') => {
    dock.setAttribute('data-tab', tab);
    btnStory.classList.toggle('active', tab === 'story');
    btnBounty.classList.toggle('active', tab === 'bounty');
    if (dock.classList.contains('collapsed')) {
      dock.classList.remove('collapsed');
      btnToggle.textContent = '▾';
    }
  };

  btnStory.addEventListener('click', (e) => {
    e.stopPropagation();
    setTab('story');
  });
  btnBounty.addEventListener('click', (e) => {
    e.stopPropagation();
    setTab('bounty');
  });
  btnToggle.addEventListener('click', (e) => {
    e.stopPropagation();
    const next = !dock.classList.contains('collapsed');
    dock.classList.toggle('collapsed', next);
    btnToggle.textContent = next ? '▸' : '▾';
  });
}

export function initMobileControls(): void {
  const gameWrap = document.getElementById('game-wrap');
  if (!gameWrap) return;

  bindQuestDockControls();

  // 1. Add Mobile Mode toggle button to top utility row
  const utilRow = document.querySelector('#hud-top-right .top-util-row');
  if (utilRow && !document.getElementById('btn-mobile-mode')) {
    const toggleBtn = document.createElement('button');
    toggleBtn.id = 'btn-mobile-mode';
    toggleBtn.className = 'util-btn';
    toggleBtn.type = 'button';
    toggleBtn.title = 'Bật/tắt giao diện điều khiển cảm ứng Mobile';
    toggleBtn.textContent = '📱 Mobile';
    toggleBtn.addEventListener('click', () => {
      Sound.init();
      setMobileMode(!mobileInput.enabled, true);
      pushLog(
        mobileInput.enabled
          ? 'Đã bật giao diện Mobile tinh gọn.'
          : 'Đã chuyển về giao diện PC.',
        'gold'
      );
    });
    utilRow.appendChild(toggleBtn);
    refs.toggleBtn = toggleBtn;
  }

  // 2. Build the Streamlined Mobile Controls Overlay Layer
  const layer = document.createElement('div');
  layer.id = 'mobile-controls-layer';
  layer.innerHTML = `
    <!-- LEFT TRANSLUCENT VIRTUAL JOYSTICK -->
    <div id="mobile-joy-zone" aria-label="Cần điều khiển di chuyển">
      <div id="mobile-joy-base" class="m-joy-base">
        <div class="m-joy-cross"></div>
        <div id="mobile-joy-knob" class="m-joy-knob"></div>
      </div>
    </div>

    <!-- EXPANDABLE SECONDARY DRAWER (HIDDEN BY DEFAULT) -->
    <div id="mobile-more-drawer" aria-label="Menu mở rộng">
      <button id="m-btn-mount" class="m-drawer-pill" type="button">🐴 Ngựa</button>
      <button id="m-btn-attr" class="m-drawer-pill" type="button">Nhân Vật</button>
      <button id="m-btn-skills" class="m-drawer-pill" type="button">Võ Công</button>
      <button id="m-btn-map" class="m-drawer-pill" type="button">Bản Đồ</button>
      <button class="m-drawer-pot rejuv" data-mpot="rejuv" type="button" title="Tử Hà Linh Lộ">
        <span>Lộ</span><b id="m-cnt-rejuv" class="tabular">4</b>
      </button>
      <button class="m-drawer-pot pill" data-mpot="pill" type="button" title="Kim Đan Dược">
        <span>Đan</span><b id="m-cnt-pill" class="tabular">3</b>
      </button>
    </div>

    <!-- ULTRA-SLIM SINGLE-ROW BOTTOM BAR -->
    <div id="mobile-bottom-bar">
      <button id="m-btn-auto" class="m-bar-btn" type="button">Auto</button>
      <button class="m-bar-pot hp" data-mpot="hp" type="button" title="Huyết Hoàn Đan">
        <span class="m-bar-pot-lbl">HP</span><b id="m-cnt-hp" class="tabular">8</b>
      </button>
      <button class="m-bar-pot mp" data-mpot="mp" type="button" title="Linh Tuyền Đan">
        <span class="m-bar-pot-lbl">MP</span><b id="m-cnt-mp" class="tabular">8</b>
      </button>
      <button id="m-btn-inv" class="m-bar-btn" type="button">Túi</button>
      <button id="m-btn-more" class="m-bar-btn m-bar-more" type="button" title="Mở thêm Nhân Vật, Võ Công, Bản Đồ & Đan Dược">☰</button>
    </div>

    <!-- RIGHT COMPACT WUXIA ARC SKILL CLUSTER -->
    <div id="mobile-action-pad" aria-label="Cụm nút chiến đấu">
      <button id="m-btn-interact" class="m-act-btn m-pos-interact" type="button">
        <span class="m-act-lbl">Nhặt</span>
      </button>
      <button id="m-btn-f" class="m-act-btn m-buff-btn m-pos-f" data-mskill="f" type="button">
        <span class="m-act-key">F</span>
        <span class="m-act-lbl">Mạch</span>
        <div id="m-cd-f" class="m-cd-mask"></div>
      </button>
      <button id="m-btn-g" class="m-act-btn m-buff-btn m-pos-g" data-mskill="g" type="button">
        <span class="m-act-key">G</span>
        <span class="m-act-lbl">Hộ</span>
        <div id="m-cd-g" class="m-cd-mask"></div>
      </button>

      <button class="m-act-btn m-skill-btn m-pos-w" data-mskill="w" type="button">
        <span class="m-act-key">W</span>
        <span class="m-act-lbl">Long</span>
        <div id="m-cd-w" class="m-cd-mask"></div>
      </button>
      <button class="m-act-btn m-skill-btn m-pos-e" data-mskill="e" type="button">
        <span class="m-act-key">E</span>
        <span class="m-act-lbl">Diễm</span>
        <div id="m-cd-e" class="m-cd-mask"></div>
      </button>
      <button class="m-act-btn m-skill-btn m-ult-btn m-pos-r" data-mskill="r" type="button">
        <span class="m-act-key">R</span>
        <span class="m-act-lbl">Giáng</span>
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

  for (const k of ['q', 'w', 'e', 'r', 'f', 'g']) {
    refs.cd[k] = document.getElementById(`m-cd-${k}`);
  }
  for (const k of ['hp', 'mp', 'rejuv', 'pill']) {
    refs.potCount[k] = document.getElementById(`m-cnt-${k}`);
  }
  refs.btnAuto = document.getElementById('m-btn-auto') as HTMLButtonElement | null;
  refs.btnF = document.getElementById('m-btn-f') as HTMLButtonElement | null;
  refs.btnG = document.getElementById('m-btn-g') as HTMLButtonElement | null;
  refs.btnInteract = document.getElementById('m-btn-interact') as HTMLButtonElement | null;
  refs.btnMore = document.getElementById('m-btn-more') as HTMLButtonElement | null;
  refs.moreDrawer = document.getElementById('mobile-more-drawer');
  refs.expFill = document.getElementById('m-exp-fill');

  // 3. Multi-touch Virtual Joystick (Pointer Capture)
  const joyZone = document.getElementById('mobile-joy-zone')!;
  const joyBase = document.getElementById('mobile-joy-base')!;
  const joyKnob = document.getElementById('mobile-joy-knob')!;
  const maxRadius = 38;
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
    setMoreDrawerOpen(false);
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
  refs.btnInteract?.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    handleSmartInteract();
  });

  // 7. Mobile Potion Buttons (inline HP/MP + drawer Lộ/Đan)
  layer.querySelectorAll<HTMLButtonElement>('[data-mpot]').forEach((btn) => {
    const kind = btn.getAttribute('data-mpot')!;
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      drinkPotion(kind);
      if (kind === 'rejuv' || kind === 'pill') setMoreDrawerOpen(false);
    });
  });

  // 8. Slim Bottom Bar & Expandable Drawer
  refs.btnAuto?.addEventListener('click', () => {
    document.getElementById('btn-auto')?.click();
  });
  document.getElementById('m-btn-inv')?.addEventListener('click', () => {
    setMoreDrawerOpen(false);
    hooks.toggleWindow('win-inventory', 'btn-inv', renderInventory);
  });
  refs.btnMore?.addEventListener('click', (e) => {
    e.stopPropagation();
    const isOpen = refs.moreDrawer?.classList.contains('open') ?? false;
    setMoreDrawerOpen(!isOpen);
  });
  document.getElementById('m-btn-mount')?.addEventListener('click', () => {
    setMoreDrawerOpen(false);
    if (state.hero.equipped && state.hero.equipped.horse) {
      const nextMounted = state.hero.mounted === false;
      state.hero.mounted = nextMounted;
      Sound.buff();
      pushLog(
        nextMounted ? `Đã lên ngựa [${state.hero.equipped.horse.name}]!` : 'Đã xuống ngựa đi bộ.',
        'gold'
      );
    } else {
      pushLog('Chưa trang bị Chiến Mã trong ô Ngựa.', 'warn');
    }
  });
  document.getElementById('m-btn-attr')?.addEventListener('click', () => {
    setMoreDrawerOpen(false);
    hooks.toggleWindow('win-attributes', 'btn-attr', renderCharacterPanel);
  });
  document.getElementById('m-btn-skills')?.addEventListener('click', () => {
    setMoreDrawerOpen(false);
    hooks.toggleWindow('win-skills', 'btn-skills', renderSkills);
  });
  document.getElementById('m-btn-map')?.addEventListener('click', () => {
    setMoreDrawerOpen(false);
    openWorldMapModal();
  });

  // Auto-collapse drawer when tapping game world
  document.getElementById('game-canvas')?.addEventListener('pointerdown', () => {
    if (refs.moreDrawer?.classList.contains('open')) setMoreDrawerOpen(false);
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
    refs.btnAuto.textContent = state.autoTrain ? 'Auto ●' : 'Auto';
  }
  if (refs.btnF) refs.btnF.classList.toggle('buff-on', !!(h.buffs && h.buffs.f > 0));
  if (refs.btnG) refs.btnG.classList.toggle('buff-on-def', !!(h.buffs && h.buffs.g > 0));

  // Highlight smart interact button only when an NPC or loot is nearby
  if (refs.btnInteract) {
    let hasNear = !!findNearestLoot(h.wx, h.wy, 4.5);
    if (!hasNear) {
      for (const npc of npcs) {
        if (dist(h.wx, h.wy, npc.wx, npc.wy) < 3.2) {
          hasNear = true;
          break;
        }
      }
    }
    refs.btnInteract.classList.toggle('ready', hasNear);
  }

  if (refs.expFill) {
    refs.expFill.style.width = `${clamp((h.exp / h.expNext) * 100, 0, 100)}%`;
  }
}
