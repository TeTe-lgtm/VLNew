import Phaser from 'phaser';
import { HALF_H, HALF_W, MAP_SIZE } from '../shared/constants';
import { clamp, dist, isoToScreen } from '../shared/isoMath';
import { RARITY_META } from '../shared/items';
import {
  bossPoses,
  camera,
  clickIndicators,
  entitySprites,
  getCampCenter,
  getCurrentMapDef,
  getTownCenter,
  groundLoots,
  groundTex,
  heroPoses,
  ICON_ART_CANVASES,
  monsters,
  npcs,
  npcSprites,
  particles,
  projectiles,
  props,
  resizeCanvas,
  shockwaves,
  state,
  vfxEffects,
  vfxSprites,
  viewport,
  worldState,
} from '../engine/runtime';
import { isOnScreen, updateCamera, updateGame } from '../engine/updateLoop';
import { SpriteSlot } from './assetManager';
import { bakeProceduralPhaserTextures, syncRuntimeTexturesToPhaser, TextureSyncState } from './phaserTextures';

// Hardware WebGL hex tint table (replaces CPU ctx.filter completely)
const GPU_TINTS: Record<string, number> = {
  hitFlash: 0xff8a70,
  telegraph: 0xff9966,
  slow: 0x7dd3fc,
  burn: 0xfb923c,
  gold: 0xfde68a,
  crimson: 0xfca5a5,
  violet: 0xd8b4fe,
  obsidian: 0x94a3b8,
  frost: 0xbae6fd,
  hellfire: 0xf87171,
  runGhost: 0x38bdf8,
  castGhost: 0xfb923c,
  castBright: 0xfff7d6,
};

const cssColorCache = new Map<string, number>();
const v2 = (x: number, y: number): Phaser.Math.Vector2 => new Phaser.Math.Vector2(x, y);

function cssToHex(color: string | undefined, fallback = 0xffffff): number {
  if (!color) return fallback;
  const cached = cssColorCache.get(color);
  if (cached !== undefined) return cached;
  let val = fallback;
  if (color.startsWith('#')) {
    const raw = color.slice(1);
    if (raw.length === 3) {
      val = parseInt(
        raw[0] + raw[0] + raw[1] + raw[1] + raw[2] + raw[2],
        16
      );
    } else if (raw.length >= 6) {
      val = parseInt(raw.slice(0, 6), 16);
    }
  } else if (color.startsWith('rgb')) {
    const m = color.match(/(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
    if (m) {
      val = ((Number(m[1]) & 255) << 16) | ((Number(m[2]) & 255) << 8) | (Number(m[3]) & 255);
    }
  }
  if (Number.isNaN(val)) val = fallback;
  cssColorCache.set(color, val);
  return val;
}

class ImagePool {
  private items: Phaser.GameObjects.Image[] = [];
  private cursor = 0;

  constructor(
    private scene: Phaser.Scene,
    private defaultTex: string,
    private defaultBlend: number = Phaser.BlendModes.NORMAL
  ) {}

  beginFrame(): void {
    this.cursor = 0;
  }

  acquire(texKey = this.defaultTex): Phaser.GameObjects.Image {
    let img: Phaser.GameObjects.Image;
    if (this.cursor < this.items.length) {
      img = this.items[this.cursor];
      if (img.texture.key !== texKey) {
        img.setTexture(texKey);
      }
      img.setVisible(true);
    } else {
      img = this.scene.add.image(0, 0, texKey);
      img.setBlendMode(this.defaultBlend);
      this.items.push(img);
    }
    this.cursor++;
    img.clearTint();
    img.setTintMode(Phaser.TintModes.MULTIPLY);
    img.setAlpha(1);
    img.setRotation(0);
    img.setFlip(false, false);
    img.setOrigin(0.5, 0.5);
    img.setScale(1, 1);
    img.setBlendMode(this.defaultBlend);
    return img;
  }

  endFrame(): number {
    const used = this.cursor;
    for (let i = this.cursor; i < this.items.length; i++) {
      if (this.items[i].visible) {
        this.items[i].setVisible(false);
      }
    }
    return used;
  }
}

export interface PhaserEngineCallbacks {
  renderOverlay: (timeSec: number) => void;
  updateHudAndMinimap: () => void;
}

let engineCallbacks: PhaserEngineCallbacks = {
  renderOverlay: () => {},
  updateHudAndMinimap: () => {},
};

class WorldScene extends Phaser.Scene {
  private groundTile!: Phaser.GameObjects.TileSprite;
  private biomeOverlay!: Phaser.GameObjects.Rectangle;
  private staticMapGfx!: Phaser.GameObjects.Graphics;
  private townPatchImg!: Phaser.GameObjects.Image;
  private bossPatchImg!: Phaser.GameObjects.Image;
  private groundFxGfx!: Phaser.GameObjects.Graphics;
  private combatFxGfx!: Phaser.GameObjects.Graphics;

  private shadowPool!: ImagePool;
  private spritePool!: ImagePool;
  private glowPool!: ImagePool;
  private beamPool!: ImagePool;
  private particlePool!: ImagePool;

  private texSync: TextureSyncState = {
    townPatchRef: null,
    bossPatchRef: null,
  };
  private lastMapId = '';
  private hudTick = 0;

  constructor() {
    super('VLNewWorldScene');
  }

  create(): void {
    bakeProceduralPhaserTextures(this);

    const w = this.scale.width || viewport.viewW;
    const h = this.scale.height || viewport.viewH;

    // 1. Seamless GPU-tiled ground locked to camera scroll
    this.groundTile = this.add.tileSprite(0, 0, w, h, 'fx_soft_shadow');
    this.groundTile.setOrigin(0, 0).setScrollFactor(0).setDepth(0).setVisible(false);

    // 2. Biome atmosphere color tint rectangle (for Huyết Ngục / Băng Phong / Thiên Ma)
    this.biomeOverlay = this.add.rectangle(0, 0, w, h, 0x000000, 0);
    this.biomeOverlay.setOrigin(0, 0).setScrollFactor(0).setDepth(5);

    // 3. Static map boundary shade & feathered dirt paths (redrawn ONLY on map switch)
    this.staticMapGfx = this.add.graphics().setDepth(12);

    // 4. Town & Boss feathered stone patches
    this.townPatchImg = this.add.image(0, 0, 'fx_soft_shadow').setDepth(20).setVisible(false);
    this.bossPatchImg = this.add.image(0, 0, 'fx_soft_shadow').setDepth(20).setVisible(false);

    // 5. Dynamic ground FX (click rings, boss telegraph, shockwaves, aura rings, ash, lotus, rune)
    this.groundFxGfx = this.add.graphics().setDepth(35);

    // 6. Dynamic combat FX (slashes, shields, fire ribbons, dragon coils, boss cleave)
    this.combatFxGfx = this.add.graphics().setDepth(24500);

    // 7. Pooled GPU Sprite Batches
    this.shadowPool = new ImagePool(this, 'fx_soft_shadow', Phaser.BlendModes.NORMAL);
    this.spritePool = new ImagePool(this, 'fx_soft_shadow', Phaser.BlendModes.NORMAL);
    this.glowPool = new ImagePool(this, 'fx_glow_orb', Phaser.BlendModes.ADD);
    this.beamPool = new ImagePool(this, 'fx_light_beam', Phaser.BlendModes.ADD);
    this.particlePool = new ImagePool(this, 'fx_glow_orb', Phaser.BlendModes.ADD);

    this.scale.on('resize', (gameSize: Phaser.Structs.Size) => {
      const rw = Math.max(1, Math.floor(gameSize.width));
      const rh = Math.max(1, Math.floor(gameSize.height));
      this.groundTile.setSize(rw, rh);
      this.biomeOverlay.setSize(rw, rh);
      resizeCanvas();
    });

    this.cameras.main.setBackgroundColor(getCurrentMapDef().baseBg || '#2d4426');
    this.rebuildStaticMapGraphics();
  }

  private rebuildStaticMapGraphics(): void {
    const mapId = worldState.activeMapId;
    this.lastMapId = mapId;
    const md = getCurrentMapDef();
    this.cameras.main.setBackgroundColor(md.baseBg || '#2d4426');

    // Subtle biome atmospheric overlay (dedicated tiles now carry primary ground palette)
    if (mapId === 'huyet_nguc') {
      this.biomeOverlay.setFillStyle(0x2a0a30, 0.14);
    } else if (mapId === 'bang_phong') {
      this.biomeOverlay.setFillStyle(0xbae6fd, 0.08);
    } else if (mapId === 'thien_ma') {
      this.biomeOverlay.setFillStyle(0x5c0c0a, 0.16);
    } else if (mapId === 'tang_kiem') {
      this.biomeOverlay.setFillStyle(0x7c2d12, 0.08);
    } else {
      this.biomeOverlay.setFillStyle(0x000000, 0);
    }

    const g = this.staticMapGfx;
    g.clear();

    // Subtle border shade outside 60x60 playable diamond (4 large outer quads)
    const c0 = isoToScreen(0, 0);
    const c1 = isoToScreen(MAP_SIZE, 0);
    const c2 = isoToScreen(MAP_SIZE, MAP_SIZE);
    const c3 = isoToScreen(0, MAP_SIZE);
    const pad = 2600;
    const shadeColor =
      mapId === 'thien_ma'
        ? 0x260606
        : mapId === 'bang_phong'
          ? 0x1e3a5f
          : mapId === 'huyet_nguc'
            ? 0x1a0824
            : mapId === 'xich_diem'
              ? 0x260e0a
              : mapId === 'tang_kiem'
                ? 0x1c1410
                : 0x142012;
    const shadeAlpha = mapId === 'thien_ma' ? 0.56 : mapId === 'moc_khe' ? 0.36 : 0.44;
    g.fillStyle(shadeColor, shadeAlpha);
    // Top-right outer strip (along c0 -> c1)
    g.fillPoints([v2(c0.x, c0.y), v2(c1.x, c1.y), v2(c1.x + pad, c1.y - pad * 0.5), v2(c0.x, c0.y - pad)], true);
    // Bottom-right outer strip (along c1 -> c2)
    g.fillPoints(
      [v2(c1.x, c1.y), v2(c2.x, c2.y), v2(c2.x + pad, c2.y + pad * 0.5), v2(c1.x + pad, c1.y - pad * 0.5)],
      true
    );
    // Bottom-left outer strip (along c2 -> c3)
    g.fillPoints(
      [v2(c2.x, c2.y), v2(c3.x, c3.y), v2(c3.x - pad, c3.y + pad * 0.5), v2(c2.x + pad, c2.y + pad * 0.5)],
      true
    );
    // Top-left outer strip (along c3 -> c0)
    g.fillPoints([v2(c3.x, c3.y), v2(c0.x, c0.y), v2(c0.x, c0.y - pad), v2(c3.x - pad, c3.y + pad * 0.5)], true);

    // Feathered winding roads (or grand imperial cross-avenues for Thiên Đô Thành!)
    if (md.isCity) {
      const nPt = isoToScreen(30, 10);
      const sPt = isoToScreen(30, 50);
      const wPt = isoToScreen(10, 30);
      const ePt = isoToScreen(54, 30);
      const cPt = isoToScreen(30, 30);

      // Broad imperial sandstone avenues with crimson-gold ceremonial carpets
      g.lineStyle(96, 0x786752, 0.28);
      g.lineBetween(nPt.x, nPt.y, sPt.x, sPt.y);
      g.lineBetween(wPt.x, wPt.y, ePt.x, ePt.y);

      g.lineStyle(58, 0xb8a37e, 0.34);
      g.lineBetween(nPt.x, nPt.y, sPt.x, sPt.y);
      g.lineBetween(wPt.x, wPt.y, ePt.x, ePt.y);

      // Imperial red-gold carpet runner leading from South Gate to Imperial Palace
      const palPt = isoToScreen(29.5, 22);
      const gatePt = isoToScreen(30, 42);
      g.lineStyle(22, 0x991b1b, 0.44);
      g.lineBetween(palPt.x, palPt.y, gatePt.x, gatePt.y);
      g.lineStyle(2, 0xfacc15, 0.55);
      g.lineBetween(palPt.x, palPt.y, gatePt.x, gatePt.y);

      // Grand Imperial Square circular ceremonial plaza at (30, 30)
      g.fillStyle(0xc9b48d, 0.32);
      g.fillEllipse(cPt.x, cPt.y, 440, 220);
      g.lineStyle(3, 0xd97706, 0.48);
      g.strokeEllipse(cPt.x, cPt.y, 420, 210);
      g.lineStyle(1.6, 0xfde047, 0.42);
      g.strokeEllipse(cPt.x, cPt.y, 260, 130);
      return;
    }

    const routes = [
      [
        [md.townCenter.wx, md.townCenter.wy],
        [23.5, 43.2],
        [26.2, 38],
        [28.2, 34],
        [30, 30],
        [33.5, 25],
        [37, 20],
        [40.5, 15.5],
        [md.campCenter.wx, md.campCenter.wy],
      ],
      [
        [30, 30],
        [22.5, 29.6],
        [15, 29],
      ],
      [
        [30, 30],
        [36, 33.6],
        [42, 37],
      ],
    ];
    const roadPalette: Record<string, [number, number, number]> = {
      moc_khe: [0x8a663a, 0x946f41, 0xa6814f],
      xich_diem: [0x4b2a1e, 0x5c3322, 0x733e28],
      tang_kiem: [0x9c8258, 0xb09362, 0xc7a872],
      huyet_nguc: [0x4c2459, 0x5c2b6b, 0x703482],
      bang_phong: [0x7aa4c4, 0x94bddb, 0xb6d6ed],
      thien_ma: [0x5c1816, 0x731d19, 0x8a241d],
    };
    const [cOuter, cMid, cInner] = roadPalette[mapId] || roadPalette.moc_khe;
    const passes = [
      { wMain: 84, wSub: 60, color: cOuter, alpha: 0.16 },
      { wMain: 56, wSub: 40, color: cMid, alpha: 0.24 },
      { wMain: 32, wSub: 22, color: cInner, alpha: 0.22 },
    ];
    for (const pass of passes) {
      routes.forEach((pts, rIdx) => {
        g.lineStyle(rIdx === 0 ? pass.wMain : pass.wSub, pass.color, pass.alpha);
        g.beginPath();
        for (let i = 0; i < pts.length; i++) {
          const p = isoToScreen(pts[i][0], pts[i][1]);
          if (i === 0) g.moveTo(p.x, p.y);
          else g.lineTo(p.x, p.y);
        }
        g.strokePath();
      });
    }

    // Crossroad plaza blend at (30, 30)
    const cp = isoToScreen(30, 30);
    g.fillStyle(cMid, 0.24);
    g.fillEllipse(cp.x, cp.y, 240, 120);
    g.fillStyle(cInner, 0.2);
    g.fillEllipse(cp.x, cp.y, 150, 75);
  }

  private drawShadow(x: number, y: number, rx: number, ry: number, alpha = 0.44): void {
    const sh = this.shadowPool.acquire('fx_soft_shadow');
    sh.setPosition(x, y);
    sh.setDisplaySize(rx * 2, ry * 2);
    sh.setAlpha(alpha);
    sh.setDepth(50);
  }

  private drawGlow(
    x: number,
    y: number,
    rx: number,
    ry: number,
    colorHex: number,
    alpha: number,
    depth: number
  ): void {
    const gl = this.glowPool.acquire('fx_glow_orb');
    gl.setPosition(x, y);
    gl.setDisplaySize(rx * 2, ry * 2);
    gl.setTint(colorHex);
    gl.setAlpha(clamp(alpha, 0, 1));
    gl.setDepth(depth);
  }

  private drawBeam(
    x: number,
    y: number,
    w: number,
    h: number,
    colorHex: number,
    alpha: number,
    depth: number
  ): void {
    const bm = this.beamPool.acquire('fx_light_beam');
    bm.setOrigin(0.5, 1);
    bm.setPosition(x, y);
    bm.setDisplaySize(w, h);
    bm.setTint(colorHex);
    bm.setAlpha(clamp(alpha, 0, 1));
    bm.setDepth(depth);
  }

  private drawDashedEllipse(
    g: Phaser.GameObjects.Graphics,
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    rot: number,
    segments: number,
    dashRatio: number,
    lineWidth: number,
    color: number,
    alpha: number
  ): void {
    g.lineStyle(lineWidth, color, alpha);
    const step = (Math.PI * 2) / segments;
    for (let i = 0; i < segments; i++) {
      const a0 = rot + i * step;
      const a1 = a0 + step * dashRatio;
      const sub = 3;
      g.beginPath();
      for (let s = 0; s <= sub; s++) {
        const a = a0 + ((a1 - a0) * s) / sub;
        const px = cx + Math.cos(a) * rx;
        const py = cy + Math.sin(a) * ry;
        if (s === 0) g.moveTo(px, py);
        else g.lineTo(px, py);
      }
      g.strokePath();
    }
  }

  private placeSpriteFromSlot(
    texKey: string,
    slot: SpriteSlot,
    x: number,
    y: number,
    targetH: number,
    depth: number,
    opts: {
      flipX?: boolean;
      scaleX?: number;
      scaleY?: number;
      rotation?: number;
      alpha?: number;
      tintKey?: string | null;
      tintFill?: boolean;
      blendMode?: number;
    } = {}
  ): Phaser.GameObjects.Image | null {
    if (!this.textures.exists(texKey) || !slot.ready) return null;
    const aspect = slot.cropW / Math.max(1, slot.cropH);
    const targetW = targetH * aspect;
    const sp = this.spritePool.acquire(texKey);
    const originX = opts.flipX ? 1 - slot.footAnchorX : slot.footAnchorX;
    const originY = slot.footRatioY || 0.98;
    sp.setOrigin(originX, originY);
    sp.setPosition(x, y);
    sp.setDisplaySize(targetW * Math.abs(opts.scaleX ?? 1), targetH * Math.abs(opts.scaleY ?? 1));
    sp.setFlipX(!!opts.flipX);
    if (opts.rotation) sp.setRotation(opts.rotation);
    if (opts.alpha !== undefined) sp.setAlpha(opts.alpha);
    if (opts.blendMode !== undefined) sp.setBlendMode(opts.blendMode);
    sp.setDepth(depth);

    if (opts.tintKey && GPU_TINTS[opts.tintKey] !== undefined) {
      if (opts.tintFill) {
        sp.setTint(GPU_TINTS[opts.tintKey]).setTintMode(Phaser.TintModes.FILL);
      } else {
        sp.setTint(GPU_TINTS[opts.tintKey]);
      }
    }
    return sp;
  }

  update(timeMs: number, deltaMs: number): void {
    const dt = Math.min(0.05, Math.max(0.001, deltaMs / 1000));
    const time = timeMs / 1000;

    // 1. Headless Game Simulation & Smooth Camera
    updateGame(dt);
    updateCamera(dt);

    // 2. Sync Decoded WebP Assets to GPU Textures
    syncRuntimeTexturesToPhaser(this, this.texSync);

    if (this.lastMapId !== worldState.activeMapId) {
      this.rebuildStaticMapGraphics();
    }

    // 3. Align Phaser Camera 1:1 with engine camera (exact match with worldToCanvas)
    const scrollX = camera.x - viewport.viewW * 0.5 - camera.shakeX;
    const scrollY = camera.y - viewport.viewH * 0.5 - camera.shakeY;
    this.cameras.main.setScroll(scrollX, scrollY);

    // 4. Update Seamless Ground TileSprite (Dedicated Texture per Biome + Imperial City!)
    const mapId = worldState.activeMapId;
    const isCityMap = !!getCurrentMapDef().isCity;
    const preferredTile: Record<string, string> = {
      thien_do: 'tile_city',
      moc_khe: 'tile_grass',
      xich_diem: 'tile_volcanic',
      tang_kiem: 'tile_tangkiem',
      huyet_nguc: 'tile_huyet_nguc',
      bang_phong: 'tile_bang_phong',
      thien_ma: 'tile_thien_ma',
    };
    const desiredTile = preferredTile[mapId] || 'tile_grass';
    const activeTileKey = this.textures.exists(desiredTile) ? desiredTile : 'tile_grass';

    if (this.textures.exists(activeTileKey)) {
      if (this.groundTile.texture.key !== activeTileKey) {
        this.groundTile.setTexture(activeTileKey);
      }
      this.groundTile.setVisible(true);
      this.groundTile.tilePositionX = scrollX;
      this.groundTile.tilePositionY = scrollY;
    }

    // 5. Update Town & Boss Feathered Stone Patches with Biome Tint Harmony
    const townPatchTint: Record<string, number | null> = {
      thien_do: 0xffeccf,
      moc_khe: null,
      xich_diem: 0xd6b09a,
      tang_kiem: 0xffe8c2,
      huyet_nguc: 0xb08ec4,
      bang_phong: 0xd4efff,
      thien_ma: 0xc98989,
    };
    const bossPatchTint: Record<string, number | null> = {
      moc_khe: null,
      xich_diem: 0xffb38a,
      tang_kiem: 0xfde68a,
      huyet_nguc: 0xc084fc,
      bang_phong: 0x7dd3fc,
      thien_ma: 0xf87171,
    };

    if (this.textures.exists('patch_town')) {
      const tc = getTownCenter();
      const tp = isoToScreen(tc.wx, tc.wy);
      if (this.townPatchImg.texture.key !== 'patch_town') this.townPatchImg.setTexture('patch_town');
      const tt = townPatchTint[mapId];
      if (tt) this.townPatchImg.setTint(tt);
      else this.townPatchImg.clearTint();
      this.townPatchImg.setPosition(tp.x, tp.y).setVisible(true);
    } else {
      this.townPatchImg.setVisible(false);
    }

    if (!isCityMap && this.textures.exists('patch_boss')) {
      const cc = getCampCenter();
      const bp = isoToScreen(cc.wx, cc.wy);
      if (this.bossPatchImg.texture.key !== 'patch_boss') this.bossPatchImg.setTexture('patch_boss');
      const bt = bossPatchTint[mapId];
      if (bt) this.bossPatchImg.setTint(bt);
      else this.bossPatchImg.clearTint();
      this.bossPatchImg.setPosition(bp.x, bp.y).setVisible(true);
    } else {
      this.bossPatchImg.setVisible(false);
    }

    // 6. Begin Frame Pools & Dynamic Graphics
    this.shadowPool.beginFrame();
    this.spritePool.beginFrame();
    this.glowPool.beginFrame();
    this.beamPool.beginFrame();
    this.particlePool.beginFrame();

    const gfxGround = this.groundFxGfx;
    const gfxCombat = this.combatFxGfx;
    gfxGround.clear();
    gfxCombat.clear();

    // 7. Render Ground Indicators, Telegraphs, Shockwaves
    this.renderGroundEffects(gfxGround, time);

    // 8. Render Isometric Depth-Sorted World Entities
    this.renderProps(time);
    this.renderNpcs(gfxGround, time);
    this.renderGroundLoot(gfxGround, time);
    this.renderMonsters(gfxGround, gfxCombat, time);
    this.renderHero(gfxGround, gfxCombat, time);

    // 9. Render Combat Skill VFX, Projectiles, Particles & Ambient Biome Weather
    this.renderSkillVfx(gfxGround, gfxCombat, time);
    this.renderProjectiles(gfxCombat, time);
    this.renderParticles();
    this.renderBiomeWeather(time, scrollX, scrollY);

    // 10. Hide Unused Pool Tail Objects
    const shadowsDrawn = this.shadowPool.endFrame();
    const spritesDrawn = this.spritePool.endFrame();
    const glowsDrawn = this.glowPool.endFrame();
    this.beamPool.endFrame();
    const particlesDrawn = this.particlePool.endFrame();

    // 11. Render Crisp Lightweight Typography & HP Bar Overlay
    engineCallbacks.renderOverlay(time);

    // 12. Periodic HUD & Minimap refresh (~12.5 Hz)
    this.hudTick += dt;
    if (this.hudTick >= 0.08) {
      this.hudTick = 0;
      engineCallbacks.updateHudAndMinimap();
    }

    // 13. Expose live engine telemetry for QA & profiling
    const rendererName = this.game.renderer.type === Phaser.WEBGL ? 'WebGL' : 'Canvas';
    const fps = Math.round(this.game.loop.actualFps);
    (window as any).__VLNEW_ENGINE__ = {
      engine: `Phaser ${Phaser.VERSION}`,
      phaserVersion: Phaser.VERSION,
      renderer: rendererName,
      fps,
      mapId: worldState.activeMapId,
      spritesDrawn,
      shadowsDrawn,
      glowsDrawn,
      particlesDrawn,
    };
    if (this.hudTick === 0) {
      const rootEl = document.getElementById('phaser-root');
      if (rootEl) {
        rootEl.dataset.engine = `Phaser ${Phaser.VERSION}`;
        rootEl.dataset.renderer = rendererName;
        rootEl.dataset.fps = String(fps);
      }
    }
  }

  private renderGroundEffects(g: Phaser.GameObjects.Graphics, time: number): void {
    // Click-to-move destination indicators
    for (const ci of clickIndicators) {
      if (!isOnScreen(ci.wx, ci.wy, 80, 80)) continue;
      const p = isoToScreen(ci.wx, ci.wy);
      const prog = 1 - ci.life / ci.maxLife;
      const alpha = (1 - prog) * 0.92;
      const rOuter = 20 * (1 - prog * 0.55);
      const rInner = 11 * (1 - prog * 0.72);
      g.lineStyle(2, 0xfde047, alpha);
      g.strokeEllipse(p.x, p.y, rOuter * 2, rOuter);
      g.lineStyle(1.6, 0x6ee7b7, alpha * 0.9);
      g.beginPath();
      g.moveTo(p.x, p.y - rInner * 0.5);
      g.lineTo(p.x + rInner, p.y);
      g.lineTo(p.x, p.y + rInner * 0.5);
      g.lineTo(p.x - rInner, p.y);
      g.closePath();
      g.strokePath();
    }

    // Boss 0.70s crimson fan telegraph cone
    for (const mob of monsters) {
      if (!mob.isBoss || !mob.alive || (mob.telegraphTimer || 0) <= 0) continue;
      const origin = isoToScreen(mob.wx, mob.wy);
      const prog = clamp(1 - mob.telegraphTimer / Math.max(0.1, mob.telegraphMax || 0.7), 0, 1);
      const halfAngle = 0.84;
      const radius = mob.telegraphRadius || 2.65;
      const baseAng = mob.telegraphAngle || mob.facing || 0;
      const pulse = 0.75 + Math.sin(time * 24) * 0.25;

      const buildFan = (radMult: number): Phaser.Math.Vector2[] => {
        const pts: Phaser.Math.Vector2[] = [v2(origin.x, origin.y)];
        const steps = 16;
        for (let i = 0; i <= steps; i++) {
          const a = baseAng - halfAngle + (halfAngle * 2 * i) / steps;
          const pt = isoToScreen(mob.wx + Math.cos(a) * radius * radMult, mob.wy + Math.sin(a) * radius * radMult);
          pts.push(v2(pt.x, pt.y));
        }
        return pts;
      };

      const outerPts = buildFan(1);
      g.fillStyle(0xdc2626, 0.22 + pulse * 0.1);
      g.fillPoints(outerPts, true);
      g.lineStyle(2.4, 0xfca5a5, 0.72 + pulse * 0.25);
      g.strokePoints(outerPts, true);

      const innerPts = buildFan(Math.max(0.08, prog));
      g.fillStyle(0xef4444, 0.25 + prog * 0.28);
      g.fillPoints(innerPts, true);
    }

    // Shockwaves
    for (const sw of shockwaves) {
      if (!isOnScreen(sw.wx, sw.wy, 180, 140)) continue;
      const p = isoToScreen(sw.wx, sw.wy);
      const alpha = clamp(sw.life / Math.max(0.05, sw.maxLife), 0, 1) * 0.88;
      g.lineStyle(3.5, cssToHex(sw.color, 0xfde047), alpha);
      g.strokeEllipse(p.x, p.y, sw.radius * HALF_W * 2, sw.radius * HALF_H * 2);
    }
  }

  private renderProps(time: number): void {
    const h = state.hero;
    for (const pr of props) {
      if (!isOnScreen(pr.wx, pr.wy, 180, 230)) continue;
      const p = isoToScreen(pr.wx, pr.wy);
      const depth = 1000 + (pr.wx + pr.wy) * 10;

      if (pr.kind === 'tree') {
        const s = pr.scale || 1;
        const heroBehind =
          h.wx + h.wy < pr.wx + pr.wy &&
          Math.abs(h.wx - h.wy - (pr.wx - pr.wy)) < 2.3 &&
          dist(h.wx, h.wy, pr.wx, pr.wy) < 3.2;
        const alpha = heroBehind ? 0.48 : 1;
        this.drawShadow(p.x + 8 * s, p.y + 4 * s, 48 * s, 22 * s, 0.44 * alpha);
        this.drawShadow(p.x, p.y + 2 * s, 21 * s, 9.5 * s, 0.54 * alpha);

        const sp = entitySprites.tree;
        if (sp && sp.ready && this.textures.exists('entity_tree')) {
          const swayRot = Math.sin(time * 1.35 + pr.phase) * 0.022;
          this.placeSpriteFromSlot('entity_tree', sp, p.x, p.y + 11 * s, 148 * s, depth, {
            flipX: pr.phase % 2 > 1,
            rotation: swayRot,
            alpha,
          });
        }
      } else if (pr.kind === 'palace') {
        this.drawShadow(p.x, p.y + 12, 165, 72, 0.48);
        const sp = entitySprites.palace;
        if (sp && sp.ready && this.textures.exists('entity_palace')) {
          this.placeSpriteFromSlot('entity_palace', sp, p.x, p.y + 24, 285, depth);
          const lPulse = 0.86 + Math.sin(time * 4.2) * 0.14;
          this.drawGlow(p.x - 118, p.y - 134, 24 * lPulse, 24 * lPulse, 0xfb923c, 0.56, depth + 1);
          this.drawGlow(p.x + 28, p.y - 94, 24 * lPulse, 24 * lPulse, 0xfde047, 0.56, depth + 1);
          this.drawGlow(p.x + 124, p.y - 134, 24 * lPulse, 24 * lPulse, 0xfb923c, 0.56, depth + 1);
        }
      } else if (pr.kind === 'arenaPlatform') {
        const img = this.spritePool.acquire('prop_arena_platform');
        img.setOrigin(0.5, 0.55).setPosition(p.x, p.y).setDepth(32);
      } else if (pr.kind === 'peachTree' || pr.kind === 'mapleTree' || pr.kind === 'snowPine' || pr.kind === 'deadTree') {
        const s = pr.scale || 1;
        const heroBehind =
          h.wx + h.wy < pr.wx + pr.wy &&
          Math.abs(h.wx - h.wy - (pr.wx - pr.wy)) < 2.3 &&
          dist(h.wx, h.wy, pr.wx, pr.wy) < 3.2;
        const alpha = heroBehind ? 0.48 : 1;
        this.drawShadow(p.x + 6 * s, p.y + 4 * s, 40 * s, 19 * s, 0.42 * alpha);
        const texKey =
          pr.kind === 'peachTree'
            ? 'prop_peach_tree'
            : pr.kind === 'mapleTree'
              ? 'prop_maple_tree'
              : pr.kind === 'snowPine'
                ? 'prop_snow_pine'
                : 'prop_dead_tree';
        const img = this.spritePool.acquire(texKey);
        const swayRot = pr.kind === 'deadTree' ? 0 : Math.sin(time * 1.3 + (pr.phase || 0)) * 0.024;
        img
          .setOrigin(0.5, 0.94)
          .setPosition(p.x, p.y + 8 * s)
          .setScale(s)
          .setFlipX((pr.phase || 0) % 2 > 1)
          .setRotation(swayRot)
          .setAlpha(alpha)
          .setDepth(depth);
      } else if (pr.kind === 'iceCrystal' || pr.kind === 'soulCrystal') {
        const s = pr.scale || 1;
        const pulse = 0.72 + Math.sin(time * 3.4 + (pr.phase || 0)) * 0.28;
        this.drawShadow(p.x + 2 * s, p.y + 3 * s, 26 * s, 12 * s, 0.44);
        const isIce = pr.kind === 'iceCrystal';
        const img = this.spritePool.acquire(isIce ? 'prop_ice_crystal' : 'prop_soul_crystal');
        img.setOrigin(0.5, 0.9).setPosition(p.x, p.y + 4 * s).setScale(s).setDepth(depth);
        this.drawGlow(
          p.x,
          p.y - 28 * s,
          34 * s * pulse,
          34 * s * pulse,
          isIce ? 0x38bdf8 : 0xc084fc,
          0.34 * pulse,
          depth + 1
        );
      } else if (pr.kind === 'swordPillar' || pr.kind === 'iceSword' || pr.kind === 'demonObelisk') {
        const s = pr.scale || 1;
        const pulse = 0.74 + Math.sin(time * 4.2 + (pr.phase || 0)) * 0.26;
        this.drawShadow(p.x + 3 * s, p.y + 3 * s, 26 * s, 12 * s, 0.48);
        const texKey =
          pr.kind === 'swordPillar'
            ? 'prop_sword_pillar'
            : pr.kind === 'iceSword'
              ? 'prop_ice_sword'
              : 'prop_demon_obelisk';
        const glowCol =
          pr.kind === 'swordPillar' ? 0xfacc15 : pr.kind === 'iceSword' ? 0x7dd3fc : 0xef4444;
        const img = this.spritePool.acquire(texKey);
        img.setOrigin(0.5, 0.92).setPosition(p.x, p.y + 4 * s).setScale(s).setDepth(depth);
        this.drawGlow(p.x, p.y - 54 * s, 32 * s * pulse, 44 * s * pulse, glowCol, 0.36 * pulse, depth + 1);
      } else if (pr.kind === 'paifang') {
        this.drawShadow(p.x, p.y + 4, 62, 22, 0.46);
        const img = this.spritePool.acquire('prop_paifang');
        img.setOrigin(0.5, 0.92).setPosition(p.x, p.y + 6).setDepth(depth);
        this.drawGlow(p.x, p.y - 78, 34, 18, 0xfde047, 0.26, depth + 1);
      } else if (pr.kind === 'pond' || pr.kind === 'lavaPool' || pr.kind === 'bloodPool') {
        const texKey =
          pr.kind === 'pond' ? 'prop_pond' : pr.kind === 'lavaPool' ? 'prop_lava_pool' : 'prop_blood_pool';
        const img = this.spritePool.acquire(texKey);
        img.setOrigin(0.5, 0.5).setPosition(p.x, p.y).setDepth(28);
        if (pr.kind === 'lavaPool') {
          const pulse = 0.8 + Math.sin(time * 4.5 + pr.wx) * 0.2;
          this.drawGlow(p.x, p.y, 76 * pulse, 40 * pulse, 0xf97316, 0.42 * pulse, 30);
        } else if (pr.kind === 'bloodPool') {
          const pulse = 0.8 + Math.sin(time * 3.8 + pr.wx) * 0.2;
          this.drawGlow(p.x, p.y, 70 * pulse, 36 * pulse, 0xc084fc, 0.36 * pulse, 30);
        }
      } else if (pr.kind === 'flowerPatch') {
        const img = this.spritePool.acquire('prop_flower_patch');
        img.setOrigin(0.5, 0.5).setPosition(p.x, p.y).setFlipX((pr.phase || 0) % 2 === 1).setDepth(29);
      } else if (pr.kind === 'ghostLantern' || pr.kind === 'iceLantern') {
        const flicker = 0.84 + Math.sin(time * 7.5 + (pr.phase || 0)) * 0.16;
        this.drawShadow(p.x + 2, p.y + 2, 13, 6.5, 0.38);
        const isGhost = pr.kind === 'ghostLantern';
        const img = this.spritePool.acquire(isGhost ? 'prop_ghost_lantern' : 'prop_ice_lantern');
        img.setOrigin(0.5, 0.94).setPosition(p.x, p.y).setDepth(depth);
        this.drawGlow(
          p.x,
          p.y - 24,
          38 * flicker,
          34 * flicker,
          isGhost ? 0xc084fc : 0x38bdf8,
          0.46,
          depth + 1
        );
      } else if (pr.kind === 'rock') {
        const s = pr.scale || 1;
        this.drawShadow(p.x + 3 * s, p.y + 3 * s, 23 * s, 11.5 * s, 0.42);
        const img = this.spritePool.acquire('prop_rock');
        img.setOrigin(0.5, 0.75).setPosition(p.x, p.y).setScale(s).setDepth(depth);
      } else if (pr.kind === 'cliff') {
        const s = pr.scale || 1.15;
        this.drawShadow(p.x + 5 * s, p.y + 6 * s, 38 * s, 17 * s, 0.52);
        const img = this.spritePool.acquire('prop_cliff');
        img.setOrigin(0.5, 0.82).setPosition(p.x, p.y).setScale(s).setDepth(depth);
      } else if (pr.kind === 'fence') {
        this.drawShadow(p.x, p.y + 3, 20, 8, 0.34);
        const dirX = Math.cos(pr.angle || 0);
        const key = Math.abs(dirX) > 0.45 ? 'prop_fence_wide' : 'prop_fence_narrow';
        const img = this.spritePool.acquire(key);
        img.setOrigin(0.5, 0.9).setPosition(p.x, p.y).setDepth(depth);
      } else if (pr.kind === 'lantern') {
        const flicker = 0.85 + Math.sin(time * 9 + pr.phase) * 0.15;
        this.drawShadow(p.x + 2, p.y + 2, 13, 6.5, 0.38);
        const key = pr.fire ? 'prop_brazier' : 'prop_lantern';
        const img = this.spritePool.acquire(key);
        img.setOrigin(0.5, 0.94).setPosition(p.x, p.y).setDepth(depth);
        if (pr.fire) {
          this.drawGlow(p.x, p.y - 24, 42 * flicker, 36 * flicker, 0xf97316, 0.45, depth + 1);
        } else {
          this.drawGlow(p.x, p.y - 22, 34 * flicker, 30 * flicker, 0xfbbf24, 0.38, depth + 1);
        }
      } else if (pr.kind === 'stele') {
        this.drawShadow(p.x, p.y + 3, 15, 7, 0.34);
      } else if (pr.kind === 'forgeStation' || pr.kind === 'apothecaryStall') {
        const isForge = pr.kind === 'forgeStation';
        const sp = isForge ? npcSprites.forgeStation : npcSprites.apothecaryStall;
        const texKey = isForge ? 'npc_forgeStation' : 'npc_apothecaryStall';
        this.drawShadow(p.x, p.y + 6, isForge ? 58 : 64, isForge ? 27 : 30, 0.5);

        if (isForge) {
          const flicker = 0.88 + Math.sin(time * 9.5) * 0.08 + Math.sin(time * 17.3) * 0.04;
          this.drawGlow(p.x - 10, p.y - 14, 84 * flicker, 46 * flicker, 0xf97316, 0.32 * flicker, depth - 1);
        }

        if (sp && sp.ready && this.textures.exists(texKey)) {
          this.placeSpriteFromSlot(texKey, sp, p.x, p.y + 8, isForge ? 142 : 156, depth);
        }

        if (isForge) {
          const pulse = 0.85 + Math.sin(time * 11.2) * 0.15;
          this.drawGlow(p.x - 15, p.y - 68, 24 * pulse, 24 * pulse, 0xfde047, 0.72, depth + 1);
          for (let i = 0; i < 4; i++) {
            const cyc = (time * 0.75 + i * 0.25) % 1;
            const ex = p.x - 14 + Math.sin(time * 3.8 + i * 2.1) * (5 + cyc * 8);
            const ey = p.y - 72 - cyc * 44;
            this.drawGlow(ex, ey, 4.5, 4.5, i % 2 === 0 ? 0xfde047 : 0xf97316, (1 - cyc) * 0.88, depth + 2);
          }
        } else {
          const lPulse = 0.88 + Math.sin(time * 4.2) * 0.12;
          this.drawGlow(p.x - 11, p.y - 68, 22 * lPulse, 22 * lPulse, 0xfb923c, 0.52, depth + 1);
          this.drawGlow(p.x + 52, p.y - 88, 22 * lPulse, 22 * lPulse, 0xfb923c, 0.52, depth + 1);
        }
      }
    }
  }

  private renderNpcs(gGround: Phaser.GameObjects.Graphics, time: number): void {
    for (const npc of npcs) {
      if (!isOnScreen(npc.wx, npc.wy, 130, 170)) continue;
      const p = isoToScreen(npc.wx, npc.wy);
      const depth = 1000 + (npc.wx + npc.wy) * 10;
      const kind = npc.kind;
      const phaseMap: Record<string, number> = {
        apothecary: 0,
        blacksmith: 1.4,
        xaphu: 2.8,
        story_elder: 4.1,
        sect_master: 0.7,
        warehouse: 2.1,
        innkeeper: 3.5,
        arena_master: 5.0,
      };
      const phaseOff = phaseMap[kind] ?? 0;
      const bob = Math.sin(time * 2.4 + phaseOff) * 1.1;
      const breathe = Math.sin(time * 2.4 + phaseOff) * 0.013;
      const pulse = 0.75 + Math.sin(time * 3.4 + phaseOff * 0.5) * 0.25;

      this.drawShadow(p.x, p.y + 3, 24, 11, 0.52);

      // Pulsing interactive ground ring per NPC role
      const ringColors: Record<string, number> = {
        apothecary: 0x34d399,
        blacksmith: 0xfbbf24,
        xaphu: 0x38bdf8,
        story_elder: 0xfacc15,
        sect_master: 0x60a5fa,
        warehouse: 0xf59e0b,
        innkeeper: 0xfb7185,
        arena_master: 0xef4444,
      };
      const ringColor = ringColors[kind] ?? 0xfbbf24;
      gGround.lineStyle(1.8, ringColor, 0.45 + pulse * 0.35);
      gGround.strokeEllipse(p.x, p.y + 2, 44, 21);

      if (kind === 'apothecary' && npcSprites.apothecary.ready && this.textures.exists('npc_apothecary')) {
        this.placeSpriteFromSlot('npc_apothecary', npcSprites.apothecary, p.x, p.y + 4, 90, depth, {
          scaleX: 1 - breathe * 0.35,
          scaleY: 1 + breathe,
        });
        this.drawGlow(p.x + 19, p.y - 54, 13, 13, 0x6ee7b7, 0.44 + pulse * 0.25, depth + 1);
      } else if (kind === 'blacksmith' && npcSprites.blacksmith.ready && this.textures.exists('npc_blacksmith')) {
        this.placeSpriteFromSlot('npc_blacksmith', npcSprites.blacksmith, p.x, p.y + 4, 95, depth, {
          scaleX: 1 - breathe * 0.35,
          scaleY: 1 + breathe,
        });
      } else if (kind === 'xaphu') {
        if (npcSprites.xaphu.ready && this.textures.exists('npc_xaphu_art')) {
          this.placeSpriteFromSlot('npc_xaphu_art', npcSprites.xaphu, p.x, p.y + 4, 96, depth, {
            scaleX: 1 - breathe * 0.35,
            scaleY: 1 + breathe,
          });
          this.drawGlow(p.x - 24, p.y - 76, 15, 15, 0x38bdf8, 0.48 + pulse * 0.28, depth + 1);
        } else {
          const img = this.spritePool.acquire('npc_xaphu');
          img.setOrigin(0.5, 0.94).setPosition(p.x, p.y + bob * 0.7).setDepth(depth);
        }
      } else if (kind === 'story_elder') {
        if (npcSprites.storyElder.ready && this.textures.exists('npc_story_elder_art')) {
          this.placeSpriteFromSlot('npc_story_elder_art', npcSprites.storyElder, p.x, p.y + 4, 94, depth, {
            scaleX: 1 - breathe * 0.35,
            scaleY: 1 + breathe,
          });
          this.drawGlow(p.x + 22, p.y - 54, 15, 15, 0xfde047, 0.46 + pulse * 0.25, depth + 1);
        } else {
          const img = this.spritePool.acquire('npc_story_elder');
          img.setOrigin(0.5, 0.94).setPosition(p.x, p.y + bob * 0.7).setDepth(depth);
          this.drawGlow(p.x + 16, p.y - 32 + bob * 0.7, 14, 14, 0xfde047, 0.38, depth + 1);
        }
      } else if (kind === 'sect_master' && npcSprites.sectMaster.ready && this.textures.exists('npc_sectMaster')) {
        this.placeSpriteFromSlot('npc_sectMaster', npcSprites.sectMaster, p.x, p.y + 4, 95, depth, {
          scaleX: 1 - breathe * 0.35,
          scaleY: 1 + breathe,
        });
        this.drawGlow(p.x + 16, p.y - 56, 15, 15, 0x34d399, 0.48 + pulse * 0.28, depth + 1);
      } else if (kind === 'warehouse' && npcSprites.warehouse.ready && this.textures.exists('npc_warehouse')) {
        this.placeSpriteFromSlot('npc_warehouse', npcSprites.warehouse, p.x, p.y + 4, 92, depth, {
          scaleX: 1 - breathe * 0.35,
          scaleY: 1 + breathe,
        });
        this.drawGlow(p.x - 14, p.y - 48, 14, 14, 0xfbbf24, 0.4 + pulse * 0.24, depth + 1);
      } else if (kind === 'innkeeper' && npcSprites.innkeeper.ready && this.textures.exists('npc_innkeeper')) {
        this.placeSpriteFromSlot('npc_innkeeper', npcSprites.innkeeper, p.x, p.y + 4, 90, depth, {
          scaleX: 1 - breathe * 0.35,
          scaleY: 1 + breathe,
        });
        this.drawGlow(p.x + 14, p.y - 52, 15, 15, 0xfb7185, 0.44 + pulse * 0.26, depth + 1);
      } else if (kind === 'arena_master' && npcSprites.arenaMaster.ready && this.textures.exists('npc_arenaMaster')) {
        this.placeSpriteFromSlot('npc_arenaMaster', npcSprites.arenaMaster, p.x, p.y + 4, 100, depth, {
          scaleX: 1 - breathe * 0.35,
          scaleY: 1 + breathe,
        });
        this.drawGlow(p.x - 18, p.y - 68, 16, 16, 0xf59e0b, 0.5 + pulse * 0.28, depth + 1);
      }
    }
  }

  private renderGroundLoot(gGround: Phaser.GameObjects.Graphics, time: number): void {
    for (const loot of groundLoots) {
      if (!isOnScreen(loot.wx, loot.wy, 110, 130)) continue;
      const p = isoToScreen(loot.wx, loot.wy);
      const depth = 1000 + (loot.wx + loot.wy - 0.15) * 10;
      const hoverBob = Math.sin(time * 4 + loot.wx) * 1.8;

      if (loot.isGold) {
        this.drawGlow(p.x, p.y - 2, 34, 18, 0xffd43b, 0.52, 34);
        const pillarPulse = 0.44 + Math.sin(time * 5) * 0.1;
        this.drawBeam(p.x, p.y, 18, 98, 0xffd43b, pillarPulse, depth - 1);

        // Rotating double golden rings + 4 star beads on isometric ground plane
        this.drawDashedEllipse(gGround, p.x, p.y - 2, 24, 12, time * 2.2, 8, 0.65, 2.5, 0xffd43b, 0.95);
        this.drawDashedEllipse(gGround, p.x, p.y - 2, 15, 7.5, -time * 2.0, 6, 0.55, 1.8, 0xfef08a, 0.9);
        for (let i = 0; i < 4; i++) {
          const ang = time * 2.2 + (i * Math.PI) / 2;
          gGround.fillStyle(0xfff9db, 1);
          gGround.fillCircle(p.x + Math.cos(ang) * 24, p.y - 2 + Math.sin(ang) * 12, 3.2);
        }
      } else if (loot.isBlue && loot.age < 7) {
        const alpha = Math.max(0, (1 - loot.age / 7) * 0.45);
        this.drawBeam(p.x, p.y, 12, 68, 0x5cb8ff, alpha, depth - 1);
      }

      this.drawShadow(p.x, p.y + 1, loot.isGold ? 15 : 10, loot.isGold ? 7.5 : 5, 0.36);

      if (loot.kind === 'silver') {
        gGround.fillStyle(0xf5cd6a, 1);
        gGround.fillEllipse(p.x, p.y - 2, 14, 8);
        gGround.lineStyle(1, 0x92400e, 1);
        gGround.strokeEllipse(p.x, p.y - 2, 14, 8);
      } else if (
        loot.kind === 'pot_hp' ||
        loot.kind === 'pot_mp' ||
        loot.kind === 'pot_rejuv' ||
        loot.kind === 'pot_pill'
      ) {
        const iconKey = `icon_${loot.kind}`;
        const frameCol =
          loot.kind === 'pot_hp'
            ? 0xf87171
            : loot.kind === 'pot_mp'
              ? 0x60a5fa
              : loot.kind === 'pot_rejuv'
                ? 0xe879f9
                : 0xfacc15;
        if (this.textures.exists(iconKey)) {
          const sz = 22;
          const cy = p.y - sz * 0.5 - 1 + hoverBob * 0.45;
          const img = this.spritePool.acquire(iconKey);
          img.setPosition(p.x, cy).setDisplaySize(sz, sz).setDepth(depth);
          gGround.lineStyle(1.4, frameCol, 0.9);
          gGround.strokeRect(p.x - sz * 0.5 - 1, cy - sz * 0.5 - 1, sz + 2, sz + 2);
        } else {
          gGround.fillStyle(frameCol, 1);
          gGround.fillCircle(p.x, p.y - 5 + hoverBob * 0.4, 5.5);
        }
      } else {
        const slotKey = loot.item && loot.item.slot;
        const iconKey = slotKey ? `icon_${slotKey}` : '';
        const rarityKey = (loot.item && loot.item.rarity) || (loot.isGold ? 'gold' : loot.isBlue ? 'blue' : 'white');
        const rarityHex = cssToHex(
          (RARITY_META[rarityKey] && RARITY_META[rarityKey].color) ||
            (loot.isGold ? '#ffd43b' : loot.isBlue ? '#5cb8ff' : '#e2e8f0'),
          0xe2e8f0
        );
        if (iconKey && ICON_ART_CANVASES[slotKey] && this.textures.exists(iconKey)) {
          const sz = loot.isGold ? 28 : 24;
          const cy = p.y - sz * 0.5 - 2 + hoverBob * (loot.isGold ? 0.7 : 0.45);
          const img = this.spritePool.acquire(iconKey);
          img.setPosition(p.x, cy).setDisplaySize(sz, sz).setDepth(depth);
          if (loot.isGold) {
            this.drawGlow(p.x, cy, 20, 20, 0xffd43b, 0.35, depth - 0.5);
          }
        } else {
          const cy = p.y - 5 + hoverBob * 0.4;
          gGround.fillStyle(rarityHex, 1);
          gGround.fillPoints(
            [v2(p.x, cy - 6), v2(p.x + 8, cy), v2(p.x, cy + 6), v2(p.x - 8, cy)],
            true
          );
        }
      }
    }
  }

  private renderMonsters(
    gGround: Phaser.GameObjects.Graphics,
    gCombat: Phaser.GameObjects.Graphics,
    time: number
  ): void {
    for (const mob of monsters) {
      if (!mob.alive) continue;
      if (!isOnScreen(mob.wx, mob.wy, 150, 200)) continue;

      const p = isoToScreen(mob.wx, mob.wy);
      const depth = 1000 + (mob.wx + mob.wy) * 10;
      const isBoar = mob.kind === 'boar';
      const isAssassin = mob.kind === 'bandit';
      const isBoss = mob.kind === 'boss' || !!mob.isBoss;
      const isElite = !!mob.isElite && !isBoss;
      const isMoving = !!mob.isMoving;
      const isCharging = !!(mob.isMoving && mob.isRunning);
      const isTelegraphing = isBoss && (mob.telegraphTimer || 0) > 0;

      const rawPhase = mob.walkCycle || 0;
      const steppedPhase = (Math.floor((rawPhase / (Math.PI * 2)) * 8) / 8) * Math.PI * 2;
      const gaitPhase = rawPhase * 0.35 + steppedPhase * 0.65;
      const plantWave = Math.abs(Math.sin(gaitPhase));
      const bob = isMoving
        ? Math.pow(plantWave, 0.7) * (isBoar ? (isCharging ? 5.2 : 2.6) : isBoss ? 4.6 : isCharging ? 4.4 : 2.3)
        : 0;
      const gaitSquash = isMoving ? 0.042 * (1 - plantWave * 1.9) : 0;

      const screenXDir = Math.cos(mob.facing - Math.PI / 4);
      if (Math.abs(screenXDir) > 0.08) mob._lastDirRight = screenXDir >= 0 ? 1 : -1;
      const dirRight = mob._lastDirRight || 1;
      const isTargeted = state.targetMonsterId === mob.id;
      const isHovered = state.hoveredMonsterId === mob.id;

      const atkDur = isBoss ? mob.attackMaxAnim || 0.32 : 0.28;
      const atkProg = mob.attackAnim > 0 ? clamp(1 - mob.attackAnim / atkDur, 0, 1) : 0;
      const atkActive = mob.attackAnim > 0;

      // Pick sprite & GPU texture key
      const skey = mob.spriteKey || mob.kind;
      let sp: SpriteSlot;
      let texKey: string;
      if (skey === 'flameEmperor' && entitySprites.flameEmperor.ready) {
        sp = entitySprites.flameEmperor;
        texKey = 'entity_flameEmperor';
      } else if (isBoss) {
        if (atkActive && bossPoses.slam.ready) {
          sp = bossPoses.slam;
          texKey = 'boss_slam';
        } else if (isMoving && bossPoses.run.ready) {
          sp = bossPoses.run;
          texKey = 'boss_run';
        } else {
          sp = bossPoses.idle;
          texKey = 'boss_idle';
        }
      } else if (skey === 'flameWolf' && entitySprites.flameWolf.ready) {
        sp = entitySprites.flameWolf;
        texKey = 'entity_flameWolf';
      } else if (skey === 'moltenGuard' && entitySprites.moltenGuard.ready) {
        sp = entitySprites.moltenGuard;
        texKey = 'entity_moltenGuard';
      } else if (skey === 'assassin') {
        sp = entitySprites.assassin;
        texKey = 'entity_assassin';
      } else if (skey === 'boar') {
        sp = entitySprites.boar;
        texKey = 'entity_boar';
      } else {
        sp = entitySprites.bandit;
        texKey = 'entity_bandit';
      }

      const baseTargetH = isBoss
        ? 128
        : skey === 'moltenGuard'
          ? 88
          : skey === 'flameWolf'
            ? 74
            : isAssassin
              ? 82
              : isBoar
                ? 68
                : 76;
      const targetH = isElite ? Math.round(baseTargetH * 1.12) : baseTargetH;
      const shRx = isBoss
        ? 36
        : isElite
          ? 28
          : skey === 'moltenGuard'
            ? 25
            : isBoar || skey === 'flameWolf'
              ? 27
              : isAssassin
                ? 22
                : 20;
      const shRy = shRx * 0.46;

      // Boss golden-crimson rotating aura
      if (isBoss) {
        const isEnraged = !!mob.enraged;
        const bossPulse = 1 + Math.sin(time * (isTelegraphing || isEnraged ? 11 : 4.5)) * 0.08;
        this.drawGlow(
          p.x,
          p.y + 3,
          56 * bossPulse,
          28 * bossPulse,
          isTelegraphing || isEnraged ? 0xef4444 : 0xffd43b,
          0.52,
          34
        );
        const rot = time * (isEnraged ? 2.4 : 1.4);
        this.drawDashedEllipse(
          gGround,
          p.x,
          p.y + 3,
          44 * bossPulse,
          21 * bossPulse,
          rot,
          10,
          0.62,
          isEnraged ? 3.5 : 3,
          isTelegraphing || isEnraged ? 0xf87171 : 0xffd43b,
          0.92
        );
        for (let k = 0; k < 6; k++) {
          const a = rot + (k * Math.PI * 2) / 6;
          gGround.fillStyle(isEnraged ? 0xfca5a5 : 0xfef08a, 1);
          gGround.fillCircle(p.x + Math.cos(a) * 44 * bossPulse, p.y + 3 + Math.sin(a) * 21 * bossPulse, 3.2);
        }
      } else if (isElite) {
        const elPulse = 1 + Math.sin(time * 5.2 + mob.homeX) * 0.06;
        this.drawDashedEllipse(
          gGround,
          p.x,
          p.y + 2,
          32 * elPulse,
          15.5 * elPulse,
          time * 1.2,
          8,
          0.55,
          2.2,
          0xe879f9,
          0.74
        );
      }

      // Target / Hover ring
      if (isTargeted || isHovered) {
        const pulse = 1 + Math.sin(time * 9) * 0.08;
        gGround.lineStyle(
          isBoss ? 2.6 : isTargeted ? 2.1 : 1.4,
          isBoss ? 0xffd43b : isTargeted ? 0xef4444 : 0xfde047,
          isTargeted || isBoss ? 0.95 : 0.65
        );
        gGround.strokeEllipse(p.x, p.y + 2, (shRx + 4) * 2 * pulse, (shRy + 2) * 2 * pulse);
      }

      // Drop shadow
      const shScale = clamp(1 - bob * 0.022, 0.78, 1.05);
      this.drawShadow(p.x, p.y + 3, shRx * shScale, shRy * shScale, isBoss ? 0.64 : 0.52);

      // Sprite with hardware WebGL tint
      const y0 = p.y - bob;
      let lungeX = 0;
      let atkTilt = 0;
      if (isTelegraphing) {
        const tp = clamp(1 - mob.telegraphTimer / Math.max(0.1, mob.telegraphMax || 0.7), 0, 1);
        lungeX = -dirRight * 8 * tp;
        atkTilt = -dirRight * 0.14 * tp;
      } else if (atkActive) {
        if (isBoss) {
          const snap = Math.sin(atkProg * Math.PI);
          lungeX = dirRight * 18 * snap;
          atkTilt = dirRight * 0.22 * snap;
        } else if (atkProg < 0.3) {
          const t = atkProg / 0.3;
          lungeX = -dirRight * 4.5 * t;
          atkTilt = -dirRight * 0.12 * t;
        } else {
          const t = (atkProg - 0.3) / 0.7;
          const snap = Math.sin(t * Math.PI);
          lungeX = dirRight * (isBoar ? 11.5 : 9.5) * snap;
          atkTilt = dirRight * (isBoar ? 0.14 : 0.21) * snap;
        }
      }

      const breathe = isMoving || isTelegraphing ? 0 : Math.sin(time * (isBoss ? 2.6 : 3.1) + mob.homeX * 1.7) * 0.016;
      let moveTilt = 0;
      if (isMoving) {
        if (isBoar) {
          moveTilt = Math.sin(gaitPhase) * (isCharging ? 0.12 : 0.055) + dirRight * (isCharging ? 0.05 : 0.02);
        } else if (isBoss) {
          moveTilt = dirRight * (isCharging ? 0.08 : 0.03) + Math.cos(gaitPhase) * 0.035;
        } else {
          moveTilt = dirRight * (isCharging ? 0.115 : 0.035) + Math.cos(gaitPhase) * (isCharging ? 0.055 : 0.03);
        }
      }
      const tilt = atkActive || isTelegraphing ? atkTilt : moveTilt;
      const sx = (1 + gaitSquash) * (1 - breathe * 0.4);
      const sy = (1 - gaitSquash * 0.85) * (1 + breathe);
      const flash = mob.hitFlash > 0;
      const tintKey = flash
        ? 'hitFlash'
        : isTelegraphing
          ? 'telegraph'
          : mob.slowTimer > 0
            ? 'slow'
            : mob.burnTimer > 0
              ? 'burn'
              : mob.tint || null;

      this.placeSpriteFromSlot(texKey, sp, p.x + lungeX, y0 + 5, targetH, depth, {
        flipX: dirRight > 0, // original renderer used flipX = -dirRight
        scaleX: sx,
        scaleY: sy,
        rotation: tilt,
        tintKey,
        tintFill: flash && mob.hitFlash > 0.05,
      });

      // Normal monster melee slash flash
      if (!isBoss && atkActive && atkProg > 0.28 && atkProg < 0.84) {
        const sf = Math.sin(((atkProg - 0.28) / 0.56) * Math.PI);
        const cx = p.x + lungeX + dirRight * 16;
        const cy = y0 - (isBoar ? 24 : 36);
        gCombat.lineStyle(isBoar ? 4 : 5, isBoar ? 0xfef3c7 : 0xe2e8f0, sf * 0.8);
        gCombat.beginPath();
        const r = isBoar ? 20 : 28;
        for (let s = 0; s <= 10; s++) {
          const a = -0.95 + (1.9 * s) / 10;
          const ax = cx + Math.cos(a) * r * dirRight;
          const ay = cy + Math.sin(a) * r * 0.78;
          if (s === 0) gCombat.moveTo(ax, ay);
          else gCombat.lineTo(ax, ay);
        }
        gCombat.strokePath();
      }

      // Ignited ember ring
      if (mob.burnTimer > 0) {
        gGround.lineStyle(1.6, 0xf97316, 0.55 + Math.sin(time * 14) * 0.2);
        gGround.strokeEllipse(p.x, p.y + 1, shRx * 1.7, shRy * 1.7);
      }
    }
  }

  private renderHero(
    gGround: Phaser.GameObjects.Graphics,
    gCombat: Phaser.GameObjects.Graphics,
    time: number
  ): void {
    const h = state.hero;
    const p = isoToScreen(h.wx, h.wy);
    const depth = 1000 + (h.wx + h.wy) * 10;
    const isRunning = !!h.isRunning;

    const fdx = Math.cos(h.facing);
    const fdy = Math.sin(h.facing);
    const screenDirX = fdx - fdy;
    const screenDirY = fdx + fdy;
    if (Math.abs(screenDirX) > 0.08) h._lastDirRight = screenDirX >= 0 ? 1 : -1;
    if (Math.abs(screenDirY) > 0.08) h._lastDirBack = screenDirY < 0;
    const dirRight = h._lastDirRight || 1;
    const isFacingBack = !!h._lastDirBack;

    const castDur = Math.max(0.16, h.castMaxAnim || 0.32);
    const isCasting = h.castAnim > 0;
    const castProg = isCasting ? clamp(1 - h.castAnim / castDur, 0, 1) : 0;
    const castSnap = isCasting ? Math.sin(castProg * Math.PI) : 0;
    const heroAlpha = h.dead ? 0.45 : 1;

    const baseHeroH = 90;
    const isCastPose = (h.castPoseTimer || 0) > 0;
    const isMounted =
      !!h.equipped?.horse &&
      h.mounted !== false &&
      !isCastPose &&
      !h.dead &&
      ((isFacingBack && heroPoses.mountBack.ready && this.textures.exists('hero_mountBack')) ||
        (heroPoses.mountFront.ready && this.textures.exists('hero_mountFront')));

    this.drawShadow(p.x, p.y + 3, isMounted ? 38 : 24, isMounted ? 17 : 11.5, (isMounted ? 0.6 : 0.56) * heroAlpha);

    // Subtle fiery warhorse hoof glow when riding a Warhorse
    if (isMounted) {
      const horseRarity = h.equipped.horse.rarity || 'blue';
      const hoofCol = horseRarity === 'mythic' ? 0xf97316 : horseRarity === 'gold' ? 0xffd43b : 0xfb923c;
      const hPulse = 0.72 + Math.sin(time * (h.isMoving ? 10 : 4)) * 0.22;
      this.drawGlow(p.x, p.y + 2, 42 * hPulse, 18 * hPulse, hoofCol, 0.24 * hPulse, 34);
    }

    // Golden / Refine +7/+10 aura ring
    const wRef = (h.equipped.weapon && h.equipped.weapon.refine) || 0;
    const hasGoldWeapon =
      (h.equipped.weapon && (h.equipped.weapon.rarity === 'gold' || h.equipped.weapon.rarity === 'mythic')) ||
      wRef >= 7;
    if (hasGoldWeapon) {
      const isRef10 = wRef >= 10;
      const isRef7 = wRef >= 7;
      const r = (isRef10 ? 32 : 28) + (isMounted ? 10 : 0);
      const rot = time * (isRef10 ? 2.7 : 1.9);
      this.drawDashedEllipse(
        gGround,
        p.x,
        p.y + 2,
        r,
        r * 0.5,
        rot,
        9,
        0.62,
        isRef10 ? 3.2 : isRef7 ? 2.8 : 2.4,
        isRef10 ? 0xf97316 : 0xffd43b,
        0.92
      );
      const nodeCount = isRef10 ? 6 : 4;
      for (let k = 0; k < nodeCount; k++) {
        const ang = rot + (k * Math.PI * 2) / nodeCount;
        gGround.fillStyle(isRef10 ? 0xfde047 : 0xfff3bf, 1);
        gGround.fillCircle(p.x + Math.cos(ang) * r, p.y + 2 + Math.sin(ang) * r * 0.5, isRef10 ? 3.4 : 2.8);
      }
      if (isRef7) {
        this.drawGlow(p.x, p.y - 36, isRef10 ? 44 : 34, isRef10 ? 44 : 34, isRef10 ? 0xfb923c : 0xfde047, 0.34, depth - 1);
      }
    }

    // Auto-Train / Cast fire ring
    if (state.autoTrain || isCasting) {
      const pulse = 1 + Math.sin(time * 7) * 0.08 + castSnap * 0.14;
      const rScale = isMounted ? 1.3 : 1;
      gGround.lineStyle(isCasting ? 2.4 : 2, isCasting ? 0xfde047 : 0xea580c, isCasting ? 0.92 : 0.65);
      gGround.strokeEllipse(p.x, p.y + 2, 44 * pulse * rScale, 22 * pulse * rScale);
    }

    // Buff F (Hỏa Mạch Phần Tâm)
    if (h.buffs && h.buffs.f > 0) {
      const pulseF = 1 + Math.sin(time * 9) * 0.09;
      gGround.lineStyle(2.4, 0xf97316, 0.92);
      gGround.strokeEllipse(p.x, p.y + 2, (isMounted ? 64 : 50) * pulseF, (isMounted ? 31 : 25) * pulseF);
      this.drawGlow(p.x, p.y - 30, 42, 42, 0xfb923c, 0.34, depth - 1);
      for (let k = 0; k < 3; k++) {
        const oa = time * 4.2 + (k * Math.PI * 2) / 3;
        this.drawGlow(p.x + Math.cos(oa) * 28, p.y - 26 + Math.sin(oa) * 12, 7, 7, 0xfde047, 0.95, depth + 2);
      }
    }

    // Pick Hero Pose & Texture Key
    let activeHeroSp = heroPoses.idle;
    let texKey = 'hero_idle';
    let flipScale = dirRight;

    if (isMounted) {
      if (isFacingBack && heroPoses.mountBack.ready && this.textures.exists('hero_mountBack')) {
        activeHeroSp = heroPoses.mountBack;
        texKey = 'hero_mountBack';
      } else {
        activeHeroSp = heroPoses.mountFront;
        texKey = 'hero_mountFront';
      }
      flipScale = dirRight;
    } else if (isCastPose) {
      if (isFacingBack && heroPoses.castBack.ready) {
        activeHeroSp = heroPoses.castBack;
        texKey = 'hero_castBack';
      } else if (heroPoses.castFront.ready) {
        activeHeroSp = heroPoses.castFront;
        texKey = 'hero_castFront';
      }
    } else if (h.isMoving) {
      if (isFacingBack) {
        const backBeat = Math.floor((h.walkCycle || 0) / Math.PI) % 2;
        if (backBeat === 0 && heroPoses.runBackA.ready) {
          activeHeroSp = heroPoses.runBackA;
          texKey = 'hero_runBackA';
          flipScale = -dirRight;
        } else if (heroPoses.runBackB.ready) {
          activeHeroSp = heroPoses.runBackB;
          texKey = 'hero_runBackB';
        } else if (heroPoses.runBackA.ready) {
          activeHeroSp = heroPoses.runBackA;
          texKey = 'hero_runBackA';
          flipScale = -dirRight;
        }
      } else {
        const frontPhase = Math.floor((h.walkCycle || 0) / (Math.PI * 0.5)) % 4;
        if (frontPhase === 0 && heroPoses.runFrontA.ready) {
          activeHeroSp = heroPoses.runFrontA;
          texKey = 'hero_runFrontA';
        } else if (frontPhase === 2 && heroPoses.runFrontB.ready) {
          activeHeroSp = heroPoses.runFrontB;
          texKey = 'hero_runFrontB';
        } else if ((frontPhase === 1 || frontPhase === 3) && isRunning) {
          activeHeroSp = heroPoses.idle;
          texKey = 'hero_idle';
        } else if (heroPoses.runFrontA.ready) {
          activeHeroSp = frontPhase < 2 ? heroPoses.runFrontA : heroPoses.runFrontB.ready ? heroPoses.runFrontB : heroPoses.idle;
          texKey = activeHeroSp === heroPoses.runFrontA ? 'hero_runFrontA' : activeHeroSp === heroPoses.runFrontB ? 'hero_runFrontB' : 'hero_idle';
        }
      }
    } else if (isFacingBack && heroPoses.runBackB.ready) {
      activeHeroSp = heroPoses.runBackB;
      texKey = 'hero_runBackB';
    }

    const cycleFreq = isMounted ? 1.15 : 1.0;
    const gaitWave = Math.abs(Math.sin((h.walkCycle || 0) * cycleFreq));
    const bob = h.isMoving ? Math.pow(gaitWave, 0.72) * (isMounted ? 5.2 : isRunning ? 3.8 : 2.0) : 0;
    const breathe = !h.isMoving && !isCastPose ? Math.sin(time * (isMounted ? 2.4 : 2.8)) * 0.015 : 0;
    const castEase = isCastPose ? Math.sin(clamp(1 - h.castPoseTimer / 0.22, 0, 1) * Math.PI) : 0;
    const lungeX = isCastPose ? dirRight * castEase * 6.0 : 0;
    const lungeY = isCastPose ? (isFacingBack ? -castEase * 2.8 : castEase * 2.2) : 0;
    const tilt = isCastPose
      ? dirRight * castEase * 0.045
      : isMounted && h.isMoving
        ? Math.cos((h.walkCycle || 0) * cycleFreq) * 0.042 + dirRight * 0.032
        : h.isMoving
          ? dirRight * (isRunning ? 0.032 : 0.014)
          : 0;
    const targetH = baseHeroH * (activeHeroSp.heightScale || 1.0);
    const flipX = flipScale < 0;

    // Khinh Công / Ranged Cast GPU-tinted afterimage ghost (ZERO ctx.filter!)
    const showRunGhost = !isCastPose && isRunning && h.buffs && h.buffs.g > 0;
    const showCastGhost = isCastPose && (h.castSkill === 'w' || h.castSkill === 'r' || h.castSkill === 'e');
    if (showRunGhost || showCastGhost) {
      this.placeSpriteFromSlot(
        texKey,
        activeHeroSp,
        p.x + lungeX - dirRight * (showRunGhost ? 10 : 7),
        p.y + lungeY - bob + 4,
        targetH,
        depth - 0.5,
        {
          flipX,
          rotation: tilt,
          alpha: (showCastGhost ? 0.34 : 0.26) * heroAlpha,
          tintKey: showRunGhost ? 'runGhost' : 'castGhost',
          blendMode: Phaser.BlendModes.ADD,
        }
      );
    }

    // Main Hero Sprite
    this.placeSpriteFromSlot(texKey, activeHeroSp, p.x + lungeX, p.y + lungeY - bob + 4, targetH, depth, {
      flipX,
      scaleX: 1 - breathe * 0.35,
      scaleY: 1 + breathe,
      rotation: tilt,
      alpha: heroAlpha,
      tintKey: isCastPose ? 'castBright' : null,
    });

    // Sword-tip additive fire flare while casting
    if (isCastPose && h.castSkill !== 'f' && h.castSkill !== 'g') {
      const flareX = p.x + lungeX + dirRight * (isFacingBack ? 36 : 32);
      const flareY = p.y + lungeY - bob - (isFacingBack ? 72 : 16);
      const rad = 18 + castSnap * 12;
      this.drawGlow(flareX, flareY, rad, rad, 0xfde047, 0.9, depth + 2);
      this.drawGlow(flareX, flareY, rad * 1.45, rad * 1.45, 0xf97316, 0.45, depth + 1);
    }

    // Buff G (Xích Diệm Hộ Thể) or Shield Barrier Dome
    if ((h.buffs && h.buffs.g > 0) || ((h.shieldTimer || 0) > 0 && (h.shieldHp || 0) > 0)) {
      const domePulse = 1 + Math.sin(time * 6) * 0.04;
      gCombat.fillStyle(0x38bdf8, 0.11);
      gCombat.fillEllipse(p.x, p.y - 38, 54 * domePulse, 80 * domePulse);
      gCombat.lineStyle(1.7, 0x38bdf8, 0.78);
      gCombat.strokeEllipse(p.x, p.y - 38, 54 * domePulse, 80 * domePulse);
      for (let k = 0; k < 2; k++) {
        const ra = -time * 3.4 + k * Math.PI;
        this.drawGlow(p.x + Math.cos(ra) * 26, p.y - 38 + Math.sin(ra) * 14, 7, 7, 0xbae6fd, 0.9, depth + 3);
      }
    }
  }

  private renderSkillVfx(
    gGround: Phaser.GameObjects.Graphics,
    gCombat: Phaser.GameObjects.Graphics,
    time: number
  ): void {
    for (const fx of vfxEffects) {
      const p = isoToScreen(fx.wx, fx.wy);
      const prog = clamp(1 - fx.life / Math.max(0.05, fx.maxLife), 0, 1);
      const fade = clamp(fx.life / Math.max(0.05, fx.maxLife * 0.45), 0, 1);

      if (fx.kind === 'slash' || fx.kind === 'twinSlash') {
        const sweepCount = fx.kind === 'twinSlash' ? 2 : 1;
        const rot = fx.screenAngle || 0;
        const cosR = Math.cos(rot);
        const sinR = Math.sin(rot);
        for (let k = 0; k < sweepCount; k++) {
          const localProg = clamp((prog - k * 0.14) / (1 - k * 0.14), 0, 1);
          if (localProg <= 0) continue;
          const localFade = Math.sin(localProg * Math.PI);
          const r = fx.radius * (0.78 + localProg * 0.42) + k * 8;
          const dir = k === 0 ? fx.dir || 1 : -(fx.dir || 1);
          const aMin = Math.min(-1.25 * dir + localProg * 0.55 * dir, 1.15 * dir + localProg * 0.35 * dir);
          const aMax = Math.max(-1.25 * dir + localProg * 0.55 * dir, 1.15 * dir + localProg * 0.35 * dir);

          const drawArc = (rad: number, lw: number, col: number, alpha: number) => {
            gCombat.lineStyle(lw, col, alpha);
            gCombat.beginPath();
            for (let s = 0; s <= 14; s++) {
              const a = aMin + ((aMax - aMin) * s) / 14;
              const lx = (10 + Math.cos(a) * rad) * 1.18;
              const ly = Math.sin(a) * rad * 0.72;
              const wx = p.x + lx * cosR - ly * sinR;
              const wy = p.y - 34 + lx * sinR + ly * cosR;
              if (s === 0) gCombat.moveTo(wx, wy);
              else gCombat.lineTo(wx, wy);
            }
            gCombat.strokePath();
          };

          const colSec = cssToHex(k === 0 ? fx.secondary : fx.primary, 0xf97316);
          const colPri = cssToHex(k === 0 ? fx.primary : '#fde047', 0xfde047);
          drawArc(r, (fx.kind === 'twinSlash' ? 14 : 11) * (1 - localProg * 0.45), colSec, localFade * 0.85);
          drawArc(r + 1.5, (fx.kind === 'twinSlash' ? 7 : 5.5) * (1 - localProg * 0.35), colPri, localFade * 0.92);
          drawArc(r + 3, 2.4 * localFade, 0xffffff, localFade);
        }
      } else if (fx.kind === 'lotus') {
        const curR = (0.35 + prog * 0.92) * fx.radius * HALF_W;
        const ratio = HALF_H / HALF_W;
        const rot = prog * 3.4;
        this.drawGlow(p.x, p.y, curR * 1.05, curR * ratio * 1.05, 0xf97316, fade * 0.45, 36);
        this.drawDashedEllipse(gGround, p.x, p.y, curR * 0.72, curR * 0.72 * ratio, rot, 12, 0.6, 3, 0xfde047, fade * 0.9);
        for (let k = 0; k < 8; k++) {
          const a = rot + (k * Math.PI * 2) / 8;
          const px0 = p.x + Math.cos(a) * curR * 0.25;
          const py0 = p.y + Math.sin(a) * curR * 0.25 * ratio;
          const px1 = p.x + Math.cos(a) * curR;
          const py1 = p.y + Math.sin(a) * curR * ratio;
          gGround.lineStyle(9 * fade, 0xf97316, fade * 0.75);
          gGround.lineBetween(px0, py0, px1, py1);
          gGround.lineStyle(4 * fade, 0xfef08a, fade * 0.9);
          gGround.lineBetween(px0, py0, px1, py1);
        }
      } else if (fx.kind === 'meteor') {
        const impactT = 0.26;
        if (prog < impactT) {
          const fallProg = prog / impactT;
          const beamY = p.y - (1 - fallProg) * 340;
          gCombat.lineStyle(20, 0xf97316, 0.85);
          gCombat.lineBetween(p.x, beamY - 120, p.x, beamY);
          gCombat.lineStyle(9, 0xfffbeb, 1);
          gCombat.lineBetween(p.x, beamY - 90, p.x, beamY);
          this.drawGlow(p.x, beamY, 26, 26, 0xfde047, 0.95, 24600);
        } else {
          const blastProg = (prog - impactT) / (1 - impactT);
          const blastFade = 1 - blastProg;
          const rx = fx.radius * HALF_W * (0.45 + blastProg * 0.62);
          const ry = fx.radius * HALF_H * (0.45 + blastProg * 0.62);
          this.drawGlow(p.x, p.y, rx, ry, 0xf97316, blastFade * 0.78, 36);
          this.drawGlow(p.x, p.y, rx * 0.55, ry * 0.55, 0xfef08a, blastFade * 0.85, 37);
          const pillarW = 40 * blastFade + 10;
          const pillarH = 225 * (0.65 + blastProg * 0.45);
          this.drawBeam(p.x, p.y, pillarW, pillarH, 0xf97316, blastFade * 0.9, 24400);
          this.drawBeam(p.x, p.y, pillarW * 0.5, pillarH * 0.85, 0xfef08a, blastFade * 0.95, 24401);
        }
      } else if (fx.kind === 'qiPillar') {
        const colH = 95 * (0.45 + prog * 0.75);
        const colPri = cssToHex(fx.primary, 0xfde047);
        const colSec = cssToHex(fx.secondary, 0xf97316);
        this.drawBeam(p.x, p.y + 4, 36 * fade + 8, colH + 6, colPri, fade * 0.85, 24400);
        for (let s = 0; s < 2; s++) {
          gCombat.lineStyle(2.6, s === 0 ? colSec : colPri, fade * 0.88);
          gCombat.beginPath();
          for (let step = 0; step <= 18; step++) {
            const t = step / 18;
            const ang = t * Math.PI * 3.2 + prog * 7 + s * Math.PI;
            const rad = 24 * (1 - t * 0.45);
            const sx = p.x + Math.cos(ang) * rad;
            const sy = p.y - t * colH + Math.sin(ang) * 7;
            if (step === 0) gCombat.moveTo(sx, sy);
            else gCombat.lineTo(sx, sy);
          }
          gCombat.strokePath();
        }
      } else if (fx.kind === 'dragonRune') {
        const rPx = (fx.radius || 1.9) * HALF_W * (0.75 + Math.sin(Math.min(1, prog * 2.5) * Math.PI * 0.5) * 0.25);
        const ratio = HALF_H / HALF_W;
        const rot = prog * 4.5;
        this.drawGlow(p.x, p.y + 1, rPx, rPx * ratio, 0xf97316, fade * 0.52, 36);
        this.drawDashedEllipse(gGround, p.x, p.y + 1, rPx * 0.92, rPx * 0.92 * ratio, rot, 10, 0.62, 3, 0xfde047, fade * 0.92);
        gGround.lineStyle(2.2, 0xf97316, fade * 0.9);
        for (let tri = 0; tri < 2; tri++) {
          gGround.beginPath();
          for (let k = 0; k < 3; k++) {
            const a = rot + (k * Math.PI * 2) / 3 + (tri * Math.PI) / 3;
            const rx = p.x + Math.cos(a) * rPx * 0.78;
            const ry = p.y + 1 + Math.sin(a) * rPx * 0.78 * ratio;
            if (k === 0) gGround.moveTo(rx, ry);
            else gGround.lineTo(rx, ry);
          }
          gGround.closePath();
          gGround.strokePath();
        }
      } else if (fx.kind === 'dragonPillar') {
        const colH = 148 * Math.min(1, prog * 2.1);
        const colW = 34 * (1 - prog * 0.35);
        this.drawBeam(p.x, p.y, colW, colH, 0xf97316, fade * 0.92, 24400);
        this.drawBeam(p.x, p.y, colW * 0.5, colH * 0.85, 0xfef08a, fade * 0.9, 24401);
        for (let strand = 0; strand < 2; strand++) {
          gCombat.lineStyle(strand === 0 ? 5.2 : 8.2, strand === 0 ? 0xfde047 : 0xef4444, fade * 0.9);
          gCombat.beginPath();
          for (let step = 0; step <= 22; step++) {
            const t = step / 22;
            const ang = t * Math.PI * 4.2 - prog * 9.5 + strand * Math.PI;
            const rad = 28 * (1 - t * 0.48);
            const sx = p.x + Math.cos(ang) * rad;
            const sy = p.y - t * colH + Math.sin(ang) * 8;
            if (step === 0) gCombat.moveTo(sx, sy);
            else gCombat.lineTo(sx, sy);
          }
          gCombat.strokePath();
        }
      } else if (fx.kind === 'ash') {
        const ashFade = clamp(fx.life / Math.max(0.1, fx.maxLife), 0, 1);
        const radX = (fx.radius || 3.0) * HALF_W;
        const radY = (fx.radius || 3.0) * HALF_H;
        this.drawGlow(p.x, p.y, radX * 0.9, radY * 0.9, 0xb43c0c, ashFade * 0.34, 34);
        const seed = fx.seed || 1.7;
        for (let k = 0; k < 10; k++) {
          const a = seed + k * 2.399;
          const d = 0.25 + ((k * 17) % 10) / 13;
          const ex = p.x + Math.cos(a) * radX * d;
          const ey = p.y + Math.sin(a) * radY * d - (1 - ashFade) * (8 + (k % 5) * 4);
          const alpha = ashFade * (0.45 + Math.sin(time * 12 + k) * 0.25);
          this.drawGlow(ex, ey, 4.5, 4.5, k % 3 === 0 ? 0xfde047 : 0xf97316, alpha, 24300);
        }
      } else if (fx.kind === 'bossCleave') {
        const cleaveFade = Math.sin(prog * Math.PI);
        const wAng = fx.worldAngle || 0;
        const halfSpan = 0.92;
        const r = fx.radius || 2.65;
        const drawArcPass = (col: number, lw: number, radMult: number, zLift: number, alpha: number) => {
          gCombat.lineStyle(lw, col, alpha);
          gCombat.beginPath();
          for (let s = 0; s <= 18; s++) {
            const u = s / 18;
            const a = wAng - halfSpan + halfSpan * 2 * u;
            const pt = isoToScreen(fx.wx + Math.cos(a) * r * radMult, fx.wy + Math.sin(a) * r * radMult);
            if (s === 0) gCombat.moveTo(pt.x, pt.y - zLift);
            else gCombat.lineTo(pt.x, pt.y - zLift);
          }
          gCombat.strokePath();
        };
        drawArcPass(0xdc2626, 20 * (1 - prog * 0.35), 0.96, 16, cleaveFade * 0.82);
        drawArcPass(0xf97316, 11 * (1 - prog * 0.3), 1.0, 20, cleaveFade * 0.92);
        drawArcPass(0xfef08a, 4.5, 1.03, 22, cleaveFade);
      }
    }
  }

  private renderProjectiles(gCombat: Phaser.GameObjects.Graphics, time: number): void {
    for (const p of projectiles) {
      if (p.kind === 'fireball') {
        const headIso = isoToScreen(p.wx, p.wy);
        const headX = headIso.x;
        const headY = headIso.y - (p.z || 0);

        let screenAng = p.lastScreenAng || 0;
        if (!p.impacted) {
          const destIso = isoToScreen(p.tx, p.ty);
          const sdx = destIso.x - headX;
          const sdy = destIso.y - (p.z || 0) - headY;
          if (Math.hypot(sdx, sdy) > 2) screenAng = Math.atan2(sdy, sdx);
        } else if (typeof p.dirX === 'number' && typeof p.dirY === 'number') {
          const sdx = (p.dirX - p.dirY) * HALF_W;
          const sdy = (p.dirX + p.dirY) * HALF_H;
          if (Math.hypot(sdx, sdy) > 0.01) screenAng = Math.atan2(sdy, sdx);
        }
        p.lastScreenAng = screenAng;
        const fadeAlpha = p.impacted ? clamp(p.fadeTimer / Math.max(0.05, p.fadeMax || 0.28), 0, 1) : 1;

        // Ground fire illumination
        this.drawGlow(headIso.x, headIso.y, 64, 30, 0xf97316, 0.42 * fadeAlpha, 36);

        // 3 Sweeping flame ribbons
        if (p.trail.length >= 2) {
          const perpX = -Math.sin(screenAng);
          const perpY = Math.cos(screenAng);
          const ribbonOffsets = [-16, 0, 16];
          for (let rIdx = 0; rIdx < ribbonOffsets.length; rIdx++) {
            const off = ribbonOffsets[rIdx];
            for (let i = 1; i < p.trail.length; i++) {
              const t0 = p.trail[i - 1];
              const t1 = p.trail[i];
              const pt0 = isoToScreen(t0.wx, t0.wy);
              const pt1 = isoToScreen(t1.wx, t1.wy);
              const frac = i / p.trail.length;
              const wv0 = Math.sin(time * 24 + i * 0.7 + rIdx * 2.1) * 5.5 * (1 - frac * 0.45);
              const wv1 = Math.sin(time * 24 + (i + 1) * 0.7 + rIdx * 2.1) * 5.5 * (1 - frac * 0.45);
              gCombat.lineStyle(
                (rIdx === 1 ? 6.5 : 4.8) * frac,
                rIdx === 1 ? 0xfde047 : 0xf97316,
                frac * (rIdx === 1 ? 0.56 : 0.46) * fadeAlpha
              );
              gCombat.lineBetween(
                pt0.x + perpX * (off * frac + wv0),
                pt0.y - (t0.z || 0) + perpY * (off * frac + wv0),
                pt1.x + perpX * (off * frac + wv1),
                pt1.y - (t1.z || 0) + perpY * (off * frac + wv1)
              );
            }
          }
        }

        const sp = vfxSprites.spamDragons;
        if (sp && sp.ready && this.textures.exists('vfx_spamDragons')) {
          const pop = clamp(p.age / 0.07, 0.58, 1.0);
          const pulse = 1 + Math.sin(time * 24 + p.age * 14) * 0.038;
          const sway = Math.sin(time * 20 + p.age * 16) * 3.4;
          const drawW = 152 * pop * pulse * 1.42;
          const drawH = (152 * pop * pulse * (sp.cropH / Math.max(1, sp.cropW))) * 0.84;
          const flipY = Math.abs(screenAng) > Math.PI * 0.5;
          const finalRot = screenAng + (flipY ? 0.42 : -0.42);
          const perpX = -Math.sin(screenAng);
          const perpY = Math.cos(screenAng);

          // Lagging additive golden motion-blur afterimage
          const ghost = this.spritePool.acquire('vfx_spamDragons');
          ghost
            .setOrigin(0.76, 0.5)
            .setPosition(
              headX - Math.cos(screenAng) * 26 + perpX * sway * 0.6,
              headY - Math.sin(screenAng) * 26 + perpY * sway * 0.6
            )
            .setDisplaySize(drawW * 1.04, drawH * 0.94)
            .setFlipY(flipY)
            .setRotation(finalRot)
            .setAlpha(0.26 * fadeAlpha)
            .setBlendMode(Phaser.BlendModes.ADD)
            .setDepth(24200);

          // Main Triple Golden Fire Dragons pass
          const main = this.spritePool.acquire('vfx_spamDragons');
          main
            .setOrigin(0.76, 0.5)
            .setPosition(headX + perpX * sway, headY + perpY * sway)
            .setDisplaySize(drawW, drawH)
            .setFlipY(flipY)
            .setRotation(finalRot)
            .setAlpha(0.98 * fadeAlpha)
            .setDepth(24205);

          // Additive fire bloom pass
          const bloom = this.spritePool.acquire('vfx_spamDragons');
          bloom
            .setOrigin(0.76, 0.5)
            .setPosition(headX + perpX * sway, headY + perpY * sway)
            .setDisplaySize(drawW, drawH)
            .setFlipY(flipY)
            .setRotation(finalRot)
            .setAlpha(0.36 * fadeAlpha)
            .setBlendMode(Phaser.BlendModes.ADD)
            .setDepth(24210);
        } else {
          this.drawGlow(headX, headY, 24, 24, 0xf97316, 0.9 * fadeAlpha, 24205);
          this.drawGlow(headX, headY, 10, 10, 0xfffbeb, fadeAlpha, 24210);
        }
      } else {
        // PHẦN LONG TRẢM — Undulating Serpentine Fire Dragon
        for (let i = 0; i < p.trail.length; i++) {
          const t = p.trail[i];
          const frac = (i + 1) / p.trail.length;
          const wave = Math.sin(time * 22 + i * 0.75) * 7 * (1 - frac * 0.25);
          const perpX = -Math.sin(p.angle || 0);
          const perpY = Math.cos(p.angle || 0);
          const pt = isoToScreen(t.wx, t.wy);
          const sx = pt.x + perpX * wave;
          const sy = pt.y - (t.z || 0) + perpY * wave * 0.5;
          const rad = 5 + frac * 11;
          this.drawGlow(sx, sy, rad * 1.4, rad * 1.4, i % 2 === 0 ? 0xf97316 : 0xfde047, 0.4 + frac * 0.55, 24200);
        }
        const headIso = isoToScreen(p.wx, p.wy);
        const hx = headIso.x;
        const hy = headIso.y - (p.z || 0);
        this.drawGlow(hx, hy, 28, 28, 0xdc2626, 0.85, 24205);
        this.drawGlow(hx, hy, 14, 14, 0xfffbeb, 1, 24210);
        gCombat.lineStyle(2, 0xfef08a, 1);
        gCombat.lineBetween(hx - 4, hy - 6, hx - 10, hy - 14);
        gCombat.lineBetween(hx + 4, hy - 6, hx + 10, hy - 14);
        gCombat.fillStyle(0xffffff, 1);
        gCombat.fillCircle(hx - 3, hy - 2, 2);
        gCombat.fillCircle(hx + 3, hy - 2, 2);
      }
    }
  }

  private renderParticles(): void {
    for (const pt of particles) {
      if (!isOnScreen(pt.wx, pt.wy, 40, 40)) continue;
      const p = isoToScreen(pt.wx, pt.wy);
      const alpha = clamp(pt.life / Math.max(0.05, pt.maxLife), 0, 1);
      const img = this.particlePool.acquire('fx_glow_orb');
      img.setPosition(p.x, p.y - (pt.z || 0));
      const sz = Math.max(4, pt.size * 3.4);
      img.setDisplaySize(sz, sz);
      img.setTint(cssToHex(pt.color, 0xfde047));
      img.setAlpha(alpha);
      img.setBlendMode(pt.additive === false ? Phaser.BlendModes.NORMAL : Phaser.BlendModes.ADD);
      img.setDepth(26000);
    }
  }

  private renderBiomeWeather(time: number, scrollX: number, scrollY: number): void {
    const mapId = worldState.activeMapId;
    const vw = Math.max(320, viewport.viewW);
    const vh = Math.max(240, viewport.viewH);
    const count = mapId === 'bang_phong' ? 36 : 26;

    for (let i = 0; i < count; i++) {
      const seedA = (i * 0.61803398875) % 1;
      const seedB = ((i * 1.32471795724) % 1);
      const speedVar = 0.65 + (i % 5) * 0.16;

      let sx = 0;
      let sy = 0;
      let col = 0xffffff;
      let sz = 8;
      let alpha = 0.65;
      let blend = Phaser.BlendModes.ADD;

      if (mapId === 'bang_phong') {
        // Gentle diagonal drifting snowflakes
        sx = ((seedA * vw + time * 26 * speedVar + Math.sin(time * 1.4 + i) * 18) % vw + vw) % vw;
        sy = ((seedB * vh + time * 52 * speedVar) % vh + vh) % vh;
        col = i % 3 === 0 ? 0xbae6fd : 0xffffff;
        sz = 5 + (i % 4) * 2.2;
        alpha = 0.72;
      } else if (mapId === 'tang_kiem') {
        // Falling autumn crimson & golden maple leaves
        sx = ((seedA * vw - time * 30 * speedVar + Math.sin(time * 2.1 + i * 1.7) * 24) % vw + vw) % vw;
        sy = ((seedB * vh + time * 34 * speedVar) % vh + vh) % vh;
        col = i % 3 === 0 ? 0xfacc15 : i % 2 === 0 ? 0xef4444 : 0xf97316;
        sz = 8 + (i % 3) * 2.5;
        alpha = 0.68;
        blend = Phaser.BlendModes.NORMAL;
      } else if (mapId === 'xich_diem') {
        // Rising glowing volcanic embers
        sx = ((seedA * vw + Math.sin(time * 2.2 + i) * 22) % vw + vw) % vw;
        sy = ((seedB * vh - time * 42 * speedVar) % vh + vh) % vh;
        col = i % 2 === 0 ? 0xfb923c : 0xfde047;
        sz = 6 + (i % 4) * 2;
        alpha = 0.55 + Math.sin(time * 5 + i) * 0.25;
      } else if (mapId === 'huyet_nguc') {
        // Eerie floating violet & crimson ghostfire wisps
        sx = ((seedA * vw + Math.sin(time * 1.1 + i * 2.3) * 32) % vw + vw) % vw;
        sy = ((seedB * vh - time * 18 * speedVar + Math.cos(time * 1.4 + i) * 16) % vh + vh) % vh;
        col = i % 3 === 0 ? 0xf43f5e : 0xc084fc;
        sz = 11 + (i % 4) * 3;
        alpha = 0.36 + Math.sin(time * 3.5 + i) * 0.2;
      } else if (mapId === 'thien_ma') {
        // Swirling crimson hellfire cinders
        sx = ((seedA * vw + time * 24 * speedVar + Math.sin(time * 3 + i) * 24) % vw + vw) % vw;
        sy = ((seedB * vh - time * 50 * speedVar) % vh + vh) % vh;
        col = i % 3 === 0 ? 0xfbbf24 : 0xef4444;
        sz = 7 + (i % 4) * 2.2;
        alpha = 0.6 + Math.sin(time * 6 + i) * 0.25;
      } else {
        // Mộc Khê Trấn: drifting soft cherry blossom petals & warm golden sun motes
        sx = ((seedA * vw + time * 18 * speedVar + Math.sin(time * 1.5 + i) * 20) % vw + vw) % vw;
        sy = ((seedB * vh + time * 20 * speedVar) % vh + vh) % vh;
        col = i % 3 === 0 ? 0xfef08a : 0xfbcfe8;
        sz = 7 + (i % 3) * 2;
        alpha = 0.52 + Math.sin(time * 2.5 + i) * 0.18;
      }

      const img = this.particlePool.acquire('fx_glow_orb');
      img.setPosition(scrollX + sx, scrollY + sy);
      img.setDisplaySize(sz, sz);
      img.setTint(col);
      img.setAlpha(clamp(alpha, 0.1, 0.92));
      img.setBlendMode(blend);
      img.setDepth(26500);
    }
  }
}

let phaserGameInstance: Phaser.Game | null = null;

export function startPhaserEngine(callbacks: PhaserEngineCallbacks): Phaser.Game {
  engineCallbacks = callbacks;
  if (phaserGameInstance) return phaserGameInstance;

  const config: Phaser.Types.Core.GameConfig = {
    type: Phaser.AUTO,
    parent: 'phaser-root',
    width: window.innerWidth,
    height: window.innerHeight,
    backgroundColor: getCurrentMapDef().baseBg || '#2d4426',
    antialias: true,
    powerPreference: 'high-performance',
    banner: false,
    audio: { noAudio: true },
    scale: {
      mode: Phaser.Scale.RESIZE,
      autoCenter: Phaser.Scale.NO_CENTER,
    },
    render: {
      pixelArt: false,
      roundPixels: false,
      antialias: true,
    },
    scene: [WorldScene],
  };

  phaserGameInstance = new Phaser.Game(config);
  return phaserGameInstance;
}
