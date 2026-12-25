import Phaser from 'phaser';
import {
  bossPoses,
  entitySprites,
  groundTex,
  heroPoses,
  ICON_ART_CANVASES,
  npcSprites,
  vfxSprites,
} from '../engine/runtime';
import { SpriteSlot } from './assetManager';
import { bakeVltk2BiomeTextures } from './biomeTextures';

export interface TextureSyncState {
  townPatchRef: HTMLCanvasElement | null;
  bossPatchRef: HTMLCanvasElement | null;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function addCanvasTex(scene: Phaser.Scene, key: string, canvas: HTMLCanvasElement): void {
  if (scene.textures.exists(key)) scene.textures.remove(key);
  scene.textures.addCanvas(key, canvas);
}

/**
 * Generates shared procedural GPU textures ONCE at boot so shadows, additive glows,
 * light pillars, rocks, cliffs, fences, lanterns, braziers, and procedural NPCs
 * all render in single WebGL sprite batches instead of per-frame Canvas path commands.
 */
export function bakeProceduralPhaserTextures(scene: Phaser.Scene): void {
  // 1. Soft radial oval drop shadow (128x64)
  {
    const [c, g] = makeCanvas(128, 64);
    g.save();
    g.translate(64, 32);
    g.scale(1, 0.5);
    const grd = g.createRadialGradient(0, 0, 6, 0, 0, 62);
    grd.addColorStop(0, 'rgba(6, 8, 5, 0.92)');
    grd.addColorStop(0.55, 'rgba(6, 8, 5, 0.44)');
    grd.addColorStop(1, 'rgba(6, 8, 5, 0)');
    g.fillStyle = grd;
    g.beginPath();
    g.arc(0, 0, 62, 0, Math.PI * 2);
    g.fill();
    g.restore();
    addCanvasTex(scene, 'fx_soft_shadow', c);
  }

  // 2. Additive white radial glow orb (96x96) — tintable on GPU!
  {
    const [c, g] = makeCanvas(96, 96);
    const grd = g.createRadialGradient(48, 48, 2, 48, 48, 46);
    grd.addColorStop(0, 'rgba(255, 255, 255, 1)');
    grd.addColorStop(0.32, 'rgba(255, 255, 255, 0.65)');
    grd.addColorStop(0.68, 'rgba(255, 255, 255, 0.22)');
    grd.addColorStop(1, 'rgba(255, 255, 255, 0)');
    g.fillStyle = grd;
    g.beginPath();
    g.arc(48, 48, 46, 0, Math.PI * 2);
    g.fill();
    addCanvasTex(scene, 'fx_glow_orb', c);
  }

  // 3. Vertical additive light beam pillar (32x128, bottom-anchored)
  {
    const [c, g] = makeCanvas(32, 128);
    const grd = g.createLinearGradient(0, 128, 0, 0);
    grd.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
    grd.addColorStop(0.45, 'rgba(255, 255, 255, 0.55)');
    grd.addColorStop(1, 'rgba(255, 255, 255, 0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 32, 128);
    // Soft horizontal fade at edges
    g.globalCompositeOperation = 'destination-in';
    const hGrd = g.createLinearGradient(0, 0, 32, 0);
    hGrd.addColorStop(0, 'rgba(0,0,0,0)');
    hGrd.addColorStop(0.25, 'rgba(0,0,0,1)');
    hGrd.addColorStop(0.75, 'rgba(0,0,0,1)');
    hGrd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = hGrd;
    g.fillRect(0, 0, 32, 128);
    addCanvasTex(scene, 'fx_light_beam', c);
  }

  // 4. Procedural Rock (44x32, anchor (0.5, 0.75))
  {
    const [c, g] = makeCanvas(44, 32);
    const cx = 22;
    const cy = 24;
    g.fillStyle = '#5a605b';
    g.beginPath();
    g.moveTo(cx - 16, cy + 2);
    g.lineTo(cx - 10, cy - 12);
    g.lineTo(cx + 5, cy - 15);
    g.lineTo(cx + 17, cy - 2);
    g.lineTo(cx + 11, cy + 6);
    g.closePath();
    g.fill();
    g.fillStyle = '#7c847d';
    g.beginPath();
    g.moveTo(cx - 10, cy - 12);
    g.lineTo(cx + 5, cy - 15);
    g.lineTo(cx + 7, cy - 4);
    g.lineTo(cx - 8, cy - 2);
    g.closePath();
    g.fill();
    addCanvasTex(scene, 'prop_rock', c);
  }

  // 5. Procedural Cliff Crag (72x68, anchor (0.5, 0.82))
  {
    const [c, g] = makeCanvas(72, 68);
    const cx = 36;
    const cy = 56;
    g.fillStyle = '#2d282e';
    g.beginPath();
    g.moveTo(cx - 30, cy + 4);
    g.lineTo(cx - 24, cy - 28);
    g.lineTo(cx - 9, cy - 44);
    g.lineTo(cx + 8, cy - 48);
    g.lineTo(cx + 23, cy - 30);
    g.lineTo(cx + 31, cy + 2);
    g.lineTo(cx + 14, cy + 10);
    g.lineTo(cx - 16, cy + 9);
    g.closePath();
    g.fill();
    g.strokeStyle = '#18141a';
    g.lineWidth = 1.6;
    g.stroke();

    g.fillStyle = '#48414a';
    g.beginPath();
    g.moveTo(cx - 24, cy - 28);
    g.lineTo(cx - 9, cy - 44);
    g.lineTo(cx + 8, cy - 48);
    g.lineTo(cx + 4, cy - 22);
    g.lineTo(cx - 14, cy - 14);
    g.closePath();
    g.fill();

    g.strokeStyle = 'rgba(12, 10, 14, 0.72)';
    g.lineWidth = 1.4;
    g.beginPath();
    g.moveTo(cx - 6, cy - 36);
    g.lineTo(cx - 2, cy - 16);
    g.lineTo(cx + 7, cy - 4);
    g.stroke();
    addCanvasTex(scene, 'prop_cliff', c);
  }

  // 6. Timber Fences (wide & narrow, anchor (0.5, 0.90))
  for (const [key, span] of [
    ['prop_fence_wide', 16],
    ['prop_fence_narrow', 11],
  ] as const) {
    const [c, g] = makeCanvas(44, 30);
    const cx = 22;
    const cy = 27;
    g.fillStyle = '#5a3b20';
    g.fillRect(cx - span - 2.5, cy - 22, 5, 24);
    g.fillRect(cx + span - 2.5, cy - 22, 5, 24);
    g.fillStyle = '#78502d';
    g.fillRect(cx - span - 1.5, cy - 22, 2, 23);
    g.fillRect(cx + span - 1.5, cy - 22, 2, 23);
    g.fillStyle = '#6b4625';
    g.fillRect(cx - span - 3, cy - 17, span * 2 + 6, 3.6);
    g.fillRect(cx - span - 3, cy - 9, span * 2 + 6, 3.6);
    g.strokeStyle = '#3b2411';
    g.lineWidth = 1;
    g.strokeRect(cx - span - 3, cy - 17, span * 2 + 6, 3.6);
    g.strokeRect(cx - span - 3, cy - 9, span * 2 + 6, 3.6);
    addCanvasTex(scene, key, c);
  }

  // 7. Stone Pagoda Lantern (28x44, anchor (0.5, 0.94))
  {
    const [c, g] = makeCanvas(28, 44);
    const cx = 14;
    const cy = 41;
    g.fillStyle = '#6c6860';
    g.fillRect(cx - 4, cy - 22, 8, 22);
    g.fillStyle = '#524e47';
    g.fillRect(cx - 7, cy - 3, 14, 5);
    g.fillStyle = '#fef08a';
    g.fillRect(cx - 4, cy - 29, 8, 7);
    g.fillStyle = '#47433c';
    g.beginPath();
    g.moveTo(cx - 10, cy - 29);
    g.lineTo(cx, cy - 37);
    g.lineTo(cx + 10, cy - 29);
    g.closePath();
    g.fill();
    addCanvasTex(scene, 'prop_lantern', c);
  }

  // 8. Iron Stronghold Fire Brazier (28x44, anchor (0.5, 0.94))
  {
    const [c, g] = makeCanvas(28, 44);
    const cx = 14;
    const cy = 41;
    g.fillStyle = '#292524';
    g.fillRect(cx - 3, cy - 20, 6, 20);
    g.fillStyle = '#1c1917';
    g.beginPath();
    g.moveTo(cx - 10, cy - 23);
    g.lineTo(cx + 10, cy - 23);
    g.lineTo(cx + 6, cy - 16);
    g.lineTo(cx - 6, cy - 16);
    g.closePath();
    g.fill();
    g.strokeStyle = '#78716c';
    g.lineWidth = 1;
    g.stroke();
    // Blazing crimson-gold flame
    g.fillStyle = '#ef4444';
    g.beginPath();
    g.moveTo(cx - 6, cy - 22);
    g.quadraticCurveTo(cx - 2, cy - 37, cx, cy - 37);
    g.quadraticCurveTo(cx + 3, cy - 34, cx + 6, cy - 22);
    g.closePath();
    g.fill();
    g.fillStyle = '#fde047';
    g.beginPath();
    g.moveTo(cx - 3, cy - 22);
    g.quadraticCurveTo(cx, cy - 33, cx + 3, cy - 22);
    g.closePath();
    g.fill();
    addCanvasTex(scene, 'prop_brazier', c);
  }

  // 9. Procedural NPC: Xa Phu Dịch Chuyển (80x88, anchor (0.5, 0.94))
  {
    const [c, g] = makeCanvas(80, 88);
    const cx = 40;
    const cy = 82;
    g.save();
    g.translate(cx, cy);
    const robeG = g.createLinearGradient(-14, -56, 14, 2);
    robeG.addColorStop(0, '#1e3a8a');
    robeG.addColorStop(1, '#0f172a');
    g.fillStyle = robeG;
    g.beginPath();
    g.moveTo(-16, 2);
    g.lineTo(-11, -44);
    g.lineTo(11, -44);
    g.lineTo(16, 2);
    g.closePath();
    g.fill();
    g.strokeStyle = '#38bdf8';
    g.lineWidth = 1.4;
    g.stroke();
    g.fillStyle = '#eab308';
    g.fillRect(-11, -26, 22, 5);
    g.fillStyle = '#f3cba5';
    g.beginPath();
    g.arc(0, -52, 8.2, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#b45309';
    g.beginPath();
    g.moveTo(-20, -54);
    g.lineTo(0, -69);
    g.lineTo(20, -54);
    g.closePath();
    g.fill();
    g.strokeStyle = '#fde68a';
    g.lineWidth = 1.2;
    g.stroke();
    g.strokeStyle = '#78350f';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(16, 2);
    g.lineTo(18, -72);
    g.stroke();
    g.fillStyle = '#0284c7';
    g.fillRect(18, -68, 16, 22);
    g.strokeStyle = '#bae6fd';
    g.lineWidth = 1;
    g.strokeRect(18, -68, 16, 22);
    g.fillStyle = '#e0f2fe';
    g.font = 'bold 9px "Segoe UI", sans-serif';
    g.textAlign = 'center';
    g.fillText('DỊCH', 26, -54);
    g.restore();
    addCanvasTex(scene, 'npc_xaphu', c);
  }

  // 10. Procedural NPC: Lý Trưởng Lão (64x84, anchor (0.5, 0.94))
  {
    const [c, g] = makeCanvas(64, 84);
    const cx = 32;
    const cy = 79;
    g.save();
    g.translate(cx, cy);
    const elderG = g.createLinearGradient(-15, -58, 15, 2);
    elderG.addColorStop(0, '#991b1b');
    elderG.addColorStop(1, '#450a0a');
    g.fillStyle = elderG;
    g.beginPath();
    g.moveTo(-17, 2);
    g.lineTo(-12, -46);
    g.lineTo(12, -46);
    g.lineTo(17, 2);
    g.closePath();
    g.fill();
    g.strokeStyle = '#f59e0b';
    g.lineWidth = 1.5;
    g.stroke();
    g.fillStyle = '#f59e0b';
    g.fillRect(-3, -44, 6, 44);
    g.fillStyle = '#f3cba5';
    g.beginPath();
    g.arc(0, -55, 8.5, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#e2e8f0';
    g.beginPath();
    g.arc(0, -64, 4.5, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#f8fafc';
    g.beginPath();
    g.moveTo(-5, -49);
    g.lineTo(0, -34);
    g.lineTo(5, -49);
    g.closePath();
    g.fill();
    g.fillStyle = '#fde047';
    g.fillRect(10, -40, 12, 16);
    g.strokeStyle = '#b45309';
    g.lineWidth = 1.2;
    g.strokeRect(10, -40, 12, 16);
    g.restore();
    addCanvasTex(scene, 'npc_story_elder', c);
  }

  // 11. VLTK 2 distinct biome ground tiles & 15 scenic landmarks/props
  bakeVltk2BiomeTextures(scene);
}

function registerSpriteSlot(scene: Phaser.Scene, key: string, slot: SpriteSlot): boolean {
  if (scene.textures.exists(key)) return true;
  if (!slot || !slot.ready || !slot.canvas) return false;
  if (slot.canvas instanceof HTMLImageElement) {
    scene.textures.addImage(key, slot.canvas);
  } else {
    scene.textures.addCanvas(key, slot.canvas);
  }
  return true;
}

/**
 * Lazily uploads decoded WebP images & pre-feathered ground patches into Phaser's WebGL
 * TextureManager without double-downloading any files.
 */
export function syncRuntimeTexturesToPhaser(scene: Phaser.Scene, sync: TextureSyncState): void {
  // Ground seamless tiles
  for (const k of ['grass', 'volcanic', 'tangkiem'] as const) {
    const texKey = `tile_${k}`;
    if (!scene.textures.exists(texKey) && groundTex[k]?.ready && groundTex[k].tileCanvas) {
      scene.textures.addCanvas(texKey, groundTex[k].tileCanvas);
    }
  }

  // Dynamic Town & Boss feathered region patches (re-upload when switchMap rebuilds them)
  if (groundTex.town?.ready && groundTex.town.patchCanvas && groundTex.town.patchCanvas !== sync.townPatchRef) {
    sync.townPatchRef = groundTex.town.patchCanvas;
    addCanvasTex(scene, 'patch_town', groundTex.town.patchCanvas);
  }
  if (groundTex.boss?.ready && groundTex.boss.patchCanvas && groundTex.boss.patchCanvas !== sync.bossPatchRef) {
    sync.bossPatchRef = groundTex.boss.patchCanvas;
    addCanvasTex(scene, 'patch_boss', groundTex.boss.patchCanvas);
  }

  // Hero poses
  registerSpriteSlot(scene, 'hero_idle', heroPoses.idle);
  registerSpriteSlot(scene, 'hero_runFrontA', heroPoses.runFrontA);
  registerSpriteSlot(scene, 'hero_runFrontB', heroPoses.runFrontB);
  registerSpriteSlot(scene, 'hero_runBackA', heroPoses.runBackA);
  registerSpriteSlot(scene, 'hero_runBackB', heroPoses.runBackB);
  registerSpriteSlot(scene, 'hero_castFront', heroPoses.castFront);
  registerSpriteSlot(scene, 'hero_castBack', heroPoses.castBack);
  registerSpriteSlot(scene, 'hero_mountFront', heroPoses.mountFront);
  registerSpriteSlot(scene, 'hero_mountBack', heroPoses.mountBack);

  // Boss & Monster sprites
  registerSpriteSlot(scene, 'boss_idle', bossPoses.idle);
  registerSpriteSlot(scene, 'boss_run', bossPoses.run);
  registerSpriteSlot(scene, 'boss_slam', bossPoses.slam);
  registerSpriteSlot(scene, 'entity_tree', entitySprites.tree);
  registerSpriteSlot(scene, 'entity_palace', entitySprites.palace);
  registerSpriteSlot(scene, 'entity_boar', entitySprites.boar);
  registerSpriteSlot(scene, 'entity_bandit', entitySprites.bandit);
  registerSpriteSlot(scene, 'entity_assassin', entitySprites.assassin);
  registerSpriteSlot(scene, 'entity_flameWolf', entitySprites.flameWolf);
  registerSpriteSlot(scene, 'entity_moltenGuard', entitySprites.moltenGuard);
  registerSpriteSlot(scene, 'entity_flameEmperor', entitySprites.flameEmperor);

  // NPCs & town stations
  registerSpriteSlot(scene, 'npc_blacksmith', npcSprites.blacksmith);
  registerSpriteSlot(scene, 'npc_apothecary', npcSprites.apothecary);
  registerSpriteSlot(scene, 'npc_xaphu_art', npcSprites.xaphu);
  registerSpriteSlot(scene, 'npc_story_elder_art', npcSprites.storyElder);
  registerSpriteSlot(scene, 'npc_sectMaster', npcSprites.sectMaster);
  registerSpriteSlot(scene, 'npc_warehouse', npcSprites.warehouse);
  registerSpriteSlot(scene, 'npc_innkeeper', npcSprites.innkeeper);
  registerSpriteSlot(scene, 'npc_arenaMaster', npcSprites.arenaMaster);
  registerSpriteSlot(scene, 'npc_forgeStation', npcSprites.forgeStation);
  registerSpriteSlot(scene, 'npc_apothecaryStall', npcSprites.apothecaryStall);

  // VFX sprite
  registerSpriteSlot(scene, 'vfx_spamDragons', vfxSprites.spamDragons);

  // Sliced equipment & potion icons (for ground loot GPU quads)
  for (const [iconKey, img] of Object.entries(ICON_ART_CANVASES)) {
    const texKey = `icon_${iconKey}`;
    if (!scene.textures.exists(texKey) && img) {
      if (img instanceof HTMLImageElement && img.complete && img.naturalWidth > 0) {
        scene.textures.addImage(texKey, img);
      } else if (img instanceof HTMLCanvasElement) {
        scene.textures.addCanvas(texKey, img);
      }
    }
  }
}
