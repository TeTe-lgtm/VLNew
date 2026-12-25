import { MAX_PARTICLES } from '../shared/constants';
import { clamp, rand } from '../shared/isoMath';
import {
  getExpNext,
  getMapDef,
  getRegionInfoForMap,
  isPointInCampZone,
  isPointInSafeZone,
  WorldMapDef,
} from '../shared/maps';
import { calculateDerivedStats, getHeroTitleForHero } from '../shared/stats';
import { makeSpriteSlot, SpriteSlot } from '../render/assetManager';

export function createDefaultEquipped(): Record<string, any> {
  return {
    weapon: null,
    helm: null,
    armor: null,
    pants: null,
    pendant: null,
    amulet: null,
    horse: null,
  };
}

export function createDefaultState(): any {
  const tc = getMapDef('thien_do').townCenter;
  return {
    hero: {
      wx: tc.wx,
      wy: tc.wy,
      vx: 0,
      vy: 0,
      facing: -Math.PI * 0.25,
      walkCycle: 0,
      castAnim: 0,
      castMaxAnim: 0.3,
      castSkill: 'q',
      castScreenAngle: 0,
      worldV3Migrated: true,
      level: 1,
      exp: 0,
      expNext: getExpNext(1),
      hp: 180,
      mp: 120,
      silver: 220,
      tianShi: 6,
      lingShi: { fire: 1, iron: 0, wind: 0, pen: 0 },
      secretBook: { level: 1, exp: 0, maxLevel: 10, precept: 'q' },
      story: { chapter: 0, killsA: 0, killsB: 0, scrolls: 0, refined3: false, completed: false, fragments: 0 },
      currentMap: 'thien_do',
      hpPotions: 8,
      mpPotions: 8,
      rejuvPotions: 4,
      pillPotions: 3,
      statPoints: 0,
      skillPoints: 2,
      skillLevels: { q: 1, w: 1, e: 1, r: 1, f: 1, g: 1 },
      buffs: { f: 0, g: 0, pill: 0 },
      pk: 0,
      potential: {
        str: 12,
        dex: 10,
        vit: 12,
        ene: 10,
      },
      equipped: createDefaultEquipped(),
      bag: [],
      stash: [],
      claimedAchievements: [],
      sectGiftClaimed: false,
      autoSellMode: 'power',
      pdHidden: false,
      dead: false,
      kills: 0,
      bounty: { idx: 0, kills: 0, round: 1 },
    },
    autoTrain: false,
    activeSkill: 'q',
    sellMode: false,
    forgeTab: 'refine',
    selectedGemId: 'fire',
    selectedBagIndex: null,
    selectedPdSlot: null,
    pdUnequipMode: false,
    skillCd: { q: 0, w: 0, e: 0, r: 0, f: 0, g: 0 },
    potionCd: { hp: 0, mp: 0, rejuv: 0, pill: 0 },
    moveTarget: null,
    targetMonsterId: null,
    hoveredMonsterId: null,
    targetLootId: null,
    targetNpcId: null,
  };
}

export const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
export const ctx = canvas.getContext('2d')!;
export const minimapCanvas = document.getElementById('minimap-canvas') as HTMLCanvasElement;
export const mctx = minimapCanvas.getContext('2d')!;
export const tooltipEl = document.getElementById('jx-tooltip') as HTMLElement;

export const viewport = {
  viewW: window.innerWidth,
  viewH: window.innerHeight,
  dpr: Math.min(window.devicePixelRatio || 1, 2),
};

export const worldState = {
  activeMapId: 'moc_khe',
  townCenter: { wx: 20, wy: 49 },
  campCenter: { wx: 44, wy: 11 },
  pendingMigrationNotice: '',
  lastPointerWorld: null as { wx: number; wy: number } | null,
};

export const mobileInput = {
  enabled: false,
  joyActive: false,
  joyScreenX: 0,
  joyScreenY: 0,
  joyMag: 0,
  attackHeld: false,
};

export const tiles: any[][] = [];
export const props: any[] = [];
export const npcs: any[] = [
  { id: 'npc_apothecary', kind: 'apothecary', name: 'Chủ Tiệm Thuốc', title: 'Dược Phẩm · Mua Thuốc Nhanh', wx: 17.4, wy: 46.8 },
  { id: 'npc_blacksmith', kind: 'blacksmith', name: 'Thợ Rèn', title: 'Cường Hóa +12 · Khảm Linh Thạch', wx: 22.8, wy: 46.8 },
  { id: 'npc_xaphu', kind: 'xaphu', name: 'Xa Phu Dịch Chuyển', title: 'Chuyển Map Luyện Công (M)', wx: 23.6, wy: 50.8 },
  { id: 'npc_elder', kind: 'story_elder', name: 'Lý Trưởng Lão', title: 'Sứ Giả Sơn Hà · Cốt Truyện (J)', wx: 16.6, wy: 51.0 },
];

export let state: any = createDefaultState();

export function resetRuntimeState(): void {
  state = createDefaultState();
  invalidateStats();
}

export const monsters: any[] = [];
export const groundLoots: any[] = [];
export const projectiles: any[] = [];
export const particles: any[] = [];
export const floatingTexts: any[] = [];
export const clickIndicators: any[] = [];
export const shockwaves: any[] = [];
export const vfxEffects: any[] = [];

export const camera = {
  x: 0,
  y: 0,
  shake: 0,
  shakeTimer: 0,
  shakeMax: 0.2,
  shakeX: 0,
  shakeY: 0,
};

export const tileSprites: Record<number, HTMLCanvasElement[]> = {};
export const minimapTerrainCache = document.createElement('canvas');

export const groundTex: Record<string, any> = {
  grass: { ready: false, tileCanvas: null, pattern: null },
  volcanic: { ready: false, tileCanvas: null, pattern: null },
  tangkiem: { ready: false, tileCanvas: null, pattern: null },
  town: { ready: false, tileCanvas: null, patchCanvas: null, halfW: 0, halfH: 0 },
  boss: { ready: false, tileCanvas: null, patchCanvas: null, halfW: 0, halfH: 0 },
};

export const heroPoses: Record<string, SpriteSlot> = {
  idle: makeSpriteSlot(),
  runFrontA: makeSpriteSlot(),
  runFrontB: makeSpriteSlot(),
  runBackA: makeSpriteSlot(),
  runBackB: makeSpriteSlot(),
  castFront: makeSpriteSlot(),
  castBack: makeSpriteSlot(),
  mountFront: makeSpriteSlot(),
  mountBack: makeSpriteSlot(),
};

export const bossPoses: Record<string, SpriteSlot> = {
  idle: makeSpriteSlot(),
  run: makeSpriteSlot(),
  slam: makeSpriteSlot(),
};

export const heroAnim = {
  state: 'idle',
  dir: 0,
  frame: 0,
  col: 0,
  timer: 0,
  attackSkill: 'q',
  lastTriggeredFrame: -1,
  castSfxStage: 0,
};

export const entitySprites: Record<string, SpriteSlot> = {
  tree: makeSpriteSlot(),
  palace: makeSpriteSlot(),
  boar: makeSpriteSlot(),
  bandit: makeSpriteSlot(),
  assassin: makeSpriteSlot(),
  boss: bossPoses.idle,
  flameWolf: makeSpriteSlot(),
  moltenGuard: makeSpriteSlot(),
  flameEmperor: makeSpriteSlot(),
};

export const npcSprites: Record<string, SpriteSlot> = {
  blacksmith: makeSpriteSlot(),
  apothecary: makeSpriteSlot(),
  xaphu: makeSpriteSlot(),
  storyElder: makeSpriteSlot(),
  sectMaster: makeSpriteSlot(),
  warehouse: makeSpriteSlot(),
  innkeeper: makeSpriteSlot(),
  arenaMaster: makeSpriteSlot(),
  forgeStation: makeSpriteSlot(),
  apothecaryStall: makeSpriteSlot(),
};

export const vfxSprites: Record<string, SpriteSlot> = {
  spamDragons: makeSpriteSlot(),
};

export const ICON_ART_URLS: Record<string, string> = {};
export const ICON_ART_CANVASES: Record<string, HTMLCanvasElement | HTMLImageElement> = {};

// Dirty-flag cache for getDerivedStats() — prevents 60x/s full equipment/set recalculation
let cachedStats: any = null;
let statsDirty = true;
let lastStatsKey = '';

export function invalidateStats(): void {
  statsDirty = true;
}

export function getDerivedStats(): any {
  const h = state.hero;
  const buffs = h.buffs || {};
  const buffSig = `${buffs.f > 0 ? 1 : 0}_${buffs.g > 0 ? 1 : 0}_${buffs.pill > 0 ? 1 : 0}`;
  const hpBelowHalf = cachedStats ? (h.hp < cachedStats.maxHp * 0.5 ? 1 : 0) : -1;
  const sig = `${h.level}_${buffSig}_${hpBelowHalf}_${h.secretBook?.level || 1}`;
  if (!statsDirty && cachedStats && sig === lastStatsKey) {
    return cachedStats;
  }
  cachedStats = calculateDerivedStats(h);
  lastStatsKey = `${h.level}_${buffSig}_${h.hp < cachedStats.maxHp * 0.5 ? 1 : 0}_${h.secretBook?.level || 1}`;
  statsDirty = false;
  return cachedStats;
}

export function getHeroTitle(): string {
  return getHeroTitleForHero(state.hero);
}

export function getCurrentMapDef(): WorldMapDef {
  return getMapDef(worldState.activeMapId);
}

export function getTownCenter() {
  return getCurrentMapDef().townCenter;
}

export function getCampCenter() {
  return getCurrentMapDef().campCenter;
}

export function isSafeZone(wx: number, wy: number): boolean {
  return isPointInSafeZone(worldState.activeMapId, wx, wy);
}

export function isCampZone(wx: number, wy: number): boolean {
  return isPointInCampZone(worldState.activeMapId, wx, wy);
}

export function getRegionInfo(wx: number, wy: number) {
  return getRegionInfoForMap(worldState.activeMapId, wx, wy);
}

const logEl = document.getElementById('combat-log') as HTMLElement | null;

export function pushLog(msg: string, cls = ''): void {
  if (!logEl) return;
  const div = document.createElement('div');
  div.className = 'log-entry' + (cls ? ' ' + cls : '');
  div.textContent = msg;
  logEl.appendChild(div);
  while (logEl.children.length > 3) {
    logEl.removeChild(logEl.firstChild!);
  }
  setTimeout(() => {
    if (!div.isConnected) return;
    div.classList.add('log-fading');
    setTimeout(() => {
      if (div.parentNode) div.parentNode.removeChild(div);
    }, 700);
  }, 3500);
}

export function addFloatingText(
  wx: number,
  wy: number,
  text: string,
  color: string,
  scale = 1,
  subText = ''
): void {
  floatingTexts.push({
    wx: wx + rand(-0.22, 0.22),
    wy: wy + rand(-0.22, 0.22),
    z: 36,
    text,
    subText,
    color,
    scale,
    life: 1.05,
    maxLife: 1.05,
  });
}

export function pushParticle(pt: any): void {
  if (particles.length >= MAX_PARTICLES) {
    particles.shift();
  }
  particles.push(pt);
}

export function spawnBurstParticles(
  wx: number,
  wy: number,
  z: number,
  color: string,
  count = 12,
  speed = 75,
  additive = true
): void {
  for (let i = 0; i < count; i++) {
    const ang = Math.random() * Math.PI * 2;
    const spd = rand(speed * 0.35, speed);
    pushParticle({
      wx,
      wy,
      z,
      vx: (Math.cos(ang) * spd) / 140,
      vy: (Math.sin(ang) * spd) / 140,
      vz: rand(35, 110),
      size: rand(1.9, 4.1),
      color,
      additive,
      life: rand(0.28, 0.54),
      maxLife: 0.54,
    });
  }
}

export function resizeCanvas(): void {
  viewport.viewW = window.innerWidth;
  viewport.viewH = window.innerHeight;
  viewport.dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.floor(viewport.viewW * viewport.dpr);
  canvas.height = Math.floor(viewport.viewH * viewport.dpr);
  ctx.setTransform(viewport.dpr, 0, 0, viewport.dpr, 0, 0);
}

// Late-bound UI/system hooks to keep modules cleanly decoupled without circular init issues
export const hooks: Record<string, (...args: any[]) => any> = {
  updateHUD: () => {},
  updateAutoButton: () => {},
  renderPaperdoll: () => {},
  renderInventory: () => {},
  renderAttributes: () => {},
  renderSkills: () => {},
  renderBountyPanel: () => {},
  renderStoryTracker: () => {},
  renderStoryModal: () => {},
  renderWorldMapModal: () => {},
  renderForgeModal: () => {},
  renderShopModal: () => {},
  renderHeroAvatar: () => {},
  openNpcWindow: () => {},
  openWorldMapModal: () => {},
  closeNpcWindows: () => {},
  saveGame: () => {},
  switchMap: () => false,
  snapCameraToHero: () => {},
  triggerCameraShake: () => {},
  recordStoryProgress: () => {},
  recordBountyKill: () => {},
  applyPotionArtIcons: () => {},
};
