import './styles/game.css';
import './styles/mobile.css';

import { getCurrentMapDef, hooks, pushLog, resizeCanvas, state, worldState } from './engine/runtime';
import { snapCameraToHero, triggerCameraShake } from './engine/updateLoop';
import { loadAllPrebakedAssets, switchMap } from './engine/world';
import { startPhaserEngine } from './render/phaserRenderer';
import { renderHeroAvatar, renderMinimap, renderWorldOverlay } from './render/worldRenderer';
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
switchMap(state.hero.currentMap || 'thien_do', { keepPos: loaded, silent: true });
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
pushLog('✦ Engine đồ họa Phaser 4 (WebGL) đã kích hoạt — tối ưu mượt mà 60 FPS trên Web & Mobile!', 'mythic');
if (worldState.pendingMigrationNotice) {
  pushLog(worldState.pendingMigrationNotice, 'gold');
  worldState.pendingMigrationNotice = '';
}

// Start Phaser 3 WebGL Isometric Engine (owns main 60 FPS loop)
startPhaserEngine({
  renderOverlay: (timeSec) => {
    renderWorldOverlay(timeSec);
  },
  updateHudAndMinimap: () => {
    updateHUD();
    renderMinimap();
  },
});
