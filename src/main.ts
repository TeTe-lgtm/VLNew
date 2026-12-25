import './styles/game.css';
import './styles/mobile.css';

import { getCurrentMapDef, hooks, pushLog, resizeCanvas, state, worldState } from './engine/runtime';
import { snapCameraToHero, triggerCameraShake, updateCamera, updateGame } from './engine/updateLoop';
import { loadAllPrebakedAssets, switchMap } from './engine/world';
import { renderHeroAvatar, renderMinimap, renderScene } from './render/worldRenderer';
import { ensureClassicStarterSet, giveStarterGift, loadGame, saveGame, spawnShowcaseHoangKim } from './storage/saveManager';
import { bindAllInputs, setActiveSkill, toggleWindow, updateAutoButton, updateHUD } from './ui/hudAndInput';
import { initMobileControls } from './ui/mobileControls';
import {
  applyPotionArtIcons,
  closeNpcWindows,
  ensureHeroStory,
  getStoryChapterStatus,
  openNpcWindow,
  openWorldMapModal,
  recordBountyKill,
  recordStoryProgress,
  renderAttributes,
  renderBountyPanel,
  renderForgeModal,
  renderInventory,
  renderPaperdoll,
  renderPaperdollHero,
  renderShopModal,
  renderSkills,
  renderStoryModal,
  renderStoryTracker,
  renderWorldMapModal,
} from './ui/panels';

// Wire late-bound cross-module hooks cleanly
Object.assign(hooks, {
  updateHUD,
  updateAutoButton,
  setActiveSkill,
  toggleWindow,
  ensureHeroStory,
  getStoryChapterStatus,
  renderPaperdoll,
  renderPaperdollHero,
  renderInventory,
  renderAttributes,
  renderSkills,
  renderBountyPanel,
  renderStoryTracker,
  renderStoryModal,
  renderWorldMapModal,
  renderForgeModal,
  renderShopModal,
  renderHeroAvatar,
  openNpcWindow,
  openWorldMapModal,
  closeNpcWindows,
  saveGame,
  giveStarterGift,
  switchMap,
  snapCameraToHero,
  triggerCameraShake,
  recordStoryProgress,
  recordBountyKill,
  applyPotionArtIcons,
});

window.addEventListener('resize', resizeCanvas);
bindAllInputs();
initMobileControls();

// Boot sequence
const loaded = loadGame();
switchMap(state.hero.currentMap || 'moc_khe', { keepPos: loaded, silent: true });
renderHeroAvatar();
resizeCanvas();

if (!loaded) {
  giveStarterGift();
} else {
  ensureClassicStarterSet();
  if (worldState.activeMapId === 'moc_khe') spawnShowcaseHoangKim();
}

snapCameraToHero();
renderPaperdoll();
renderInventory();
renderAttributes();
renderSkills();
renderBountyPanel();
renderStoryTracker();
renderWorldMapModal();
updateAutoButton();
updateHUD();

// Load pre-baked WebP assets & manifest (zero runtime BFS / zero icon slicing)
loadAllPrebakedAssets().catch((err) => {
  console.error('Failed to load asset manifest:', err);
});

pushLog(
  `Chào mừng tới ${getCurrentMapDef().name}! [J] Cốt Truyện Sơn Hà · [M] Bản Đồ Xa Phu · [F2/K] Kỹ Năng & Mật Tịch · [F3] Hành Trang.`,
  'gold'
);
pushLog('✦ Cường Hóa Thiên Thạch (+12), Khảm Linh Thạch và Bộ Kim Lôi Chiến Giáp đã sẵn sàng!', 'mythic');
if (worldState.pendingMigrationNotice) {
  pushLog(worldState.pendingMigrationNotice, 'gold');
  worldState.pendingMigrationNotice = '';
}

// Main 60 FPS animation loop
let lastTs = performance.now();
let hudTick = 0;

function frame(ts: number): void {
  const dt = Math.min(0.05, (ts - lastTs) / 1000);
  lastTs = ts;
  const time = ts / 1000;

  updateGame(dt);
  updateCamera(dt);
  renderScene(time);

  hudTick += dt;
  if (hudTick >= 0.08) {
    hudTick = 0;
    updateHUD();
    renderMinimap();
  }

  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
