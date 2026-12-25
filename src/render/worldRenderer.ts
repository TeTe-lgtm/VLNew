import { HALF_H, HALF_W, MAP_SIZE } from '../shared/constants';
import { clamp, dist } from '../shared/isoMath';
import { RARITY_META } from '../shared/items';
import { STORY_CHAPTERS } from '../shared/quests';
import {
  bossPoses,
  camera,
  clickIndicators,
  ctx,
  entitySprites,
  floatingTexts,
  getCampCenter,
  getCurrentMapDef,
  getDerivedStats,
  getTownCenter,
  groundLoots,
  groundTex,
  heroPoses,
  hooks,
  ICON_ART_CANVASES,
  mctx,
  minimapCanvas,
  minimapTerrainCache,
  monsters,
  npcs,
  npcSprites,
  particles,
  projectiles,
  props,
  shockwaves,
  state,
  tiles,
  tileSprites,
  vfxEffects,
  vfxSprites,
  viewport,
  worldState,
} from '../engine/runtime';
import { canvasToWorld, isOnScreen, worldToCanvas } from '../engine/updateLoop';
import { getTintedSpriteCanvas } from './assetManager';
import { drawCachedSoftShadow } from './shadowCache';

const sceneDrawables: Array<{ depth: number; draw: () => void }> = [];

function drawFeatheredDirtPaths() {
  // Soft hand-painted winding dirt roads connecting Mộc Khê Trấn <-> Đồng Cỏ Hoang <-> Hắc Phong Trại
  const routes = [
    // Main road SW -> Center -> NE
    [[20, 49], [23.5, 43.2], [26.2, 38], [28.2, 34], [30, 30], [33.5, 25], [37, 20], [40.5, 15.5], [44, 11]],
    // West hunting trail into Đồng Cỏ Hoang
    [[30, 30], [22.5, 29.6], [15, 29]],
    // East hunting trail into Thiết Nha Trư meadows
    [[30, 30], [36, 33.6], [42, 37]]
  ];

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const passes = [
    { wMain: 84, wSub: 60, color: 'rgba(138, 102, 58, 0.14)' },
    { wMain: 56, wSub: 40, color: 'rgba(148, 111, 65, 0.22)' },
    { wMain: 32, wSub: 22, color: 'rgba(166, 129, 79, 0.20)' }
  ];

  for (const pass of passes) {
    ctx.strokeStyle = pass.color;
    routes.forEach((pts, rIdx) => {
      ctx.lineWidth = rIdx === 0 ? pass.wMain : pass.wSub;
      ctx.beginPath();
      for (let i = 0; i < pts.length; i++) {
        const p = worldToCanvas(pts[i][0], pts[i][1]);
        if (i === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      }
      ctx.stroke();
    });
  }

  // Soft earthy crossroad plaza blend at Đồng Cỏ Hoang center (30, 30)
  const cp = worldToCanvas(30, 30);
  if (cp.x > -240 && cp.x < viewport.viewW + 240 && cp.y > -160 && cp.y < viewport.viewH + 160) {
    ctx.save();
    ctx.translate(cp.x, cp.y);
    ctx.scale(1, 0.5);
    const cg = ctx.createRadialGradient(0, 0, 26, 0, 0, 150);
    cg.addColorStop(0, 'rgba(154, 118, 70, 0.34)');
    cg.addColorStop(0.65, 'rgba(142, 106, 62, 0.16)');
    cg.addColorStop(1, 'rgba(142, 106, 62, 0)');
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.arc(0, 0, 150, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

function renderVisibleTerrain() {
  // Seamless Full-Viewport Terrain (Map-Aware across all 6 maps)
  let activeBaseTex = groundTex.grass;
  if ((worldState.activeMapId === 'xich_diem' || worldState.activeMapId === 'huyet_nguc' || worldState.activeMapId === 'thien_ma') && groundTex.volcanic && groundTex.volcanic.ready && groundTex.volcanic.pattern) {
    activeBaseTex = groundTex.volcanic;
  } else if ((worldState.activeMapId === 'tang_kiem' || worldState.activeMapId === 'bang_phong') && groundTex.tangkiem && groundTex.tangkiem.ready && groundTex.tangkiem.pattern) {
    activeBaseTex = groundTex.tangkiem;
  }

  if (activeBaseTex && activeBaseTex.ready && activeBaseTex.pattern) {
    const c0 = worldToCanvas(0, 0);
    const c1 = worldToCanvas(MAP_SIZE, 0);
    const c2 = worldToCanvas(MAP_SIZE, MAP_SIZE);
    const c3 = worldToCanvas(0, MAP_SIZE);

    // 1. Edge-to-Edge Seamless Map Ground Base locked to world camera
    const offX = viewport.viewW * 0.5 - camera.x + camera.shakeX;
    const offY = viewport.viewH * 0.5 - camera.y + camera.shakeY;
    ctx.save();
    ctx.translate(offX, offY);
    ctx.fillStyle = activeBaseTex.pattern;
    ctx.fillRect(-offX - 16, -offY - 16, viewport.viewW + 32, viewport.viewH + 32);
    if (worldState.activeMapId === 'huyet_nguc') {
      ctx.fillStyle = 'rgba(42, 10, 48, 0.34)';
      ctx.fillRect(-offX - 16, -offY - 16, viewport.viewW + 32, viewport.viewH + 32);
    } else if (worldState.activeMapId === 'bang_phong') {
      ctx.fillStyle = 'rgba(14, 52, 92, 0.34)';
      ctx.fillRect(-offX - 16, -offY - 16, viewport.viewW + 32, viewport.viewH + 32);
    } else if (worldState.activeMapId === 'thien_ma') {
      ctx.fillStyle = 'rgba(92, 12, 10, 0.32)';
      ctx.fillRect(-offX - 16, -offY - 16, viewport.viewW + 32, viewport.viewH + 32);
    }
    ctx.restore();

    // Soft natural atmosphere shade outside playable 60x60 border
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, viewport.viewW, viewport.viewH);
    ctx.moveTo(c0.x, c0.y);
    ctx.lineTo(c3.x, c3.y);
    ctx.lineTo(c2.x, c2.y);
    ctx.lineTo(c1.x, c1.y);
    ctx.closePath();
    ctx.fillStyle = worldState.activeMapId === 'thien_ma'
      ? 'rgba(56, 8, 8, 0.54)'
      : (worldState.activeMapId === 'bang_phong'
        ? 'rgba(10, 28, 48, 0.48)'
        : (worldState.activeMapId === 'huyet_nguc'
          ? 'rgba(34, 8, 42, 0.52)'
          : (worldState.activeMapId === 'xich_diem'
            ? 'rgba(38, 14, 10, 0.44)'
            : (worldState.activeMapId === 'tang_kiem' ? 'rgba(20, 24, 34, 0.42)' : 'rgba(20, 32, 18, 0.36)'))));
    ctx.fill('evenodd');
    ctx.restore();

    // 2. Inside playable 60x60 world: feathered roads + Mộc Khê Trấn + Hắc Phong Trại
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(c0.x, c0.y);
    ctx.lineTo(c1.x, c1.y);
    ctx.lineTo(c2.x, c2.y);
    ctx.lineTo(c3.x, c3.y);
    ctx.closePath();
    ctx.clip();

    drawFeatheredDirtPaths();

    if (groundTex.town.ready && groundTex.town.patchCanvas) {
      const tp = worldToCanvas(getTownCenter().wx, getTownCenter().wy);
      const hw = groundTex.town.halfW;
      const hh = groundTex.town.halfH;
      if (tp.x + hw >= 0 && tp.x - hw <= viewport.viewW && tp.y + hh >= 0 && tp.y - hh <= viewport.viewH) {
        ctx.drawImage(groundTex.town.patchCanvas, Math.round(tp.x - hw), Math.round(tp.y - hh));
      }
    }

    if (groundTex.boss.ready && groundTex.boss.patchCanvas) {
      const bp = worldToCanvas(getCampCenter().wx, getCampCenter().wy);
      const hw = groundTex.boss.halfW;
      const hh = groundTex.boss.halfH;
      if (bp.x + hw >= 0 && bp.x - hw <= viewport.viewW && bp.y + hh >= 0 && bp.y - hh <= viewport.viewH) {
        ctx.drawImage(groundTex.boss.patchCanvas, Math.round(bp.x - hw), Math.round(bp.y - hh));
      }
    }

    ctx.restore();
    return;
  }

  // Instant grid-free fallback during initial ~30ms texture decode
  const cTL = canvasToWorld(0, 0);
  const cTR = canvasToWorld(viewport.viewW, 0);
  const cBR = canvasToWorld(viewport.viewW, viewport.viewH);
  const cBL = canvasToWorld(0, viewport.viewH);

  const minX = clamp(Math.floor(Math.min(cTL.wx, cTR.wx, cBR.wx, cBL.wx)) - 2, 0, MAP_SIZE - 1);
  const maxX = clamp(Math.ceil(Math.max(cTL.wx, cTR.wx, cBR.wx, cBL.wx)) + 2, 0, MAP_SIZE - 1);
  const minY = clamp(Math.floor(Math.min(cTL.wy, cTR.wy, cBR.wy, cBL.wy)) - 2, 0, MAP_SIZE - 1);
  const maxY = clamp(Math.ceil(Math.max(cTL.wy, cTR.wy, cBR.wy, cBL.wy)) + 2, 0, MAP_SIZE - 1);

  const offX = HALF_W + 4;
  const offY = HALF_H + 6;

  for (let y = minY; y <= maxY; y++) {
    const row = tiles[y];
    for (let x = minX; x <= maxX; x++) {
      const p = worldToCanvas(x, y);
      if (p.x < -offX - 8 || p.x > viewport.viewW + offX + 8 || p.y < -offY - 8 || p.y > viewport.viewH + offY + 8) continue;
      const t = row[x];
      const sprite = tileSprites[t.type][t.variant];
      ctx.drawImage(sprite, Math.round(p.x - offX), Math.round(p.y - offY));
    }
  }
}

// Soft feathered oval ground shadow helper for isometric depth
function drawSoftShadow(x: number, y: number, rx: number, ry: number, alpha = 0.44) {
  drawCachedSoftShadow(ctx, x, y, rx, ry, alpha);
}

function drawTree(prop, time) {
  const p = worldToCanvas(prop.wx, prop.wy);
  const s = prop.scale;
  const swayShear = Math.sin(time * 1.35 + prop.phase) * 0.022;

  // Fade tree canopy slightly if hero stands directly behind it
  const h = state.hero;
  const heroBehind =
    (h.wx + h.wy) < (prop.wx + prop.wy) &&
    Math.abs((h.wx - h.wy) - (prop.wx - prop.wy)) < 2.3 &&
    dist(h.wx, h.wy, prop.wx, prop.wy) < 3.2;

  ctx.save();
  if (heroBehind) ctx.globalAlpha = 0.48;

  // Layered oval canopy shadow + grounded trunk contact shadow beneath roots
  drawSoftShadow(p.x + 8 * s, p.y + 4 * s, 48 * s, 22 * s, 0.44);
  drawSoftShadow(p.x, p.y + 2 * s, 21 * s, 9.5 * s, 0.54);

  const sp = entitySprites.tree;
  if (sp && sp.ready && sp.canvas) {
    const targetH = 148 * s;
    const targetW = targetH * (sp.cropW / sp.cropH);
    const flipX = (prop.phase % 2 > 1) ? -1 : 1;
    ctx.save();
    ctx.translate(p.x, p.y + 11 * s);
    // Gentle natural wind sway keeping roots anchored to the soil
    ctx.transform(flipX, 0, swayShear, 1, 0, 0);
    ctx.drawImage(
      sp.canvas,
      sp.cropX,
      sp.cropY,
      sp.cropW,
      sp.cropH,
      -targetW * sp.footAnchorX,
      -targetH,
      targetW,
      targetH
    );
    ctx.restore();
  }

  ctx.restore();
}

function drawRock(prop) {
  const p = worldToCanvas(prop.wx, prop.wy);
  const s = prop.scale;
  drawSoftShadow(p.x + 3 * s, p.y + 3 * s, 23 * s, 11.5 * s, 0.42);

  ctx.fillStyle = '#5a605b';
  ctx.beginPath();
  ctx.moveTo(p.x - 16 * s, p.y + 2 * s);
  ctx.lineTo(p.x - 10 * s, p.y - 12 * s);
  ctx.lineTo(p.x + 5 * s, p.y - 15 * s);
  ctx.lineTo(p.x + 17 * s, p.y - 2 * s);
  ctx.lineTo(p.x + 11 * s, p.y + 6 * s);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#7c847d';
  ctx.beginPath();
  ctx.moveTo(p.x - 10 * s, p.y - 12 * s);
  ctx.lineTo(p.x + 5 * s, p.y - 15 * s);
  ctx.lineTo(p.x + 7 * s, p.y - 4 * s);
  ctx.lineTo(p.x - 8 * s, p.y - 2 * s);
  ctx.closePath();
  ctx.fill();
}

function drawLantern(prop, time) {
  const p = worldToCanvas(prop.wx, prop.wy);
  const flicker = 0.85 + Math.sin(time * 9 + prop.phase) * 0.15;
  drawSoftShadow(p.x + 2, p.y + 2, 13, 6.5, 0.38);

  if (prop.fire) {
    // Hắc Phong Trại iron stronghold fire brazier
    const grd = ctx.createRadialGradient(p.x, p.y - 24, 2, p.x, p.y - 24, 40 * flicker);
    grd.addColorStop(0, 'rgba(239, 68, 68, 0.44)');
    grd.addColorStop(0.55, 'rgba(249, 115, 22, 0.22)');
    grd.addColorStop(1, 'rgba(239, 68, 68, 0)');
    ctx.fillStyle = grd;
    ctx.beginPath();
    ctx.arc(p.x, p.y - 24, 40 * flicker, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#292524';
    ctx.fillRect(p.x - 3, p.y - 20, 6, 20);
    ctx.fillStyle = '#1c1917';
    ctx.beginPath();
    ctx.moveTo(p.x - 10, p.y - 23);
    ctx.lineTo(p.x + 10, p.y - 23);
    ctx.lineTo(p.x + 6, p.y - 16);
    ctx.lineTo(p.x - 6, p.y - 16);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#78716c';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Flickering crimson-gold flame
    const fH = 12 + Math.sin(time * 13 + prop.phase) * 3;
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.moveTo(p.x - 6, p.y - 22);
    ctx.quadraticCurveTo(p.x - 2, p.y - 24 - fH, p.x, p.y - 24 - fH);
    ctx.quadraticCurveTo(p.x + 3, p.y - 24 - fH * 0.7, p.x + 6, p.y - 22);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.moveTo(p.x - 3, p.y - 22);
    ctx.quadraticCurveTo(p.x, p.y - 22 - fH * 0.72, p.x + 3, p.y - 22);
    ctx.closePath();
    ctx.fill();
    return;
  }

  // Warm lantern glow on ground (Mộc Khê Trấn & Crossroad)
  const grd = ctx.createRadialGradient(p.x, p.y - 22, 2, p.x, p.y - 22, 34 * flicker);
  grd.addColorStop(0, 'rgba(251, 191, 36, 0.38)');
  grd.addColorStop(1, 'rgba(251, 191, 36, 0)');
  ctx.fillStyle = grd;
  ctx.beginPath();
  ctx.arc(p.x, p.y - 22, 34 * flicker, 0, Math.PI * 2);
  ctx.fill();

  // Stone pillar
  ctx.fillStyle = '#6c6860';
  ctx.fillRect(p.x - 4, p.y - 22, 8, 22);
  ctx.fillStyle = '#524e47';
  ctx.fillRect(p.x - 7, p.y - 3, 14, 5);
  // Lantern chamber
  ctx.fillStyle = '#fef08a';
  ctx.fillRect(p.x - 4, p.y - 29, 8, 7);
  // Pagoda cap
  ctx.fillStyle = '#47433c';
  ctx.beginPath();
  ctx.moveTo(p.x - 10, p.y - 29);
  ctx.lineTo(p.x, p.y - 37);
  ctx.lineTo(p.x + 10, p.y - 29);
  ctx.closePath();
  ctx.fill();
}

function drawFence(prop) {
  const p = worldToCanvas(prop.wx, prop.wy);
  drawSoftShadow(p.x, p.y + 3, 20, 8, 0.34);

  const dirX = Math.cos(prop.angle || 0);
  const span = Math.abs(dirX) > 0.45 ? 16 : 11;
  // Two weathered timber fence posts
  ctx.fillStyle = '#5a3b20';
  ctx.fillRect(p.x - span - 2.5, p.y - 22, 5, 24);
  ctx.fillRect(p.x + span - 2.5, p.y - 22, 5, 24);
  ctx.fillStyle = '#78502d';
  ctx.fillRect(p.x - span - 1.5, p.y - 22, 2, 23);
  ctx.fillRect(p.x + span - 1.5, p.y - 22, 2, 23);

  // Twin horizontal wooden rails
  ctx.fillStyle = '#6b4625';
  ctx.fillRect(p.x - span - 3, p.y - 17, span * 2 + 6, 3.6);
  ctx.fillRect(p.x - span - 3, p.y - 9, span * 2 + 6, 3.6);
  ctx.strokeStyle = '#3b2411';
  ctx.lineWidth = 1;
  ctx.strokeRect(p.x - span - 3, p.y - 17, span * 2 + 6, 3.6);
  ctx.strokeRect(p.x - span - 3, p.y - 9, span * 2 + 6, 3.6);
}

function drawCliff(prop) {
  const p = worldToCanvas(prop.wx, prop.wy);
  const s = prop.scale || 1.15;
  drawSoftShadow(p.x + 5 * s, p.y + 6 * s, 38 * s, 17 * s, 0.52);

  // Dark jagged crag body
  ctx.fillStyle = '#2d282e';
  ctx.beginPath();
  ctx.moveTo(p.x - 30 * s, p.y + 4 * s);
  ctx.lineTo(p.x - 24 * s, p.y - 28 * s);
  ctx.lineTo(p.x - 9 * s, p.y - 44 * s);
  ctx.lineTo(p.x + 8 * s, p.y - 48 * s);
  ctx.lineTo(p.x + 23 * s, p.y - 30 * s);
  ctx.lineTo(p.x + 31 * s, p.y + 2 * s);
  ctx.lineTo(p.x + 14 * s, p.y + 10 * s);
  ctx.lineTo(p.x - 16 * s, p.y + 9 * s);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#18141a';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Chiseled sunlit top-left ridge facet
  ctx.fillStyle = '#48414a';
  ctx.beginPath();
  ctx.moveTo(p.x - 24 * s, p.y - 28 * s);
  ctx.lineTo(p.x - 9 * s, p.y - 44 * s);
  ctx.lineTo(p.x + 8 * s, p.y - 48 * s);
  ctx.lineTo(p.x + 4 * s, p.y - 22 * s);
  ctx.lineTo(p.x - 14 * s, p.y - 14 * s);
  ctx.closePath();
  ctx.fill();

  // Dark fissure cracks
  ctx.strokeStyle = 'rgba(12, 10, 14, 0.72)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(p.x - 6 * s, p.y - 36 * s);
  ctx.lineTo(p.x - 2 * s, p.y - 16 * s);
  ctx.lineTo(p.x + 7 * s, p.y - 4 * s);
  ctx.stroke();
}

function drawStele(prop) {
  const p = worldToCanvas(prop.wx, prop.wy);
  const text = prop.label || 'Bãi Luyện Công';
  drawSoftShadow(p.x, p.y + 3, 15, 7, 0.34);

  ctx.fillStyle = '#5c442c';
  ctx.fillRect(p.x - 3, p.y - 34, 6, 34);
  ctx.font = 'bold 9.5px Georgia, serif';
  const bw = Math.max(60, Math.ceil(ctx.measureText(text).width) + 14);
  ctx.fillStyle = '#3a2716';
  ctx.strokeStyle = '#b99352';
  ctx.lineWidth = 1.2;
  ctx.fillRect(p.x - bw * 0.5, p.y - 45, bw, 18);
  ctx.strokeRect(p.x - bw * 0.5, p.y - 45, bw, 18);

  ctx.fillStyle = '#f5cd6a';
  ctx.textAlign = 'center';
  ctx.fillText(text, p.x, p.y - 32.5);
}

function drawTownStation(pr, time) {
  const p = worldToCanvas(pr.wx, pr.wy);
  const isForge = pr.kind === 'forgeStation';
  const sp = isForge ? npcSprites.forgeStation : npcSprites.apothecaryStall;

  ctx.save();
  // Grounded wide soft shadow beneath workshop
  drawSoftShadow(p.x, p.y + 6, isForge ? 58 : 64, isForge ? 27 : 30, 0.50);

  if (isForge) {
    // Warm flickering orange forge firelight cast onto nearby stone tiles
    const flicker = 0.88 + Math.sin(time * 9.5) * 0.08 + Math.sin(time * 17.3) * 0.04;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const fg = ctx.createRadialGradient(p.x - 10, p.y - 18, 6, p.x - 10, p.y - 18, 84 * flicker);
    fg.addColorStop(0, `rgba(251, 146, 60, ${(0.28 * flicker).toFixed(3)})`);
    fg.addColorStop(0.55, `rgba(234, 88, 12, ${(0.14 * flicker).toFixed(3)})`);
    fg.addColorStop(1, 'rgba(234, 88, 12, 0)');
    ctx.fillStyle = fg;
    ctx.beginPath();
    ctx.ellipse(p.x - 10, p.y - 14, 84 * flicker, 46 * flicker, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  if (sp && sp.ready && sp.canvas) {
    const targetH = isForge ? 142 : 156;
    const targetW = targetH * (sp.cropW / sp.cropH);
    const drawY = -targetH * (sp.footRatioY || 0.96);
    ctx.drawImage(
      sp.canvas,
      sp.cropX, sp.cropY, sp.cropW, sp.cropH,
      p.x - targetW * 0.5, p.y + 8 + drawY, targetW, targetH
    );
  }

  if (isForge) {
    // Live blazing fire shimmer inside the furnace pit + rising glowing forge embers
    const pulse = 0.85 + Math.sin(time * 11.2) * 0.15;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const pitG = ctx.createRadialGradient(p.x - 15, p.y - 68, 2, p.x - 15, p.y - 68, 22 * pulse);
    pitG.addColorStop(0, 'rgba(255, 250, 210, 0.72)');
    pitG.addColorStop(0.45, 'rgba(251, 146, 60, 0.45)');
    pitG.addColorStop(1, 'rgba(234, 88, 12, 0)');
    ctx.fillStyle = pitG;
    ctx.beginPath();
    ctx.arc(p.x - 15, p.y - 68, 22 * pulse, 0, Math.PI * 2);
    ctx.fill();

    for (let i = 0; i < 4; i++) {
      const cyc = (time * 0.75 + i * 0.25) % 1;
      const ex = p.x - 14 + Math.sin(time * 3.8 + i * 2.1) * (5 + cyc * 8);
      const ey = p.y - 72 - cyc * 44;
      ctx.fillStyle = i % 2 === 0
        ? `rgba(253, 224, 71, ${((1 - cyc) * 0.88).toFixed(3)})`
        : `rgba(249, 115, 22, ${((1 - cyc) * 0.82).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(ex, ey, 1.5 + (1 - cyc) * 1.4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  } else {
    // Warm pulsing halos around the two red paper lanterns on the Apothecary Stall
    const lPulse = 0.88 + Math.sin(time * 4.2) * 0.12;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const [lx, ly] of [[p.x - 11, p.y - 68], [p.x + 52, p.y - 88]]) {
      const lg = ctx.createRadialGradient(lx, ly, 2, lx, ly, 22 * lPulse);
      lg.addColorStop(0, 'rgba(255, 226, 150, 0.48)');
      lg.addColorStop(0.55, 'rgba(249, 115, 22, 0.22)');
      lg.addColorStop(1, 'rgba(239, 68, 68, 0)');
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.arc(lx, ly, 22 * lPulse, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
  ctx.restore();
}

function drawNpc(npc, time) {
  const p = worldToCanvas(npc.wx, npc.wy);
  const isApothecary = npc.kind === 'apothecary';
  const isBlacksmith = npc.kind === 'blacksmith';
  const isXaPhu = npc.kind === 'xaphu';
  const isStoryElder = npc.kind === 'story_elder';
  const sp = isApothecary ? npcSprites.apothecary : (isBlacksmith ? npcSprites.blacksmith : null);
  const phaseOff = isApothecary ? 0 : (isBlacksmith ? 1.7 : (isXaPhu ? 3.1 : 4.5));
  const bob = Math.sin(time * 2.4 + phaseOff) * 1.1;
  const breathe = Math.sin(time * 2.4 + phaseOff) * 0.013;
  const pulse = 0.75 + Math.sin(time * 3.4) * 0.25;
  const npcH = isApothecary ? 90 : (isBlacksmith ? 95 : 86);

  ctx.save();
  drawSoftShadow(p.x, p.y + 3, 24, 11, 0.52);

  // Distinct interactive circle beneath feet per NPC role
  ctx.strokeStyle = isApothecary
    ? `rgba(52, 211, 153, ${0.42 + pulse * 0.35})`
    : (isXaPhu
      ? `rgba(56, 189, 248, ${0.48 + pulse * 0.38})`
      : (isStoryElder
        ? `rgba(250, 204, 21, ${0.52 + pulse * 0.38})`
        : `rgba(251, 191, 36, ${0.42 + pulse * 0.35})`));
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.ellipse(p.x, p.y + 2, 22, 10.5, 0, 0, Math.PI * 2);
  ctx.stroke();

  if (sp && sp.ready && sp.canvas) {
    const targetW = npcH * (sp.cropW / sp.cropH);
    const drawOffsetY = -npcH * (sp.footRatioY || 0.98);
    ctx.save();
    ctx.translate(p.x, p.y + 4);
    ctx.scale(1 - breathe * 0.35, 1 + breathe);
    ctx.drawImage(
      sp.canvas,
      sp.cropX, sp.cropY, sp.cropW, sp.cropH,
      -targetW * sp.footAnchorX, drawOffsetY, targetW, npcH
    );
    ctx.restore();

    // Subtle luminous jade shimmer on Apothecary's elixir vial
    if (isApothecary) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const vg = ctx.createRadialGradient(p.x + 19, p.y - 54, 1, p.x + 19, p.y - 54, 12);
      vg.addColorStop(0, `rgba(110, 231, 183, ${(0.40 + pulse * 0.25).toFixed(3)})`);
      vg.addColorStop(1, 'rgba(52, 211, 153, 0)');
      ctx.fillStyle = vg;
      ctx.beginPath();
      ctx.arc(p.x + 19, p.y - 54, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  } else if (isXaPhu) {
    // Xa Phu Dịch Chuyển: Indigo-gold silk travel cloak, bamboo hat & travel lantern staff
    ctx.save();
    ctx.translate(p.x, p.y + bob * 0.7);
    // Indigo travel cloak
    const robeG = ctx.createLinearGradient(-14, -56, 14, 2);
    robeG.addColorStop(0, '#1e3a8a');
    robeG.addColorStop(1, '#0f172a');
    ctx.fillStyle = robeG;
    ctx.beginPath();
    ctx.moveTo(-16, 2);
    ctx.lineTo(-11, -44);
    ctx.lineTo(11, -44);
    ctx.lineTo(16, 2);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    // Gold sash
    ctx.fillStyle = '#eab308';
    ctx.fillRect(-11, -26, 22, 5);
    // Head
    ctx.fillStyle = '#f3cba5';
    ctx.beginPath();
    ctx.arc(0, -52, 8.2, 0, Math.PI * 2);
    ctx.fill();
    // Classic Wuxia conical bamboo hat (Nón lá giang hồ)
    ctx.fillStyle = '#b45309';
    ctx.beginPath();
    ctx.moveTo(-20, -54);
    ctx.lineTo(0, -69);
    ctx.lineTo(20, -54);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#fde68a';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    // Travel signpost banner with cyan teleport lantern
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(16, 2);
    ctx.lineTo(18, -72);
    ctx.stroke();
    ctx.fillStyle = '#0284c7';
    ctx.fillRect(18, -68, 16, 22);
    ctx.strokeStyle = '#bae6fd';
    ctx.lineWidth = 1;
    ctx.strokeRect(18, -68, 16, 22);
    ctx.fillStyle = '#e0f2fe';
    ctx.font = 'bold 9px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('DỊCH', 26, -54);
    ctx.restore();
  } else if (isStoryElder) {
    // Lý Trưởng Lão (Sơn Hà Xã Tắc): Crimson-gold scholar robes, white beard & floating imperial scroll
    ctx.save();
    ctx.translate(p.x, p.y + bob * 0.7);
    const elderG = ctx.createLinearGradient(-15, -58, 15, 2);
    elderG.addColorStop(0, '#991b1b');
    elderG.addColorStop(1, '#450a0a');
    ctx.fillStyle = elderG;
    ctx.beginPath();
    ctx.moveTo(-17, 2);
    ctx.lineTo(-12, -46);
    ctx.lineTo(12, -46);
    ctx.lineTo(17, 2);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    // Gold brocade center strip
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(-3, -44, 6, 44);
    // Head & Topknot
    ctx.fillStyle = '#f3cba5';
    ctx.beginPath();
    ctx.arc(0, -55, 8.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.arc(0, -64, 4.5, 0, Math.PI * 2);
    ctx.fill();
    // Long white martial sage beard
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.moveTo(-5, -49);
    ctx.lineTo(0, -34);
    ctx.lineTo(5, -49);
    ctx.closePath();
    ctx.fill();
    // Glowing Golden Scroll in hand
    ctx.fillStyle = '#fde047';
    ctx.fillRect(10, -40, 12, 16);
    ctx.strokeStyle = '#b45309';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(10, -40, 12, 16);
    ctx.restore();
  } else if (isApothecary) {
    ctx.fillStyle = '#0f4c45';
    ctx.beginPath();
    ctx.moveTo(p.x - 13, p.y + 1);
    ctx.lineTo(p.x - 10, p.y - 26 + bob);
    ctx.lineTo(p.x + 10, p.y - 26 + bob);
    ctx.lineTo(p.x + 13, p.y + 1);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#f3cba5';
    ctx.beginPath();
    ctx.arc(p.x, p.y - 34 + bob, 7.2, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.fillStyle = '#7c2d12';
    ctx.beginPath();
    ctx.moveTo(p.x - 14, p.y + 1);
    ctx.lineTo(p.x - 12, p.y - 28 + bob);
    ctx.lineTo(p.x + 12, p.y - 28 + bob);
    ctx.lineTo(p.x + 14, p.y + 1);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#e4ad82';
    ctx.beginPath();
    ctx.arc(p.x, p.y - 35 + bob, 7.6, 0, Math.PI * 2);
    ctx.fill();
  }

  // Storyline Quest Marker (? when ready to claim, ! when chapter active) above Lý Trưởng Lão
  if (isStoryElder) {
    const st = hooks.ensureHeroStory();
    if (!st.completed && st.chapter < STORY_CHAPTERS.length) {
      const prog = hooks.getStoryChapterStatus(st.chapter);
      const qMark = prog.done ? '?' : '!';
      const qY = p.y - npcH - 42 + Math.sin(time * 5.2) * 3.5;
      ctx.save();
      ctx.font = 'bold 20px "Georgia", serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = prog.done ? '#4ade80' : '#fde047';
      ctx.strokeStyle = 'rgba(0,0,0,0.85)';
      ctx.lineWidth = 3;
      ctx.strokeText(qMark, p.x, qY);
      ctx.fillText(qMark, p.x, qY);
      ctx.restore();
    }
  }

  // Crisp clickable NPC Nameplate raised cleanly above the 2D NPC sprite head
  const label = `[NPC] ${npc.name}`;
  ctx.font = 'bold 11.5px "Segoe UI", Tahoma, sans-serif';
  const tw = ctx.measureText(label).width;
  const bx = p.x - tw * 0.5 - 7;
  const by = p.y - npcH - 26 + bob * 0.4;
  ctx.fillStyle = 'rgba(12, 18, 22, 0.86)';
  ctx.fillRect(bx, by, tw + 14, 19);
  ctx.strokeStyle = isApothecary ? '#34d399' : (isXaPhu ? '#38bdf8' : (isStoryElder ? '#facc15' : '#fbbf24'));
  ctx.lineWidth = 1.1;
  ctx.strokeRect(bx, by, tw + 14, 19);

  ctx.textAlign = 'center';
  ctx.fillStyle = isApothecary ? '#6ee7b7' : (isXaPhu ? '#7dd3fc' : (isStoryElder ? '#fef08a' : '#fde047'));
  ctx.fillText(label, p.x, by + 13.5);

  ctx.font = '10px "Segoe UI", Tahoma, sans-serif';
  ctx.fillStyle = 'rgba(226, 232, 240, 0.88)';
  ctx.fillText(npc.title, p.x, by - 4);
  ctx.restore();
}

// 8-Direction Isometric Angle Converter (matches Three.js Orthographic Baker rows 0..7)
// 0:S (+90°), 1:SW (+135°), 2:W (180°), 3:NW (-135°), 4:N (-90°), 5:NE (-45°), 6:E (0°), 7:SE (+45°)

function drawHero(time) {
  const h = state.hero;
  const p = worldToCanvas(h.wx, h.wy);
  const isRunning = !!h.isRunning;

  // True Isometric 4-Direction Projection:
  // screenX = (dx - dy): >0 Right, <0 Left | screenY = (dx + dy): >0 Front/Down, <0 Back/Up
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

  ctx.save();
  if (h.dead) ctx.globalAlpha = 0.45;

  // Grounded feathered oval drop shadow directly beneath hero's feet
  drawSoftShadow(p.x, p.y + 3, 24, 11.5, 0.56);

  // Rotating golden aura ring beneath hero when wielding Tuyệt Phẩm/Truyền Thế OR Weapon Refine +7 / +10
  const wRef = (h.equipped.weapon && h.equipped.weapon.refine) || 0;
  const hasGoldWeapon = (h.equipped.weapon && (h.equipped.weapon.rarity === 'gold' || h.equipped.weapon.rarity === 'mythic')) || wRef >= 7;
  if (hasGoldWeapon) {
    const isRef10 = wRef >= 10;
    const isRef7 = wRef >= 7;
    ctx.save();
    ctx.translate(p.x, p.y + 2);
    ctx.scale(1, 0.5);
    ctx.rotate(time * (isRef10 ? 2.7 : 1.9));
    ctx.strokeStyle = isRef10 ? 'rgba(249, 115, 22, 0.96)' : 'rgba(255, 212, 59, 0.88)';
    ctx.lineWidth = isRef10 ? 3.4 : (isRef7 ? 3.0 : 2.6);
    ctx.setLineDash([12, 7]);
    ctx.beginPath();
    ctx.arc(0, 0, isRef10 ? 32 : 28, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    const nodeCount = isRef10 ? 6 : 4;
    for (let k = 0; k < nodeCount; k++) {
      const ang = (k * Math.PI * 2) / nodeCount;
      ctx.fillStyle = isRef10 ? '#fde047' : '#fff3bf';
      ctx.beginPath();
      ctx.arc(Math.cos(ang) * (isRef10 ? 32 : 28), Math.sin(ang) * (isRef10 ? 32 : 28), isRef10 ? 3.8 : 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    if (isRef7) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const rGlow = ctx.createRadialGradient(p.x, p.y - 36, 4, p.x, p.y - 36, isRef10 ? 44 : 34);
      rGlow.addColorStop(0, isRef10 ? 'rgba(251, 146, 60, 0.34)' : 'rgba(253, 224, 71, 0.24)');
      rGlow.addColorStop(1, 'rgba(234, 88, 12, 0)');
      ctx.fillStyle = rGlow;
      ctx.beginPath();
      ctx.arc(p.x, p.y - 36, isRef10 ? 44 : 34, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  // Subtle Fire Element Aura Ring at feet when Auto-Train is ON or casting
  if (state.autoTrain || isCasting) {
    const pulse = 1 + Math.sin(time * 7) * 0.08 + castSnap * 0.14;
    ctx.strokeStyle = isCasting ? 'rgba(253, 224, 71, 0.92)' : 'rgba(234, 88, 12, 0.65)';
    ctx.lineWidth = isCasting ? 2.4 : 2;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + 2, 22 * pulse, 11 * pulse, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Active Buff F (Hỏa Mạch Phần Tâm): Blazing crimson-gold ground flame ring + orbiting fire motes
  if (h.buffs && h.buffs.f > 0) {
    const pulseF = 1 + Math.sin(time * 9) * 0.09;
    ctx.save();
    ctx.strokeStyle = 'rgba(249, 115, 22, 0.92)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + 2, 25 * pulseF, 12.5 * pulseF, 0, 0, Math.PI * 2);
    ctx.stroke();
    const fGrad = ctx.createRadialGradient(p.x, p.y - 30, 6, p.x, p.y - 30, 40);
    fGrad.addColorStop(0, 'rgba(251, 146, 60, 0.30)');
    fGrad.addColorStop(1, 'rgba(239, 68, 68, 0)');
    ctx.fillStyle = fGrad;
    ctx.beginPath();
    ctx.arc(p.x, p.y - 30, 40, 0, Math.PI * 2);
    ctx.fill();
    for (let k = 0; k < 3; k++) {
      const oa = time * 4.2 + (k * Math.PI * 2) / 3;
      const ox = p.x + Math.cos(oa) * 26;
      const oy = p.y - 26 + Math.sin(oa) * 11;
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(ox, oy, 2.8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  const baseHeroH = 90;
  const isCastPose = (h.castPoseTimer || 0) > 0;
  let activeHeroSp = heroPoses.idle;
  let flipX = dirRight;

  if (isCastPose) {
    if (isFacingBack && heroPoses.castBack.ready) {
      activeHeroSp = heroPoses.castBack;
      flipX = dirRight;
    } else if (heroPoses.castFront.ready) {
      activeHeroSp = heroPoses.castFront;
      flipX = dirRight;
    } else {
      activeHeroSp = heroPoses.idle;
      flipX = dirRight;
    }
  } else if (h.isMoving) {
    if (isFacingBack) {
      // Alternating Back-Right / Back-Left footstep cycle synced 1:1 with step dust
      const backBeat = Math.floor((h.walkCycle || 0) / Math.PI) % 2;
      if (backBeat === 0 && heroPoses.runBackA.ready) {
        activeHeroSp = heroPoses.runBackA;
        // runBackA natively faces Up-Left, so flip = -dirRight aligns head & stride to dirRight
        flipX = -dirRight;
      } else if (heroPoses.runBackB.ready) {
        activeHeroSp = heroPoses.runBackB;
        // runBackB natively faces Up-Right
        flipX = dirRight;
      } else if (heroPoses.runBackA.ready) {
        activeHeroSp = heroPoses.runBackA;
        flipX = -dirRight;
      }
    } else {
      // Smooth 4-beat Front-Right / Front-Left footstep cycle: Step A -> Plant -> Step B -> Plant
      const frontPhase = Math.floor((h.walkCycle || 0) / (Math.PI * 0.5)) % 4;
      if (frontPhase === 0 && heroPoses.runFrontA.ready) {
        activeHeroSp = heroPoses.runFrontA;
      } else if (frontPhase === 2 && heroPoses.runFrontB.ready) {
        activeHeroSp = heroPoses.runFrontB;
      } else if (frontPhase === 1 && heroPoses.runFrontA.ready && isRunning) {
        activeHeroSp = heroPoses.idle;
      } else if (frontPhase === 3 && heroPoses.runFrontB.ready && isRunning) {
        activeHeroSp = heroPoses.idle;
      } else if (heroPoses.runFrontA.ready) {
        activeHeroSp = (frontPhase < 2) ? heroPoses.runFrontA : (heroPoses.runFrontB.ready ? heroPoses.runFrontB : heroPoses.idle);
      }
      flipX = dirRight;
    }
  } else {
    // Idle stance remembers 4-direction facing (Front Idle vs Back Idle)
    if (isFacingBack && heroPoses.runBackB.ready) {
      activeHeroSp = heroPoses.runBackB;
      flipX = dirRight;
    } else {
      activeHeroSp = heroPoses.idle;
      flipX = dirRight;
    }
  }

  // Subtle martial-arts stride bounce & directional cast thrust
  const gaitWave = Math.abs(Math.sin(h.walkCycle || 0));
  const bob = h.isMoving ? Math.pow(gaitWave, 0.72) * (isRunning ? 3.8 : 2.0) : 0;
  const breathe = (!h.isMoving && !isCastPose) ? Math.sin(time * 2.8) * 0.015 : 0;
  const castEase = isCastPose ? Math.sin(clamp(1 - (h.castPoseTimer / 0.22), 0, 1) * Math.PI) : 0;
  const lungeX = isCastPose ? dirRight * castEase * 6.0 : 0;
  const lungeY = isCastPose ? (isFacingBack ? -castEase * 2.8 : castEase * 2.2) : 0;
  const tilt = isCastPose
    ? dirRight * castEase * 0.045
    : (h.isMoving ? dirRight * (isRunning ? 0.032 : 0.014) : 0);

  if (activeHeroSp && activeHeroSp.ready && activeHeroSp.canvas) {
    const targetH = baseHeroH * (activeHeroSp.heightScale || 1.0);
    const targetW = targetH * (activeHeroSp.cropW / activeHeroSp.cropH);
    const drawOffsetY = -targetH * (activeHeroSp.footRatioY || 0.98);

    // Subtle Khinh Công / Ranged Cast afterimage
    const showRunGhost = !isCastPose && isRunning && h.buffs && h.buffs.g > 0;
    const showCastGhost = isCastPose && (h.castSkill === 'w' || h.castSkill === 'r' || h.castSkill === 'e');
    if (showRunGhost || showCastGhost) {
      ctx.save();
      ctx.globalAlpha = showCastGhost ? 0.28 : 0.22;
      ctx.filter = showRunGhost
        ? 'sepia(1) saturate(3) hue-rotate(165deg) brightness(1.25)'
        : 'sepia(1) saturate(4) hue-rotate(-15deg) brightness(1.3)';
      ctx.translate(p.x + lungeX - dirRight * (showRunGhost ? 10 : 7), p.y + lungeY - bob + 4);
      ctx.rotate(tilt);
      ctx.scale(flipX, 1);
      ctx.drawImage(
        activeHeroSp.canvas,
        activeHeroSp.cropX, activeHeroSp.cropY, activeHeroSp.cropW, activeHeroSp.cropH,
        -targetW * activeHeroSp.footAnchorX, drawOffsetY, targetW, targetH
      );
      ctx.restore();
    }

    ctx.save();
    ctx.translate(p.x + lungeX, p.y + lungeY - bob + 4);
    ctx.rotate(tilt);
    ctx.scale(flipX * (1 - breathe * 0.35), 1 + breathe);
    const heroSrc = isCastPose ? (getTintedSpriteCanvas(activeHeroSp, 'castBright') || activeHeroSp.canvas) : activeHeroSp.canvas;
    ctx.drawImage(heroSrc, -targetW * activeHeroSp.footAnchorX, drawOffsetY, targetW, targetH);
    ctx.restore();

    // Luminous directional sword-tip fire flare while casting (matches castFront vs castBack blade tip)
    if (isCastPose && h.castSkill !== 'f' && h.castSkill !== 'g') {
      const flareX = p.x + lungeX + dirRight * (isFacingBack ? 36 : 32);
      const flareY = p.y + lungeY - bob - (isFacingBack ? 72 : 16);
      const rad = 16 + castSnap * 10;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const fg = ctx.createRadialGradient(flareX, flareY, 1.5, flareX, flareY, rad);
      fg.addColorStop(0, 'rgba(255, 255, 235, 0.95)');
      fg.addColorStop(0.4, 'rgba(253, 224, 71, 0.78)');
      fg.addColorStop(0.75, 'rgba(249, 115, 22, 0.42)');
      fg.addColorStop(1, 'rgba(234, 88, 12, 0)');
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.arc(flareX, flareY, rad, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  // Active Buff G (Xích Diệm Hộ Thể) or Shield Barrier Dome
  if ((h.buffs && h.buffs.g > 0) || ((h.shieldTimer || 0) > 0 && (h.shieldHp || 0) > 0)) {
    const domePulse = 1 + Math.sin(time * 6) * 0.04;
    ctx.save();
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.78)';
    ctx.fillStyle = 'rgba(56, 189, 248, 0.11)';
    ctx.lineWidth = 1.7;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y - 38, 27 * domePulse, 40 * domePulse, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    for (let k = 0; k < 2; k++) {
      const ra = -time * 3.4 + k * Math.PI;
      ctx.fillStyle = '#bae6fd';
      ctx.beginPath();
      ctx.arc(p.x + Math.cos(ra) * 26, p.y - 38 + Math.sin(ra) * 14, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Raised Hero overhead nameplate (sits clearly above head artwork)
  const nameY = p.y - bob - baseHeroH - 18;
  ctx.font = 'bold 11px "Segoe UI", Tahoma, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#000';
  ctx.fillText(`Hỏa Long Đại Hiệp`, p.x + 1, nameY + 1);
  ctx.fillStyle = '#fef08a';
  ctx.fillText(`Hỏa Long Đại Hiệp`, p.x, nameY);

  ctx.restore();
}

// Boss Thủ Lĩnh 0.70s Crimson Red Fan Telegraph Cone on the Isometric Ground Plane
function drawBossTelegraph(mob, time) {
  if (!mob.alive || !mob.isBoss || (mob.telegraphTimer || 0) <= 0) return;
  const p = worldToCanvas(mob.wx, mob.wy);
  const maxT = Math.max(0.1, mob.telegraphMax || 0.70);
  const prog = clamp(1 - mob.telegraphTimer / maxT, 0, 1);
  const worldAng = mob.telegraphAngle || mob.facing || 0;
  const halfSpread = 0.88; // radians in world space
  const radius = 2.65;
  const steps = 18;

  const buildFanPath = (rad) => {
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    for (let i = 0; i <= steps; i++) {
      const a = worldAng - halfSpread + (halfSpread * 2 * i) / steps;
      const pt = worldToCanvas(mob.wx + Math.cos(a) * rad, mob.wy + Math.sin(a) * rad);
      ctx.lineTo(pt.x, pt.y);
    }
    ctx.closePath();
  };

  ctx.save();
  // 1. Outer translucent crimson warning zone
  buildFanPath(radius);
  ctx.fillStyle = `rgba(220, 38, 38, ${(0.20 + Math.sin(time * 24) * 0.05).toFixed(3)})`;
  ctx.fill();

  // 2. Inner filling charge wave (grows from 0% -> 100% over 0.70s!)
  buildFanPath(radius * (0.14 + prog * 0.86));
  ctx.fillStyle = `rgba(239, 68, 68, ${(0.28 + prog * 0.34).toFixed(3)})`;
  ctx.fill();

  // 3. Crisp glowing crimson-gold perimeter outline
  buildFanPath(radius);
  ctx.strokeStyle = prog > 0.75 ? '#fde047' : '#f87171';
  ctx.lineWidth = prog > 0.75 ? 2.6 : 1.9;
  ctx.stroke();

  // 4. Rising danger warning label right at cone center
  const midPt = worldToCanvas(mob.wx + Math.cos(worldAng) * 1.35, mob.wy + Math.sin(worldAng) * 1.35);
  ctx.font = '800 10.5px "Segoe UI", Tahoma, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(0, 0, 0, 0.85)';
  ctx.fillText('⚠ BỔ ĐẠI ĐAO', midPt.x + 1, midPt.y + 1);
  ctx.fillStyle = prog > 0.75 ? '#fef08a' : '#fca5a5';
  ctx.fillText('⚠ BỔ ĐẠI ĐAO', midPt.x, midPt.y);
  ctx.restore();
}

function drawMonster(mob, time) {
  if (!mob.alive) return;
  const p = worldToCanvas(mob.wx, mob.wy);
  const isBoar = mob.kind === 'boar';
  const isAssassin = mob.kind === 'bandit';
  const isBoss = mob.kind === 'boss' || !!mob.isBoss;
  const isMoving = !!mob.isMoving;
  const isCharging = !!(mob.isMoving && mob.isRunning);
  const isTelegraphing = isBoss && (mob.telegraphTimer || 0) > 0;

  // Classic stepped monster stride
  const rawPhase = mob.walkCycle || 0;
  const steppedPhase = Math.floor((rawPhase / (Math.PI * 2)) * 8) / 8 * Math.PI * 2;
  const gaitPhase = rawPhase * 0.35 + steppedPhase * 0.65;
  const plantWave = Math.abs(Math.sin(gaitPhase));
  const bob = isMoving
    ? Math.pow(plantWave, 0.7) * (isBoar ? (isCharging ? 5.2 : 2.6) : (isBoss ? 4.6 : (isCharging ? 4.4 : 2.3)))
    : 0;
  const gaitSquash = isMoving ? (0.042 * (1 - plantWave * 1.9)) : 0;

  // Crisp left/right horizontal flip based on direction
  const screenXDir = Math.cos(mob.facing - Math.PI / 4);
  if (Math.abs(screenXDir) > 0.08) mob._lastDirRight = screenXDir >= 0 ? 1 : -1;
  const dirRight = mob._lastDirRight || 1;
  const isTargeted = state.targetMonsterId === mob.id;
  const isHovered = state.hoveredMonsterId === mob.id;
  const isDamaged = mob.hp < mob.maxHp;

  const atkDur = isBoss ? (mob.attackMaxAnim || 0.32) : 0.28;
  const atkProg = mob.attackAnim > 0 ? clamp(1 - mob.attackAnim / atkDur, 0, 1) : 0;
  const atkActive = mob.attackAnim > 0;

  // Sprite lookup by spriteKey across Maps 1-3 (with graceful fallback to Map 1 sprites)
  let sp;
  const skey = mob.spriteKey || mob.kind;
  if (skey === 'flameEmperor') {
    sp = entitySprites.flameEmperor.ready ? entitySprites.flameEmperor : bossPoses.idle;
  } else if (isBoss) {
    if (atkActive && bossPoses.slam.ready) sp = bossPoses.slam;
    else if (isMoving && bossPoses.run.ready) sp = bossPoses.run;
    else sp = bossPoses.idle;
  } else if (skey === 'flameWolf') {
    sp = entitySprites.flameWolf.ready ? entitySprites.flameWolf : entitySprites.boar;
  } else if (skey === 'moltenGuard') {
    sp = entitySprites.moltenGuard.ready ? entitySprites.moltenGuard : entitySprites.bandit;
  } else if (skey === 'assassin') {
    sp = entitySprites.assassin;
  } else if (skey === 'boar') {
    sp = entitySprites.boar;
  } else {
    sp = entitySprites.bandit;
  }

  // Exact 1.4x Boss scale relative to Hero; Elites get 1.12x imposing scale
  const isElite = !!mob.isElite && !isBoss;
  const baseTargetH = isBoss ? 128 : (skey === 'moltenGuard' ? 88 : (skey === 'flameWolf' ? 74 : (isAssassin ? 82 : (isBoar ? 68 : 76))));
  const targetH = isElite ? Math.round(baseTargetH * 1.12) : baseTargetH;
  const shRx = isBoss ? 36 : (isElite ? 28 : (skey === 'moltenGuard' ? 25 : (isBoar || skey === 'flameWolf' ? 27 : (isAssassin ? 22 : 20))));
  const shRy = shRx * 0.46;

  ctx.save();

  // BOSS THỦ LĨNH GOLDEN-CRIMSON AURA RING BENEATH FEET
  if (isBoss) {
    const isEnraged = !!mob.enraged;
    const bossPulse = 1 + Math.sin(time * (isTelegraphing || isEnraged ? 11 : 4.5)) * 0.08;
    ctx.save();
    ctx.translate(p.x, p.y + 3);
    ctx.scale(1, 0.48);
    const auraGrad = ctx.createRadialGradient(0, 0, 8, 0, 0, 56 * bossPulse);
    auraGrad.addColorStop(0, (isTelegraphing || isEnraged) ? 'rgba(239, 68, 68, 0.62)' : 'rgba(255, 212, 59, 0.42)');
    auraGrad.addColorStop(0.55, 'rgba(239, 68, 68, 0.30)');
    auraGrad.addColorStop(1, 'rgba(220, 38, 38, 0)');
    ctx.fillStyle = auraGrad;
    ctx.beginPath();
    ctx.arc(0, 0, 56 * bossPulse, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.rotate(time * (isEnraged ? 2.4 : 1.4));
    ctx.strokeStyle = (isTelegraphing || isEnraged) ? 'rgba(248, 113, 113, 0.96)' : 'rgba(255, 212, 59, 0.92)';
    ctx.lineWidth = isEnraged ? 3.8 : 3.2;
    ctx.setLineDash([14, 8]);
    ctx.beginPath();
    ctx.arc(0, 0, 44 * bossPulse, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    for (let k = 0; k < 6; k++) {
      const a = (k * Math.PI * 2) / 6;
      ctx.fillStyle = isEnraged ? '#fca5a5' : '#fef08a';
      ctx.beginPath();
      ctx.arc(Math.cos(a) * 44 * bossPulse, Math.sin(a) * 44 * bossPulse, 3.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    ctx.restore();
  } else if (isElite) {
    const elPulse = 1 + Math.sin(time * 5.2 + mob.homeX) * 0.06;
    ctx.save();
    ctx.translate(p.x, p.y + 2);
    ctx.scale(1, 0.48);
    ctx.strokeStyle = 'rgba(232, 121, 249, 0.72)';
    ctx.lineWidth = 2.2;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.arc(0, 0, 32 * elPulse, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  // Target / Hover selection ring beneath monster
  if (isTargeted || isHovered) {
    const pulse = 1 + Math.sin(time * 9) * 0.08;
    ctx.strokeStyle = isBoss
      ? '#ffd43b'
      : (isTargeted ? '#ef4444' : 'rgba(253, 224, 71, 0.65)');
    ctx.lineWidth = isBoss ? 2.6 : (isTargeted ? 2.1 : 1.4);
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + 2, (shRx + 4) * pulse, (shRy + 2) * pulse, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Feathered oval drop shadow grounded under monster feet
  const shScale = clamp(1 - bob * 0.022, 0.78, 1.05);
  drawSoftShadow(p.x, p.y + 3, shRx * shScale, shRy * shScale, isBoss ? 0.64 : 0.52);

  const y0 = p.y - bob;
  const flash = mob.hitFlash > 0;

  if (sp && sp.ready && sp.canvas) {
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
      } else if (atkProg < 0.30) {
        const t = atkProg / 0.30;
        lungeX = -dirRight * 4.5 * t;
        atkTilt = -dirRight * 0.12 * t;
      } else {
        const t = (atkProg - 0.30) / 0.70;
        const snap = Math.sin(t * Math.PI);
        lungeX = dirRight * (isBoar ? 11.5 : 9.5) * snap;
        atkTilt = dirRight * (isBoar ? 0.14 : 0.21) * snap;
      }
    }

    const breathe = (isMoving || isTelegraphing) ? 0 : Math.sin(time * (isBoss ? 2.6 : 3.1) + mob.homeX * 1.7) * 0.016;
    const targetW = targetH * (sp.cropW / sp.cropH);
    const flipX = -dirRight;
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
    const tilt = (atkActive || isTelegraphing) ? atkTilt : moveTilt;
    const sx = flipX * (1 + gaitSquash) * (1 - breathe * 0.4);
    const sy = (1 - gaitSquash * 0.85) * (1 + breathe);

    ctx.save();
    ctx.translate(p.x + lungeX, y0 + 5);
    ctx.rotate(tilt);
    ctx.scale(sx, sy);

    // Pre-tinted offscreen cache: ZERO per-frame ctx.filter cost!
    const tintKey = flash
      ? 'hitFlash'
      : isTelegraphing
      ? 'telegraph'
      : mob.slowTimer > 0
      ? 'slow'
      : mob.burnTimer > 0
      ? 'burn'
      : mob.tint || null;
    const mobSrc = getTintedSpriteCanvas(sp, tintKey) || sp.canvas;
    ctx.drawImage(mobSrc, -targetW * sp.footAnchorX, -targetH, targetW, targetH);
    ctx.restore();

    // Weapon slash flash on normal monster melee strike (Boss uses dedicated wide bossCleave VFX)
    if (!isBoss && atkActive && atkProg > 0.28 && atkProg < 0.84) {
      const sf = Math.sin(((atkProg - 0.28) / 0.56) * Math.PI);
      ctx.save();
      ctx.translate(p.x + lungeX + dirRight * 16, y0 - (isBoar ? 24 : 36));
      ctx.scale(dirRight, 0.78);
      ctx.globalAlpha = sf * 0.78;
      ctx.lineCap = 'round';
      if (isAssassin) {
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(-2, -4, 26, -1.0, 0.65);
        ctx.stroke();
        ctx.strokeStyle = '#fca5a5';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(-2, 6, 24, -0.65, 1.0);
        ctx.stroke();
      } else {
        ctx.strokeStyle = isBoar ? '#fef3c7' : '#e2e8f0';
        ctx.lineWidth = isBoar ? 4.2 : 5;
        ctx.beginPath();
        ctx.arc(-4, 0, isBoar ? 20 : 28, -0.95, 0.95);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  // Subtle burning ember ring if ignited
  if (mob.burnTimer > 0) {
    ctx.save();
    ctx.globalAlpha = 0.55 + Math.sin(time * 14) * 0.2;
    ctx.strokeStyle = '#f97316';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + 1, shRx * 0.85, shRy * 0.85, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Clean Raised Overhead HUD (never overlaps sprite heads!):
  // - Boss Thủ Lĩnh: ALWAYS displays gilded golden HP bar + title
  // - Normal monsters: sleek thin HP bar ONLY when damaged / hovered / targeted; name ONLY when hovered / targeted
  const showHpBar = isBoss || isElite || isDamaged || isTargeted || isHovered;
  const showName = isBoss || isElite || isTargeted || isHovered;
  const barW = isBoss ? 86 : (isElite ? 54 : (isAssassin ? 42 : 36));
  const barH = isBoss ? 7 : (isElite ? 5 : (isTargeted ? 4.5 : 3.5));
  const barY = y0 - targetH - (isBoss ? 18 : 13);
  const pct = clamp(mob.hp / mob.maxHp, 0, 1);

  if (showHpBar) {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.82)';
    ctx.fillRect(p.x - barW / 2 - 1, barY - 1, barW + 2, barH + 2);
    if (isBoss) {
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 1.3;
      ctx.strokeRect(p.x - barW / 2 - 1.5, barY - 1.5, barW + 3, barH + 3);
      const bossBarGrad = ctx.createLinearGradient(p.x - barW / 2, barY, p.x + barW / 2, barY);
      bossBarGrad.addColorStop(0, '#d97706');
      bossBarGrad.addColorStop(0.55, '#fbbf24');
      bossBarGrad.addColorStop(1, '#fef08a');
      ctx.fillStyle = bossBarGrad;
    } else if (isElite) {
      ctx.strokeStyle = '#e879f9';
      ctx.lineWidth = 1;
      ctx.strokeRect(p.x - barW / 2 - 1, barY - 1, barW + 2, barH + 2);
      ctx.fillStyle = '#c026d3';
    } else {
      ctx.fillStyle = isTargeted ? '#ef4444' : '#dc2626';
    }
    ctx.fillRect(p.x - barW / 2, barY, barW * pct, barH);
  }

  if (showName) {
    ctx.font = isBoss
      ? '800 12px "Segoe UI", Tahoma, sans-serif'
      : 'bold 11px "Segoe UI", Tahoma, sans-serif';
    ctx.textAlign = 'center';
    const mobTitle = isBoss
      ? `★ [BOSS] ${mob.name} (Cấp ${mob.level})`
      : (isElite ? `◆ [Tinh Anh] ${mob.name} (Cấp ${mob.level})` : `${mob.name} (Cấp ${mob.level})`);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.92)';
    ctx.fillText(mobTitle, p.x + 1, barY - 6);
    ctx.fillStyle = isBoss ? '#ffd43b' : (isElite ? '#f0abfc' : (isTargeted ? '#fde047' : '#f1f5f9'));
    ctx.fillText(mobTitle, p.x, barY - 7);
  }

  ctx.restore();
}

// Dedicated martial-arts skill VFX renderer (sword slash arcs, lotus vortex, meteor sword pillar, qi pillars)
function drawVfxEffects(time) {
  for (const fx of vfxEffects) {
    const p = worldToCanvas(fx.wx, fx.wy);
    const prog = clamp(1 - fx.life / fx.maxLife, 0, 1);
    const fade = clamp(fx.life / (fx.maxLife * 0.45), 0, 1);

    ctx.save();
    if (fx.kind === 'slash' || fx.kind === 'twinSlash') {
      const sweepCount = fx.kind === 'twinSlash' ? 2 : 1;
      for (let k = 0; k < sweepCount; k++) {
        const localProg = clamp((prog - k * 0.14) / (1 - k * 0.14), 0, 1);
        if (localProg <= 0) continue;
        const localFade = Math.sin(localProg * Math.PI);
        const r = fx.radius * (0.78 + localProg * 0.42) + k * 8;
        const dir = k === 0 ? (fx.dir || 1) : -(fx.dir || 1);
        const startA = -1.25 * dir + localProg * 0.55 * dir;
        const endA = 1.15 * dir + localProg * 0.35 * dir;

        ctx.save();
        ctx.translate(p.x, p.y - 34);
        ctx.rotate(fx.screenAngle || 0);
        ctx.scale(1.18, 0.72);
        ctx.globalCompositeOperation = 'lighter';

        // Outer fiery/jade energy crescent
        ctx.globalAlpha = localFade * 0.85;
        ctx.strokeStyle = k === 0 ? fx.secondary : fx.primary;
        ctx.lineWidth = (fx.kind === 'twinSlash' ? 14 : 11) * (1 - localProg * 0.45);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(10, 0, r, Math.min(startA, endA), Math.max(startA, endA));
        ctx.stroke();

        // Mid vibrant core arc
        ctx.strokeStyle = k === 0 ? fx.primary : '#fde047';
        ctx.lineWidth = (fx.kind === 'twinSlash' ? 7 : 5.5) * (1 - localProg * 0.35);
        ctx.beginPath();
        ctx.arc(10, 0, r + 1.5, Math.min(startA, endA), Math.max(startA, endA));
        ctx.stroke();

        // Razor-sharp white blade glint
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.4 * localFade;
        ctx.beginPath();
        ctx.arc(10, 0, r + 3, Math.min(startA, endA) + 0.25, Math.max(startA, endA) - 0.15);
        ctx.stroke();

        ctx.restore();
      }
    } else if (fx.kind === 'lotus') {
      // Spinning flaming 8-petal lotus ring around hero (Liên Diễm Bộc)
      const curR = (0.35 + prog * 0.92) * fx.radius * HALF_W;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.scale(1, HALF_H / HALF_W);
      ctx.rotate(prog * 3.4);
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = fade * 0.88;

      const petals = 8;
      for (let k = 0; k < petals; k++) {
        const a = (k * Math.PI * 2) / petals;
        ctx.save();
        ctx.rotate(a);
        const grad = ctx.createLinearGradient(curR * 0.25, 0, curR, 0);
        grad.addColorStop(0, 'rgba(254, 240, 138, 0.9)');
        grad.addColorStop(0.55, 'rgba(249, 115, 22, 0.85)');
        grad.addColorStop(1, 'rgba(220, 38, 38, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(curR * 0.25, 0);
        ctx.quadraticCurveTo(curR * 0.68, -curR * 0.22, curR, 0);
        ctx.quadraticCurveTo(curR * 0.68, curR * 0.22, curR * 0.25, 0);
        ctx.fill();
        ctx.restore();
      }

      // Inner glowing runic fire ring
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 3;
      ctx.setLineDash([14, 9]);
      ctx.beginPath();
      ctx.arc(0, 0, curR * 0.72, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    } else if (fx.kind === 'meteor') {
      // Hỏa Vân Giáng Thế: Descending blazing heaven-sword pillar + molten impact ring
      ctx.globalCompositeOperation = 'lighter';
      const impactT = 0.26;

      if (prog < impactT) {
        const fallProg = prog / impactT;
        const beamY = p.y - (1 - fallProg) * 340;
        // Blazing falling spirit-sword meteor
        const grad = ctx.createLinearGradient(p.x, beamY - 120, p.x, beamY + 12);
        grad.addColorStop(0, 'rgba(239, 68, 68, 0)');
        grad.addColorStop(0.55, 'rgba(249, 115, 22, 0.85)');
        grad.addColorStop(1, 'rgba(255, 255, 220, 1)');
        ctx.strokeStyle = grad;
        ctx.lineWidth = 22;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(p.x, beamY - 120);
        ctx.lineTo(p.x, beamY);
        ctx.stroke();

        ctx.fillStyle = '#fffbeb';
        ctx.beginPath();
        ctx.arc(p.x, beamY, 16, 0, Math.PI * 2);
        ctx.fill();
      } else {
        const blastProg = (prog - impactT) / (1 - impactT);
        const blastFade = 1 - blastProg;
        const rx = fx.radius * HALF_W * (0.45 + blastProg * 0.62);
        const ry = fx.radius * HALF_H * (0.45 + blastProg * 0.62);

        // Molten ground blast glow
        ctx.save();
        ctx.globalAlpha = blastFade * 0.72;
        const gGrad = ctx.createRadialGradient(p.x, p.y, 6, p.x, p.y, rx);
        gGrad.addColorStop(0, 'rgba(255, 251, 200, 0.95)');
        gGrad.addColorStop(0.45, 'rgba(249, 115, 22, 0.65)');
        gGrad.addColorStop(1, 'rgba(220, 38, 38, 0)');
        ctx.fillStyle = gGrad;
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // Towering vertical pillar of heaven fire
        const pillarW = (34 * blastFade) + 6;
        const pillarH = 220 * (0.65 + blastProg * 0.45);
        ctx.save();
        ctx.globalAlpha = blastFade * 0.86;
        const pGrad = ctx.createLinearGradient(p.x, p.y, p.x, p.y - pillarH);
        pGrad.addColorStop(0, 'rgba(254, 240, 138, 0.95)');
        pGrad.addColorStop(0.4, 'rgba(249, 115, 22, 0.72)');
        pGrad.addColorStop(1, 'rgba(220, 38, 38, 0)');
        ctx.fillStyle = pGrad;
        ctx.fillRect(p.x - pillarW * 0.5, p.y - pillarH, pillarW, pillarH);
        ctx.restore();
      }
    } else if (fx.kind === 'qiPillar') {
      // Rising swirling qi column for F/G buffs & R startup
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = fade * 0.85;
      const colH = 95 * (0.45 + prog * 0.75);
      const grad = ctx.createLinearGradient(p.x, p.y + 4, p.x, p.y - colH);
      grad.addColorStop(0, fx.primary);
      grad.addColorStop(0.55, fx.secondary);
      grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(p.x - 16 * fade, p.y - colH, 32 * fade, colH + 4);

      // Two ascending spiral energy ribbons
      for (let s = 0; s < 2; s++) {
        ctx.strokeStyle = s === 0 ? fx.secondary : fx.primary;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        for (let step = 0; step <= 18; step++) {
          const t = step / 18;
          const ang = t * Math.PI * 3.2 + prog * 7 + s * Math.PI;
          const rad = 24 * (1 - t * 0.45);
          const sx = p.x + Math.cos(ang) * rad;
          const sy = p.y - t * colH + Math.sin(ang) * 7;
          if (step === 0) ctx.moveTo(sx, sy);
          else ctx.lineTo(sx, sy);
        }
        ctx.stroke();
      }
    } else if (fx.kind === 'dragonRune') {
      // W (Phần Long): Rotating fiery rune circle beneath target's feet
      const rPx = (fx.radius || 1.9) * HALF_W * (0.75 + Math.sin(Math.min(1, prog * 2.5) * Math.PI * 0.5) * 0.25);
      ctx.save();
      ctx.translate(p.x, p.y + 1);
      ctx.scale(1, HALF_H / HALF_W);
      ctx.rotate(prog * 4.5);
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = fade * 0.92;

      const rg = ctx.createRadialGradient(0, 0, 6, 0, 0, rPx);
      rg.addColorStop(0, 'rgba(254, 240, 138, 0.55)');
      rg.addColorStop(0.6, 'rgba(249, 115, 22, 0.35)');
      rg.addColorStop(1, 'rgba(220, 38, 38, 0)');
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(0, 0, rPx, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 3;
      ctx.setLineDash([12, 7]);
      ctx.beginPath();
      ctx.arc(0, 0, rPx * 0.92, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Inscribed glowing 6-point wuxia fire hexagram
      ctx.strokeStyle = '#f97316';
      ctx.lineWidth = 2.2;
      for (let tri = 0; tri < 2; tri++) {
        ctx.beginPath();
        for (let k = 0; k < 3; k++) {
          const a = (k * Math.PI * 2) / 3 + (tri * Math.PI) / 3;
          const rx = Math.cos(a) * rPx * 0.78;
          const ry = Math.sin(a) * rPx * 0.78;
          if (k === 0) ctx.moveTo(rx, ry);
          else ctx.lineTo(rx, ry);
        }
        ctx.closePath();
        ctx.stroke();
      }
      ctx.restore();
    } else if (fx.kind === 'dragonPillar') {
      // W (Phần Long): Ascending spiraling Fire Dragon column bursting from target's rune circle
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = fade * 0.92;
      const colH = 148 * Math.min(1, prog * 2.1);
      const colW = 30 * (1 - prog * 0.35);
      const cg = ctx.createLinearGradient(p.x, p.y, p.x, p.y - colH);
      cg.addColorStop(0, 'rgba(255, 251, 200, 0.92)');
      cg.addColorStop(0.42, 'rgba(249, 115, 22, 0.72)');
      cg.addColorStop(1, 'rgba(220, 38, 38, 0)');
      ctx.fillStyle = cg;
      ctx.fillRect(p.x - colW * 0.5, p.y - colH, colW, colH);

      // Spiraling fiery dragon body coiling upward
      ctx.lineCap = 'round';
      for (let strand = 0; strand < 2; strand++) {
        ctx.strokeStyle = strand === 0 ? '#fde047' : '#ef4444';
        ctx.lineWidth = strand === 0 ? 5.2 : 8.5;
        ctx.beginPath();
        for (let step = 0; step <= 22; step++) {
          const t = step / 22;
          const ang = t * Math.PI * 4.2 - prog * 9.5 + strand * Math.PI;
          const rad = 28 * (1 - t * 0.48);
          const sx = p.x + Math.cos(ang) * rad;
          const sy = p.y - t * colH + Math.sin(ang) * 8;
          if (step === 0) ctx.moveTo(sx, sy);
          else ctx.lineTo(sx, sy);
        }
        ctx.stroke();
      }
      ctx.restore();
    } else if (fx.kind === 'ash') {
      // E / R lingering ember & glowing ash decals fading cleanly over 1.0s
      const ashFade = clamp(fx.life / Math.max(0.1, fx.maxLife), 0, 1);
      const radX = (fx.radius || 3.0) * HALF_W;
      const radY = (fx.radius || 3.0) * HALF_H;
      ctx.save();
      // Soft scorched ember ring on ground
      ctx.globalAlpha = ashFade * 0.34;
      const sg = ctx.createRadialGradient(p.x, p.y, 6, p.x, p.y, radX * 0.95);
      sg.addColorStop(0, 'rgba(180, 60, 12, 0.55)');
      sg.addColorStop(0.65, 'rgba(45, 22, 12, 0.38)');
      sg.addColorStop(1, 'rgba(20, 10, 8, 0)');
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, radX, radY, 0, 0, Math.PI * 2);
      ctx.fill();

      // Drifting glowing ash cinders
      ctx.globalCompositeOperation = 'lighter';
      const seed = fx.seed || 1.7;
      for (let k = 0; k < 14; k++) {
        const a = seed + k * 2.399;
        const d = 0.25 + ((k * 17) % 10) / 13;
        const ex = p.x + Math.cos(a) * radX * d;
        const ey = p.y + Math.sin(a) * radY * d - (1 - ashFade) * (8 + (k % 5) * 4);
        ctx.globalAlpha = ashFade * (0.45 + Math.sin(time * 12 + k) * 0.25);
        ctx.fillStyle = k % 3 === 0 ? '#fde047' : '#f97316';
        ctx.beginPath();
        ctx.arc(ex, ey, 1.8 + (k % 3) * 0.7, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    } else if (fx.kind === 'bossCleave') {
      // Boss Thủ Lĩnh wide heavy crimson-orange cleave arc during 0.32s slam!
      const cleaveFade = Math.sin(prog * Math.PI);
      const wAng = fx.worldAngle || 0;
      const halfSpan = 0.92;
      const r = (fx.radius || 2.65);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineCap = 'round';
      const drawArcPass = (col, lw, radMult, zLift) => {
        ctx.strokeStyle = col;
        ctx.lineWidth = lw;
        ctx.beginPath();
        for (let s = 0; s <= 18; s++) {
          const u = s / 18;
          const a = wAng - halfSpan + halfSpan * 2 * u;
          const pt = worldToCanvas(fx.wx + Math.cos(a) * r * radMult, fx.wy + Math.sin(a) * r * radMult, zLift);
          if (s === 0) ctx.moveTo(pt.x, pt.y);
          else ctx.lineTo(pt.x, pt.y);
        }
        ctx.stroke();
      };
      ctx.globalAlpha = cleaveFade * 0.82;
      drawArcPass('#dc2626', 20 * (1 - prog * 0.35), 0.96, 16);
      ctx.globalAlpha = cleaveFade * 0.92;
      drawArcPass('#f97316', 11 * (1 - prog * 0.3), 1.0, 20);
      ctx.globalAlpha = cleaveFade;
      drawArcPass('#fef08a', 4.5, 1.03, 22);
      ctx.restore();
    }
    ctx.restore();
  }
}

function drawGroundLoot(loot, time) {
  const p = worldToCanvas(loot.wx, loot.wy);
  const hoverBob = Math.sin(time * 4 + loot.wx) * 1.8;

  ctx.save();

  // HOÀNG KIM WEAPON: Rotating Golden Rings + Radiant Golden Pillar!
  if (loot.isGold) {
    // Soft golden ground halo
    const halo = ctx.createRadialGradient(p.x, p.y - 2, 2, p.x, p.y - 2, 32);
    halo.addColorStop(0, 'rgba(255, 212, 59, 0.48)');
    halo.addColorStop(0.6, 'rgba(245, 158, 11, 0.18)');
    halo.addColorStop(1, 'rgba(245, 158, 11, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y - 2, 32, 16, 0, 0, Math.PI * 2);
    ctx.fill();

    // Continuous radiant golden light pillar
    const pillarPulse = 0.42 + Math.sin(time * 5) * 0.1;
    const beam = ctx.createLinearGradient(p.x, p.y, p.x, p.y - 96);
    beam.addColorStop(0, `rgba(255, 212, 59, ${pillarPulse})`);
    beam.addColorStop(0.55, `rgba(245, 158, 11, ${pillarPulse * 0.45})`);
    beam.addColorStop(1, 'rgba(255, 212, 59, 0)');
    ctx.fillStyle = beam;
    ctx.fillRect(p.x - 8, p.y - 96, 16, 96);

    // Outer Rotating Golden Circle (Vòng tròn vàng xoay xung quanh món đồ - isometric plane)
    ctx.save();
    ctx.translate(p.x, p.y - 2);
    ctx.scale(1, 0.5);
    ctx.rotate(time * 2.2);

    // Main glowing golden ring
    ctx.strokeStyle = '#ffd43b';
    ctx.lineWidth = 2.6;
    ctx.setLineDash([11, 6]);
    ctx.beginPath();
    ctx.arc(0, 0, 24, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // 4 orbiting bright star beads on outer ring
    for (let i = 0; i < 4; i++) {
      const ang = (i * Math.PI) / 2;
      const bx = Math.cos(ang) * 24;
      const by = Math.sin(ang) * 24;
      ctx.fillStyle = '#fff9db';
      ctx.beginPath();
      ctx.arc(bx, by, 3.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }

    // Inner counter-rotating golden ring
    ctx.rotate(-time * 4.2);
    ctx.strokeStyle = 'rgba(254, 240, 138, 0.9)';
    ctx.lineWidth = 1.8;
    ctx.setLineDash([6, 5]);
    ctx.beginPath();
    ctx.arc(0, 0, 15, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  } else if (loot.isBlue && loot.age < 7) {
    // Vertical light pillar for newly dropped Blue Equipment
    const alpha = Math.max(0, (1 - loot.age / 7) * 0.42);
    const beam = ctx.createLinearGradient(p.x, p.y, p.x, p.y - 68);
    beam.addColorStop(0, `rgba(92, 184, 255, ${alpha})`);
    beam.addColorStop(1, 'rgba(92, 184, 255, 0)');
    ctx.fillStyle = beam;
    ctx.fillRect(p.x - 5, p.y - 68, 10, 68);
  }

  // Soft ground shadow under dropped item
  drawSoftShadow(p.x, p.y + 1, loot.isGold ? 15 : 10, loot.isGold ? 7.5 : 5, 0.36);

  // Ground icon representation: real sliced icons inside crisp thin rarity-colored frame
  if (loot.kind === 'silver') {
    ctx.fillStyle = '#f5cd6a';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y - 2, 7, 4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#92400e';
    ctx.lineWidth = 1;
    ctx.stroke();
  } else if (loot.kind === 'pot_hp' || loot.kind === 'pot_mp' || loot.kind === 'pot_rejuv' || loot.kind === 'pot_pill') {
    const potCanvas = ICON_ART_CANVASES[loot.kind];
    const frameColor = loot.kind === 'pot_hp'
      ? '#f87171'
      : (loot.kind === 'pot_mp' ? '#60a5fa' : (loot.kind === 'pot_rejuv' ? '#e879f9' : '#facc15'));
    if (potCanvas) {
      const sz = 22;
      const ix = p.x - sz * 0.5;
      const iy = p.y - sz - 1 + hoverBob * 0.45;
      ctx.fillStyle = 'rgba(10, 12, 18, 0.85)';
      ctx.fillRect(ix - 1, iy - 1, sz + 2, sz + 2);
      ctx.drawImage(potCanvas, ix, iy, sz, sz);
      ctx.strokeStyle = frameColor;
      ctx.lineWidth = 1.4;
      ctx.strokeRect(ix - 0.5, iy - 0.5, sz + 1, sz + 1);
    } else {
      ctx.fillStyle = frameColor;
      ctx.beginPath();
      ctx.arc(p.x, p.y - 4 + hoverBob * 0.4, 5.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  } else {
    const slotKey = loot.item && loot.item.slot;
    const eqCanvas = slotKey ? ICON_ART_CANVASES[slotKey] : null;
    const rarityKey = (loot.item && loot.item.rarity) || (loot.isGold ? 'gold' : (loot.isBlue ? 'blue' : 'white'));
    const rarityCol = (RARITY_META[rarityKey] && RARITY_META[rarityKey].color) || (loot.isGold ? '#ffd43b' : (loot.isBlue ? '#5cb8ff' : '#e2e8f0'));

    if (eqCanvas) {
      const sz = loot.isGold ? 28 : 24;
      const ix = p.x - sz * 0.5;
      const iy = p.y - sz - 2 + hoverBob * (loot.isGold ? 0.7 : 0.45);
      ctx.save();
      ctx.fillStyle = 'rgba(10, 10, 14, 0.88)';
      ctx.fillRect(ix - 1.5, iy - 1.5, sz + 3, sz + 3);
      ctx.drawImage(eqCanvas, ix, iy, sz, sz);
      if (loot.isGold) {
        ctx.shadowColor = rarityCol;
        ctx.shadowBlur = 7;
      }
      ctx.strokeStyle = rarityCol;
      ctx.lineWidth = loot.isGold ? 1.8 : 1.4;
      ctx.strokeRect(ix - 0.75, iy - 0.75, sz + 1.5, sz + 1.5);
      ctx.restore();
    } else if (loot.isGold) {
      const gy = p.y - 8 + hoverBob;
      ctx.save();
      ctx.translate(p.x, gy);
      ctx.rotate(-0.45);
      ctx.strokeStyle = 'rgba(255, 212, 59, 0.6)';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(-10, 8);
      ctx.lineTo(11, -11);
      ctx.stroke();
      ctx.strokeStyle = '#fff9db';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-10, 8);
      ctx.lineTo(11, -11);
      ctx.stroke();
      ctx.restore();
    } else {
      ctx.fillStyle = rarityCol;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - 10 + hoverBob * 0.4);
      ctx.lineTo(p.x + 8, p.y - 4 + hoverBob * 0.4);
      ctx.lineTo(p.x, p.y + 2 + hoverBob * 0.4);
      ctx.lineTo(p.x - 8, p.y - 4 + hoverBob * 0.4);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
  }

  loot.groundPos = { x: p.x, y: p.y };
  ctx.restore();
}

// Non-overlapping Ground Loot Nameplate Pass (generous spacing, zero text collision!)
function drawGroundLootLabels() {
  if (!groundLoots.length) return;
  ctx.save();

  const items = [];
  for (const loot of groundLoots) {
    const p = loot.groundPos || worldToCanvas(loot.wx, loot.wy);
    if (p.x < -120 || p.x > viewport.viewW + 120 || p.y < -80 || p.y > viewport.viewH + 80) {
      loot.screenBox = null;
      continue;
    }
    const font = loot.isGold
      ? 'bold 12px "Segoe UI", Tahoma, sans-serif'
      : (loot.isBlue ? 'bold 11.5px "Segoe UI", Tahoma, sans-serif' : '11px "Segoe UI", Tahoma, sans-serif');
    ctx.font = font;
    const tw = ctx.measureText(loot.label).width;
    const padX = loot.isGold ? 8 : 6;
    const boxW = tw + padX * 2;
    const boxH = loot.isGold ? 20 : 18;
    const bx = p.x - boxW / 2;
    const by = p.y - (loot.isGold ? 36 : 28);
    items.push({ loot, p, font, boxW, boxH, bx, by, prio: loot.isGold ? 2 : (loot.isBlue ? 1 : 0) });
  }

  // Anchor highest-rarity & bottom-most drops first, nudge colliding labels cleanly upward
  items.sort((a, b) => (b.prio - a.prio) || (b.p.y - a.p.y));
  const placed = [];
  const gapX = 8;
  const gapY = 6;

  for (const it of items) {
    let guard = 0;
    while (guard < 24) {
      let hit = null;
      for (const other of placed) {
        const overlapX = it.bx < other.bx + other.boxW + gapX && it.bx + it.boxW + gapX > other.bx;
        const overlapY = it.by < other.by + other.boxH + gapY && it.by + it.boxH + gapY > other.by;
        if (overlapX && overlapY) {
          hit = other;
          break;
        }
      }
      if (!hit) break;
      it.by = hit.by - it.boxH - gapY;
      guard++;
    }
    placed.push(it);
  }

  // Draw subtle tether lines + crisp readable plates
  for (const it of placed) {
    const { loot, p, font, boxW, boxH, bx, by } = it;
    const centerX = bx + boxW * 0.5;
    if (by + boxH < p.y - 20) {
      ctx.strokeStyle = loot.isGold ? 'rgba(255, 212, 59, 0.38)' : 'rgba(226, 232, 240, 0.24)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(centerX, by + boxH);
      ctx.lineTo(p.x, p.y - 8);
      ctx.stroke();
    }

    ctx.fillStyle = loot.isGold
      ? 'rgba(26, 16, 3, 0.90)'
      : (loot.isBlue ? 'rgba(7, 15, 28, 0.84)' : 'rgba(10, 10, 12, 0.72)');
    ctx.fillRect(bx, by, boxW, boxH);
    ctx.strokeStyle = loot.isGold
      ? '#ffd43b'
      : (loot.isBlue ? 'rgba(92, 184, 255, 0.72)' : 'rgba(148, 163, 184, 0.32)');
    ctx.lineWidth = loot.isGold ? 1.4 : 1;
    ctx.strokeRect(bx, by, boxW, boxH);

    ctx.font = font;
    ctx.textAlign = 'center';
    ctx.fillStyle = loot.color;
    ctx.fillText(loot.label, centerX, by + (loot.isGold ? 14 : 13));

    loot.screenBox = { x: bx - 3, y: by - 2, w: boxW + 6, h: boxH + 4 };
  }

  ctx.restore();
}

function drawProjectiles(time) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const p of projectiles) {
    if (p.kind === 'fireball') {
      const head = worldToCanvas(p.wx, p.wy, p.z);
      let screenAng = p.lastScreenAng || 0;
      if (!p.impacted) {
        const dest = worldToCanvas(p.tx, p.ty, p.z);
        const sdx = dest.x - head.x;
        const sdy = dest.y - head.y;
        if (Math.hypot(sdx, sdy) > 2) screenAng = Math.atan2(sdy, sdx);
      } else if (typeof p.dirX === 'number' && typeof p.dirY === 'number') {
        const sdx = (p.dirX - p.dirY) * HALF_W;
        const sdy = (p.dirX + p.dirY) * HALF_H;
        if (Math.hypot(sdx, sdy) > 0.01) screenAng = Math.atan2(sdy, sdx);
      }
      p.lastScreenAng = screenAng;
      const fadeAlpha = p.impacted ? clamp(p.fadeTimer / Math.max(0.05, p.fadeMax || 0.28), 0, 1) : 1;

      // Warm golden-orange fire illumination on the ground beneath the elongated soaring dragons
      const groundPt = worldToCanvas(p.wx, p.wy, 0);
      const gLight = ctx.createRadialGradient(groundPt.x, groundPt.y, 6, groundPt.x, groundPt.y, 62);
      gLight.addColorStop(0, `rgba(251, 146, 60, ${(0.36 * fadeAlpha).toFixed(3)})`);
      gLight.addColorStop(0.55, `rgba(234, 88, 12, ${(0.16 * fadeAlpha).toFixed(3)})`);
      gLight.addColorStop(1, 'rgba(234, 88, 12, 0)');
      ctx.fillStyle = gLight;
      ctx.beginPath();
      ctx.ellipse(groundPt.x, groundPt.y, 62, 28, 0, 0, Math.PI * 2);
      ctx.fill();

      // 3 Sweeping golden-orange flame ribbons trailing smoothly behind the dragon tails
      if (p.trail.length >= 2) {
        const perpX = -Math.sin(screenAng);
        const perpY = Math.cos(screenAng);
        const ribbonOffsets = [-16, 0, 16];
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.lineCap = 'round';
        for (let rIdx = 0; rIdx < ribbonOffsets.length; rIdx++) {
          const off = ribbonOffsets[rIdx];
          for (let i = 1; i < p.trail.length; i++) {
            const t0 = p.trail[i - 1];
            const t1 = p.trail[i];
            const pt0 = worldToCanvas(t0.wx, t0.wy, t0.z);
            const pt1 = worldToCanvas(t1.wx, t1.wy, t1.z);
            const frac = i / p.trail.length;
            const wv0 = Math.sin(time * 24 + i * 0.7 + rIdx * 2.1) * 5.5 * (1 - frac * 0.45);
            const wv1 = Math.sin(time * 24 + (i + 1) * 0.7 + rIdx * 2.1) * 5.5 * (1 - frac * 0.45);
            ctx.strokeStyle = rIdx === 1
              ? `rgba(253, 224, 71, ${(frac * 0.56 * fadeAlpha).toFixed(3)})`
              : `rgba(249, 115, 22, ${(frac * 0.46 * fadeAlpha).toFixed(3)})`;
            ctx.lineWidth = (rIdx === 1 ? 6.5 : 4.8) * frac;
            ctx.beginPath();
            ctx.moveTo(pt0.x + perpX * (off * frac + wv0), pt0.y + perpY * (off * frac + wv0));
            ctx.lineTo(pt1.x + perpX * (off * frac + wv1), pt1.y + perpY * (off * frac + wv1));
            ctx.stroke();
          }
        }
        ctx.restore();
      }

      const sp = vfxSprites.spamDragons;
      if (sp && sp.ready && sp.canvas) {
        const pop = clamp(p.age / 0.07, 0.58, 1.0);
        const pulse = 1 + Math.sin(time * 24 + p.age * 14) * 0.038;
        const sway = Math.sin(time * 20 + p.age * 16) * 3.4;
        const drawW = 152 * pop * pulse;
        const drawH = drawW * (sp.cropH / sp.cropW);
        const flipY = Math.abs(screenAng) > Math.PI * 0.5 ? -1 : 1;

        // Subtle motion-blur golden afterimage lagging slightly behind the elongated dragons
        ctx.save();
        ctx.translate(head.x - Math.cos(screenAng) * 26, head.y - Math.sin(screenAng) * 26);
        ctx.rotate(screenAng);
        ctx.translate(0, sway * 0.6);
        if (flipY < 0) ctx.scale(1, -1);
        ctx.scale(1.48, 0.78);
        ctx.rotate(-0.42);
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.24 * fadeAlpha;
        ctx.drawImage(
          sp.canvas,
          sp.cropX, sp.cropY, sp.cropW, sp.cropH,
          -drawW * 0.78, -drawH * 0.50, drawW, drawH
        );
        ctx.restore();

        // Main elongated soaring Triple Golden Fire Dragons (1.42x stretched lengthwise along flight axis)
        ctx.save();
        ctx.translate(head.x, head.y);
        ctx.rotate(screenAng);
        ctx.translate(0, sway);
        if (flipY < 0) ctx.scale(1, -1);
        // Stretch cleanly along the flight axis (+X) so the 3 dragons look sleek, long & sweeping
        ctx.scale(1.42, 0.84);
        // Counter-rotate artwork's native +24 deg (+0.42 rad) downward-right trajectory onto +X
        ctx.rotate(-0.42);

        // Pass 1: Crisp native RGBA dragon scales, blazing manes & roaring jaws
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 0.98 * fadeAlpha;
        ctx.drawImage(
          sp.canvas,
          sp.cropX, sp.cropY, sp.cropW, sp.cropH,
          -drawW * 0.76, -drawH * 0.50, drawW, drawH
        );

        // Pass 2: Soft additive golden fire bloom pass
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.34 * fadeAlpha;
        ctx.drawImage(
          sp.canvas,
          sp.cropX, sp.cropY, sp.cropW, sp.cropH,
          -drawW * 0.76, -drawH * 0.50, drawW, drawH
        );
        ctx.restore();
      } else {
        // Fallback 3-Layer Fireball before VFX sprite finishes decoding
        const gOuter = ctx.createRadialGradient(head.x, head.y, 2, head.x, head.y, 20);
        gOuter.addColorStop(0, 'rgba(255, 255, 240, 1)');
        gOuter.addColorStop(0.28, 'rgba(253, 224, 71, 0.95)');
        gOuter.addColorStop(0.60, 'rgba(249, 115, 22, 0.78)');
        gOuter.addColorStop(0.84, 'rgba(220, 38, 38, 0.55)');
        gOuter.addColorStop(1, 'rgba(220, 38, 38, 0)');
        ctx.fillStyle = gOuter;
        ctx.beginPath();
        ctx.arc(head.x, head.y, 20, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#fffbeb';
        ctx.beginPath();
        ctx.arc(head.x, head.y, 5.2, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      // PHẦN LONG TRẢM — Serpentine Undulating Fire Dragon!
      for (let i = 0; i < p.trail.length; i++) {
        const t = p.trail[i];
        const frac = (i + 1) / p.trail.length;
        const wave = Math.sin(time * 22 + i * 0.75) * 7 * (1 - frac * 0.25);
        const perpX = -Math.sin(p.angle || 0);
        const perpY = Math.cos(p.angle || 0);
        const pt = worldToCanvas(t.wx, t.wy, t.z);
        const sx = pt.x + perpX * wave;
        const sy = pt.y + perpY * wave * 0.5;
        const rad = 5 + frac * 11;

        ctx.fillStyle = i % 2 === 0
          ? `rgba(249, 115, 22, ${0.35 + frac * 0.6})`
          : `rgba(253, 224, 71, ${0.3 + frac * 0.55})`;
        ctx.beginPath();
        ctx.arc(sx, sy, rad, 0, Math.PI * 2);
        ctx.fill();
      }

      // Fiery Dragon Head
      const head = worldToCanvas(p.wx, p.wy, p.z);
      const glow = ctx.createRadialGradient(head.x, head.y, 3, head.x, head.y, 25);
      glow.addColorStop(0, '#fffbeb');
      glow.addColorStop(0.38, '#fde047');
      glow.addColorStop(0.72, '#dc2626');
      glow.addColorStop(1, 'rgba(220, 38, 38, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(head.x, head.y, 25, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(head.x - 4, head.y - 6);
      ctx.lineTo(head.x - 10, head.y - 14);
      ctx.moveTo(head.x + 4, head.y - 6);
      ctx.lineTo(head.x + 10, head.y - 14);
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(head.x - 3, head.y - 2, 2, 0, Math.PI * 2);
      ctx.arc(head.x + 3, head.y - 2, 2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

export function renderScene(time) {
  ctx.clearRect(0, 0, viewport.viewW, viewport.viewH);

  // Map-themed ground fallback base (never pitch black even before pattern loads)
  ctx.fillStyle = getCurrentMapDef().baseBg || '#2d4426';
  ctx.fillRect(0, 0, viewport.viewW, viewport.viewH);

  // Seamless Edge-to-Edge Isometric Terrain (Zero Grid Lines · Zero Black Edges)
  renderVisibleTerrain();

  // Classic click-to-move destination marker
  for (const ci of clickIndicators) {
    if (!isOnScreen(ci.wx, ci.wy, 80, 80)) continue;
    const p = worldToCanvas(ci.wx, ci.wy);
    const prog = 1 - ci.life / ci.maxLife;
    const alpha = (1 - prog) * 0.92;
    const rOuter = 20 * (1 - prog * 0.55);
    const rInner = 11 * (1 - prog * 0.72);
    ctx.save();
    ctx.strokeStyle = `rgba(253, 224, 71, ${alpha})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, rOuter, rOuter * 0.5, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = `rgba(110, 231, 183, ${alpha * 0.9})`;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - rInner * 0.5);
    ctx.lineTo(p.x + rInner, p.y);
    ctx.lineTo(p.x, p.y + rInner * 0.5);
    ctx.lineTo(p.x - rInner, p.y);
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
  }

  // Boss Thủ Lĩnh 0.70s Crimson Fan Telegraph drawn cleanly on ground before entities
  for (const mob of monsters) {
    if (mob.isBoss && mob.alive && (mob.telegraphTimer || 0) > 0) {
      drawBossTelegraph(mob, time);
    }
  }

  // Ground Shockwaves (Hỏa Liên & Dragon AoE & Boss Slam & Level Up)
  for (const sw of shockwaves) {
    if (!isOnScreen(sw.wx, sw.wy, 180, 140)) continue;
    const p = worldToCanvas(sw.wx, sw.wy);
    const alpha = sw.life / sw.maxLife;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = alpha * 0.85;
    ctx.strokeStyle = sw.color;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, sw.radius * HALF_W, sw.radius * HALF_H, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Build Y-Depth Sorted Render List with Camera Frustum Culling (Painter's Algorithm by wx + wy)
  sceneDrawables.length = 0;
  const drawables = sceneDrawables;
  for (const pr of props) {
    if (!isOnScreen(pr.wx, pr.wy, 180, 230)) continue;
    drawables.push({ depth: pr.wx + pr.wy, draw: () => {
      if (pr.kind === 'tree') drawTree(pr, time);
      else if (pr.kind === 'rock') drawRock(pr);
      else if (pr.kind === 'fence') drawFence(pr);
      else if (pr.kind === 'cliff') drawCliff(pr);
      else if (pr.kind === 'lantern') drawLantern(pr, time);
      else if (pr.kind === 'stele') drawStele(pr);
      else if (pr.kind === 'forgeStation' || pr.kind === 'apothecaryStall') drawTownStation(pr, time);
    }});
  }
  for (const npc of npcs) {
    if (!isOnScreen(npc.wx, npc.wy, 130, 170)) continue;
    drawables.push({ depth: npc.wx + npc.wy, draw: () => drawNpc(npc, time) });
  }
  for (const loot of groundLoots) {
    if (!isOnScreen(loot.wx, loot.wy, 110, 130)) {
      loot.groundPos = null;
      loot.screenBox = null;
      continue;
    }
    drawables.push({ depth: loot.wx + loot.wy - 0.15, draw: () => drawGroundLoot(loot, time) });
  }
  for (const mob of monsters) {
    if (!mob.alive) continue;
    if (!isOnScreen(mob.wx, mob.wy, 150, 200)) continue;
    drawables.push({ depth: mob.wx + mob.wy, draw: () => drawMonster(mob, time) });
  }
  drawables.push({ depth: state.hero.wx + state.hero.wy, draw: () => drawHero(time) });

  drawables.sort((a, b) => a.depth - b.depth);
  for (const item of drawables) {
    item.draw();
  }

  // Non-overlapping ground loot nameplates drawn cleanly above entities
  drawGroundLootLabels();

  // Skill VFX, Projectiles & Additive Fire Particles above entities (capped at MAX_PARTICLES = 150)
  drawVfxEffects(time);
  drawProjectiles(time);

  for (const pt of particles) {
    const p = worldToCanvas(pt.wx, pt.wy, pt.z);
    if (p.x < -20 || p.x > viewport.viewW + 20 || p.y < -20 || p.y > viewport.viewH + 20) continue;
    ctx.save();
    if (pt.additive !== false) ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = clamp(pt.life / pt.maxLife, 0, 1);
    ctx.fillStyle = pt.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, pt.size, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Floating Combat Texts
  for (const ft of floatingTexts) {
    const p = worldToCanvas(ft.wx, ft.wy, ft.z);
    if (p.x < -120 || p.x > viewport.viewW + 120 || p.y < -60 || p.y > viewport.viewH + 60) continue;
    const alpha = clamp(ft.life / (ft.maxLife * 0.45), 0, 1);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.textAlign = 'center';
    const fontSize = Math.round(15 * ft.scale);
    ctx.font = `800 ${fontSize}px "Segoe UI", Tahoma, sans-serif`;
    ctx.lineWidth = 3.2;
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.92)';
    ctx.strokeText(ft.text, p.x, p.y);
    ctx.fillStyle = ft.color;
    ctx.fillText(ft.text, p.x, p.y);

    if (ft.subText) {
      ctx.font = 'bold 10.5px "Segoe UI", Tahoma, sans-serif';
      ctx.lineWidth = 2.6;
      ctx.strokeText(ft.subText, p.x, p.y - fontSize + 1);
      ctx.fillStyle = '#fef08a';
      ctx.fillText(ft.subText, p.x, p.y - fontSize + 1);
    }
    ctx.restore();
  }
}

/**
 * Lightweight transparent overlay pass rendered above the Phaser 3 WebGL world canvas.
 * Draws ONLY crisp Vietnamese typography & small vector plates (steles, NPC titles/quest marks,
 * Hero name, Monster/Boss HP bars & names, non-overlapping Ground Loot plates, Floating Combat Texts)
 * so WebGL handles 100% of world sprites/terrain/VFX with zero dynamic text texture churn.
 */
export function renderWorldOverlay(time: number): void {
  ctx.clearRect(0, 0, viewport.viewW, viewport.viewH);

  // 1. Stele signboards
  for (const pr of props) {
    if (pr.kind !== 'stele') continue;
    if (!isOnScreen(pr.wx, pr.wy, 120, 120)) continue;
    drawStele(pr);
  }

  // 2. NPC titles, badges & storyline ?/! markers
  for (const npc of npcs) {
    if (!isOnScreen(npc.wx, npc.wy, 140, 180)) continue;
    const p = worldToCanvas(npc.wx, npc.wy);
    const isApothecary = npc.kind === 'apothecary';
    const isBlacksmith = npc.kind === 'blacksmith';
    const isXaPhu = npc.kind === 'xaphu';
    const isStoryElder = npc.kind === 'story_elder';
    const isSectMaster = npc.kind === 'sect_master';
    const isWarehouse = npc.kind === 'warehouse';
    const isInnkeeper = npc.kind === 'innkeeper';
    const isArenaMaster = npc.kind === 'arena_master';
    const phaseOff = isApothecary ? 0 : isBlacksmith ? 1.7 : isXaPhu ? 3.1 : 4.5;
    const bob = Math.sin(time * 2.4 + phaseOff) * 1.1;
    const npcH = isArenaMaster ? 100 : isXaPhu ? 96 : isBlacksmith || isSectMaster ? 95 : isStoryElder ? 94 : 90;

    ctx.save();
    if (isStoryElder) {
      const st = hooks.ensureHeroStory();
      if (!st.completed && st.chapter < STORY_CHAPTERS.length) {
        const prog = hooks.getStoryChapterStatus(st.chapter);
        const qMark = prog.done ? '?' : '!';
        const qY = p.y - npcH - 42 + Math.sin(time * 5.2) * 3.5;
        ctx.font = 'bold 20px "Georgia", serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = prog.done ? '#4ade80' : '#fde047';
        ctx.strokeStyle = 'rgba(0,0,0,0.85)';
        ctx.lineWidth = 3;
        ctx.strokeText(qMark, p.x, qY);
        ctx.fillText(qMark, p.x, qY);
      }
    }

    const borderColor = isApothecary
      ? '#34d399'
      : isXaPhu
        ? '#38bdf8'
        : isStoryElder
          ? '#facc15'
          : isSectMaster
            ? '#60a5fa'
            : isWarehouse
              ? '#f59e0b'
              : isInnkeeper
                ? '#fb7185'
                : isArenaMaster
                  ? '#ef4444'
                  : '#fbbf24';
    const textColor = isApothecary
      ? '#6ee7b7'
      : isXaPhu
        ? '#7dd3fc'
        : isStoryElder
          ? '#fef08a'
          : isSectMaster
            ? '#93c5fd'
            : isWarehouse
              ? '#fcd34d'
              : isInnkeeper
                ? '#fda4af'
                : isArenaMaster
                  ? '#fca5a5'
                  : '#fde047';

    const label = `[NPC] ${npc.name}`;
    ctx.font = 'bold 11px "Segoe UI", Tahoma, sans-serif';
    const tw = ctx.measureText(label).width;
    const bx = p.x - tw * 0.5 - 6;
    const by = p.y - npcH - 24 + bob * 0.4;
    ctx.fillStyle = 'rgba(12, 18, 22, 0.78)';
    ctx.fillRect(bx, by, tw + 12, 18);
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = 1;
    ctx.strokeRect(bx, by, tw + 12, 18);

    ctx.textAlign = 'center';
    ctx.fillStyle = textColor;
    ctx.fillText(label, p.x, by + 12.5);

    if (dist(state.hero.wx, state.hero.wy, npc.wx, npc.wy) <= 4.2) {
      ctx.font = '10px "Segoe UI", Tahoma, sans-serif';
      ctx.fillStyle = 'rgba(226, 232, 240, 0.88)';
      ctx.fillText(npc.title, p.x, by - 4);
    }
    ctx.restore();
  }

  // 3. Monster & Boss overhead HP bars & titles
  for (const mob of monsters) {
    if (!mob.alive) continue;
    if (!isOnScreen(mob.wx, mob.wy, 150, 200)) continue;
    const isBoss = mob.kind === 'boss' || !!mob.isBoss;
    const isElite = !!mob.isElite && !isBoss;
    const isTargeted = state.targetMonsterId === mob.id;
    const isHovered = state.hoveredMonsterId === mob.id;
    const isDamaged = mob.hp < mob.maxHp;
    const showHpBar = isBoss || isElite || isDamaged || isTargeted || isHovered;
    const showName = isBoss || isElite || isTargeted || isHovered;
    if (!showHpBar && !showName) continue;

    const p = worldToCanvas(mob.wx, mob.wy);
    const isBoar = mob.kind === 'boar';
    const isAssassin = mob.kind === 'bandit';
    const skey = mob.spriteKey || mob.kind;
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
    const barW = isBoss ? 86 : isElite ? 54 : isAssassin ? 42 : 36;
    const barH = isBoss ? 7 : isElite ? 5 : isTargeted ? 4.5 : 3.5;
    const barY = p.y - targetH - (isBoss ? 18 : 13);
    const pct = clamp(mob.hp / mob.maxHp, 0, 1);

    ctx.save();
    if (showHpBar) {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.82)';
      ctx.fillRect(p.x - barW / 2 - 1, barY - 1, barW + 2, barH + 2);
      if (isBoss) {
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 1.3;
        ctx.strokeRect(p.x - barW / 2 - 1.5, barY - 1.5, barW + 3, barH + 3);
        const bossBarGrad = ctx.createLinearGradient(p.x - barW / 2, barY, p.x + barW / 2, barY);
        bossBarGrad.addColorStop(0, '#d97706');
        bossBarGrad.addColorStop(0.55, '#fbbf24');
        bossBarGrad.addColorStop(1, '#fef08a');
        ctx.fillStyle = bossBarGrad;
      } else if (isElite) {
        ctx.strokeStyle = '#e879f9';
        ctx.lineWidth = 1;
        ctx.strokeRect(p.x - barW / 2 - 1, barY - 1, barW + 2, barH + 2);
        ctx.fillStyle = '#c026d3';
      } else {
        ctx.fillStyle = isTargeted ? '#ef4444' : '#dc2626';
      }
      ctx.fillRect(p.x - barW / 2, barY, barW * pct, barH);
    }

    if (showName) {
      ctx.font = isBoss
        ? '800 12px "Segoe UI", Tahoma, sans-serif'
        : 'bold 11px "Segoe UI", Tahoma, sans-serif';
      ctx.textAlign = 'center';
      const mobTitle = isBoss
        ? `★ [BOSS] ${mob.name} (Cấp ${mob.level})`
        : isElite
          ? `◆ [Tinh Anh] ${mob.name} (Cấp ${mob.level})`
          : `${mob.name} (Cấp ${mob.level})`;
      ctx.fillStyle = 'rgba(0, 0, 0, 0.92)';
      ctx.fillText(mobTitle, p.x + 1, barY - 6);
      ctx.fillStyle = isBoss ? '#ffd43b' : isElite ? '#f0abfc' : isTargeted ? '#fde047' : '#f1f5f9';
      ctx.fillText(mobTitle, p.x, barY - 7);
    }
    ctx.restore();
  }

  // 4. Hero overhead nameplate (lifts cleanly above mounted Warhorse!)
  {
    const h = state.hero;
    const p = worldToCanvas(h.wx, h.wy);
    const isCastPose = (h.castPoseTimer || 0) > 0;
    const isMounted = !!h.equipped?.horse && h.mounted !== false && !isCastPose && !h.dead && (heroPoses.mountFront.ready || heroPoses.mountBack.ready);
    const gaitWave = Math.abs(Math.sin((h.walkCycle || 0) * (isMounted ? 1.15 : 1)));
    const bob = h.isMoving ? Math.pow(gaitWave, 0.72) * (isMounted ? 5.2 : h.isRunning ? 3.8 : 2.0) : 0;
    const nameY = p.y - bob - (isMounted ? 136 : 108);
    ctx.save();
    if (h.dead) ctx.globalAlpha = 0.55;
    ctx.font = 'bold 11px "Segoe UI", Tahoma, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#000';
    ctx.fillText('Hỏa Long Đại Hiệp', p.x + 1, nameY + 1);
    ctx.fillStyle = '#fef08a';
    ctx.fillText('Hỏa Long Đại Hiệp', p.x, nameY);
    ctx.restore();
  }

  // 5. Sync groundPos for on-screen loot & render non-overlapping loot nameplates
  for (const loot of groundLoots) {
    if (!isOnScreen(loot.wx, loot.wy, 110, 130)) {
      loot.groundPos = null;
      loot.screenBox = null;
      continue;
    }
    loot.groundPos = worldToCanvas(loot.wx, loot.wy);
  }
  drawGroundLootLabels();

  // 6. Floating Combat Texts
  for (const ft of floatingTexts) {
    const p = worldToCanvas(ft.wx, ft.wy, ft.z);
    if (p.x < -120 || p.x > viewport.viewW + 120 || p.y < -60 || p.y > viewport.viewH + 60) continue;
    const alpha = clamp(ft.life / (ft.maxLife * 0.45), 0, 1);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.textAlign = 'center';
    const fontSize = Math.round(15 * ft.scale);
    ctx.font = `800 ${fontSize}px "Segoe UI", Tahoma, sans-serif`;
    ctx.lineWidth = 3.2;
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.92)';
    ctx.strokeText(ft.text, p.x, p.y);
    ctx.fillStyle = ft.color;
    ctx.fillText(ft.text, p.x, p.y);

    if (ft.subText) {
      ctx.font = 'bold 10.5px "Segoe UI", Tahoma, sans-serif';
      ctx.lineWidth = 2.6;
      ctx.strokeText(ft.subText, p.x, p.y - fontSize + 1);
      ctx.fillStyle = '#fef08a';
      ctx.fillText(ft.subText, p.x, p.y - fontSize + 1);
    }
    ctx.restore();
  }
}

/* =========================================================================
   11. PROCEDURAL HERO AVATAR & MINIMAP RENDERING
========================================================================= */
export function renderHeroAvatar() {
  const ac = document.getElementById('avatar-canvas') as HTMLCanvasElement;
  const actx = ac.getContext('2d');
  const w = ac.width;
  const h = ac.height;

  // Fiery wuxia backdrop
  const bg = actx.createRadialGradient(w * 0.5, h * 0.4, 4, w * 0.5, h * 0.5, w * 0.72);
  bg.addColorStop(0, '#9a3412');
  bg.addColorStop(0.6, '#431407');
  bg.addColorStop(1, '#180904');
  actx.fillStyle = bg;
  actx.fillRect(0, 0, w, h);

  if (heroPoses.idle.ready && heroPoses.idle.canvas) {
    const sp = heroPoses.idle;
    const srcSize = sp.cropH * 0.44;
    const sx = clamp(sp.cropX + sp.cropW * sp.footAnchorX - srcSize * 0.48, 0, Math.max(0, sp.canvas.width - srcSize));
    const sy = Math.max(0, sp.cropY - 2);
    actx.drawImage(sp.canvas, sx, sy, srcSize, srcSize, 0, 2, w, h);
    hooks.renderPaperdollHero();
    return;
  }

  // Crimson shoulders
  actx.fillStyle = '#b91c1c';
  actx.beginPath();
  actx.moveTo(8, h);
  actx.quadraticCurveTo(32, 34, 56, h);
  actx.closePath();
  actx.fill();

  // Gold collar V
  actx.strokeStyle = '#f5cd6a';
  actx.lineWidth = 2.2;
  actx.beginPath();
  actx.moveTo(22, 42);
  actx.lineTo(32, 56);
  actx.lineTo(42, 42);
  actx.stroke();

  // Face
  actx.fillStyle = '#f1c29b';
  actx.beginPath();
  actx.ellipse(32, 31, 10.5, 12.5, 0, 0, Math.PI * 2);
  actx.fill();

  // Sharp heroic eyebrows & eyes
  actx.strokeStyle = '#1c1917';
  actx.lineWidth = 1.6;
  actx.beginPath();
  actx.moveTo(24, 28); actx.lineTo(29, 29.5);
  actx.moveTo(40, 28); actx.lineTo(35, 29.5);
  actx.stroke();
  actx.fillStyle = '#1c1917';
  actx.fillRect(26, 30.5, 2.5, 2.2);
  actx.fillRect(35.5, 30.5, 2.5, 2.2);

  // Topknot & Conical Hat
  actx.fillStyle = '#18181b';
  actx.beginPath();
  actx.arc(32, 16, 6, 0, Math.PI * 2);
  actx.fill();

  actx.fillStyle = '#c89d54';
  actx.beginPath();
  actx.moveTo(7, 23);
  actx.lineTo(32, 7);
  actx.lineTo(57, 23);
  actx.quadraticCurveTo(32, 27, 7, 23);
  actx.closePath();
  actx.fill();
  actx.strokeStyle = '#78350f';
  actx.lineWidth = 1.4;
  actx.stroke();

  actx.strokeStyle = '#dc2626';
  actx.lineWidth = 2;
  actx.beginPath();
  actx.moveTo(20, 15.5);
  actx.lineTo(44, 15.5);
  actx.stroke();
}

function drawMinimapSkull(g, x, y, alive) {
  g.save();
  g.translate(x, y);
  if (alive) {
    // Subtle crimson danger glow behind Boss skull
    g.fillStyle = 'rgba(239, 68, 68, 0.34)';
    g.beginPath();
    g.arc(0, 0, 8.5, 0, Math.PI * 2);
    g.fill();
  } else {
    g.globalAlpha = 0.42;
  }
  // Cranium
  g.fillStyle = alive ? '#ef4444' : '#7f1d1d';
  g.strokeStyle = alive ? '#fef08a' : '#fca5a5';
  g.lineWidth = 1.05;
  g.beginPath();
  g.arc(0, -1.2, 4.6, Math.PI * 0.85, Math.PI * 2.15);
  g.lineTo(3.2, 3.8);
  g.lineTo(-3.2, 3.8);
  g.closePath();
  g.fill();
  g.stroke();

  // Dark eye sockets & jaw teeth notches
  g.fillStyle = '#140404';
  g.beginPath();
  g.arc(-1.8, -1.2, 1.15, 0, Math.PI * 2);
  g.arc(1.8, -1.2, 1.15, 0, Math.PI * 2);
  g.fill();
  g.fillRect(-1.5, 2.0, 0.8, 1.7);
  g.fillRect(0.7, 2.0, 0.8, 1.7);
  g.restore();
}

export function renderMinimap() {
  const mw = minimapCanvas.width;
  const mh = minimapCanvas.height;
  mctx.clearRect(0, 0, mw, mh);

  // Blit pre-baked 60x60 terrain overview in a single fast call
  mctx.drawImage(minimapTerrainCache, 0, 0);

  const toMini = (wx, wy) => ({
    x: mw * 0.5 + (wx - wy) * (mw / (MAP_SIZE * 2.08)),
    y: 5 + (wx + wy) * ((mh - 10) / (MAP_SIZE * 2))
  });

  // Subtle camera viewport indicator rectangle on the 60x60 map
  const vTL = toMini(canvasToWorld(0, 0).wx, canvasToWorld(0, 0).wy);
  const vTR = toMini(canvasToWorld(viewport.viewW, 0).wx, canvasToWorld(viewport.viewW, 0).wy);
  const vBR = toMini(canvasToWorld(viewport.viewW, viewport.viewH).wx, canvasToWorld(viewport.viewW, viewport.viewH).wy);
  const vBL = toMini(canvasToWorld(0, viewport.viewH).wx, canvasToWorld(0, viewport.viewH).wy);
  mctx.strokeStyle = 'rgba(255, 255, 255, 0.36)';
  mctx.lineWidth = 1;
  mctx.beginPath();
  mctx.moveTo(vTL.x, vTL.y);
  mctx.lineTo(vTR.x, vTR.y);
  mctx.lineTo(vBR.x, vBR.y);
  mctx.lineTo(vBL.x, vBL.y);
  mctx.closePath();
  mctx.stroke();

  // Loot dots (gold / blue / silver)
  for (const l of groundLoots) {
    const p = toMini(l.wx, l.wy);
    if (l.isGold) {
      mctx.fillStyle = '#ffd43b';
      mctx.beginPath();
      mctx.arc(p.x, p.y, 2.8, 0, Math.PI * 2);
      mctx.fill();
    } else {
      mctx.fillStyle = l.isBlue ? '#5cb8ff' : '#f5cd6a';
      mctx.fillRect(p.x - 1.2, p.y - 1.2, 2.4, 2.4);
    }
  }

  // NPC markers (bright cyan diamonds in Mộc Khê Trấn)
  for (const npc of npcs) {
    const p = toMini(npc.wx, npc.wy);
    mctx.fillStyle = '#22d3ee';
    mctx.strokeStyle = '#082f49';
    mctx.lineWidth = 1;
    mctx.beginPath();
    mctx.moveTo(p.x, p.y - 3.6);
    mctx.lineTo(p.x + 3.2, p.y);
    mctx.lineTo(p.x, p.y + 3.6);
    mctx.lineTo(p.x - 3.2, p.y);
    mctx.closePath();
    mctx.fill();
    mctx.stroke();
  }

  // Normal Monsters (red/orange dots) + Red Skull Icon for Boss Thủ Lĩnh
  let bossRef = null;
  for (const m of monsters) {
    if (m.isBoss) {
      bossRef = m;
      continue;
    }
    if (!m.alive) continue;
    const p = toMini(m.wx, m.wy);
    mctx.fillStyle = m.tier === 3 ? '#f97316' : '#ef4444';
    mctx.beginPath();
    mctx.arc(p.x, p.y, 1.9, 0, Math.PI * 2);
    mctx.fill();
  }
  if (bossRef) {
    const bp = toMini(bossRef.alive ? bossRef.wx : bossRef.homeX, bossRef.alive ? bossRef.wy : bossRef.homeY);
    drawMinimapSkull(mctx, bp.x, bp.y, bossRef.alive);
  }

  // Hero bright green marker with crisp dark border
  const hp = toMini(state.hero.wx, state.hero.wy);
  mctx.fillStyle = '#4ade80';
  mctx.beginPath();
  mctx.arc(hp.x, hp.y, 3.1, 0, Math.PI * 2);
  mctx.fill();
  mctx.strokeStyle = '#052e16';
  mctx.lineWidth = 1.2;
  mctx.stroke();
}

