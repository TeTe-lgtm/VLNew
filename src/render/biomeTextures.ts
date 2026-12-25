import Phaser from 'phaser';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function addTex(scene: Phaser.Scene, key: string, canvas: HTMLCanvasElement): void {
  if (scene.textures.exists(key)) scene.textures.remove(key);
  scene.textures.addCanvas(key, canvas);
}

// Deterministic pseudo-random for seamless tile patterns
function hash2(x: number, y: number, seed = 1337): number {
  let n = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
  n = (n ^ (n >> 13)) * 1274126177;
  return ((n ^ (n >> 16)) >>> 0) / 4294967295;
}

/**
 * Generates 3 dedicated seamless 256x256 ground textures (Huyết Ngục, Hàn Băng Tuyết Lĩnh,
 * Thiên Ma Cấm Đỉnh) + 15 VLTK 2-style scenic landmarks & props once at boot on GPU.
 */
export function bakeVltk2BiomeTextures(scene: Phaser.Scene): void {
  // =========================================================================
  // A. SEAMLESS 256x256 BIOME GROUND TILES (for maps 4, 5, 6)
  // =========================================================================

  // 1. Hàn Băng Tuyết Lĩnh — Crisp Glacier Snow & Frosted Ice Fissures
  {
    const [c, g] = makeCanvas(256, 256);
    g.fillStyle = '#c8dff0';
    g.fillRect(0, 0, 256, 256);

    // Seamless wrapped snowdrifts & ice patches
    for (let i = 0; i < 42; i++) {
      const rx = hash2(i, 1, 51) * 256;
      const ry = hash2(i, 2, 51) * 256;
      const radX = 28 + hash2(i, 3, 51) * 46;
      const radY = radX * 0.55;
      const light = i % 3 !== 0;
      for (const ox of [-256, 0, 256]) {
        for (const oy of [-256, 0, 256]) {
          const grd = g.createRadialGradient(rx + ox, ry + oy, 3, rx + ox, ry + oy, radX);
          if (light) {
            grd.addColorStop(0, 'rgba(244, 250, 255, 0.58)');
            grd.addColorStop(1, 'rgba(244, 250, 255, 0)');
          } else {
            grd.addColorStop(0, 'rgba(126, 178, 214, 0.42)');
            grd.addColorStop(1, 'rgba(126, 178, 214, 0)');
          }
          g.save();
          g.translate(rx + ox, ry + oy);
          g.scale(1, radY / radX);
          g.translate(-(rx + ox), -(ry + oy));
          g.fillStyle = grd;
          g.beginPath();
          g.arc(rx + ox, ry + oy, radX, 0, Math.PI * 2);
          g.fill();
          g.restore();
        }
      }
    }

    // Subtle crystalline ice veins & frost glints
    g.strokeStyle = 'rgba(94, 152, 198, 0.28)';
    g.lineWidth = 1.2;
    for (let i = 0; i < 14; i++) {
      const x0 = hash2(i, 7, 99) * 256;
      const y0 = hash2(i, 8, 99) * 256;
      g.beginPath();
      g.moveTo(x0, y0);
      g.lineTo(x0 + 18 - hash2(i, 9, 99) * 36, y0 + 10 - hash2(i, 10, 99) * 20);
      g.stroke();
    }
    for (let i = 0; i < 75; i++) {
      const sx = hash2(i, 4, 77) * 256;
      const sy = hash2(i, 5, 77) * 256;
      g.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.85)' : 'rgba(186,230,253,0.72)';
      g.fillRect(sx, sy, 1.8, 1.8);
    }
    addTex(scene, 'tile_bang_phong', c);
  }

  // 2. Huyết Ngục Thâm Uyên — Dark Plum-Obsidian Cursed Stone & Soul Cracks
  {
    const [c, g] = makeCanvas(256, 256);
    g.fillStyle = '#221528';
    g.fillRect(0, 0, 256, 256);

    for (let i = 0; i < 36; i++) {
      const rx = hash2(i, 1, 202) * 256;
      const ry = hash2(i, 2, 202) * 256;
      const rad = 22 + hash2(i, 3, 202) * 38;
      const isBlood = i % 4 === 0;
      for (const ox of [-256, 0, 256]) {
        for (const oy of [-256, 0, 256]) {
          const grd = g.createRadialGradient(rx + ox, ry + oy, 2, rx + ox, ry + oy, rad);
          if (isBlood) {
            grd.addColorStop(0, 'rgba(136, 28, 72, 0.34)');
            grd.addColorStop(1, 'rgba(136, 28, 72, 0)');
          } else {
            grd.addColorStop(0, 'rgba(66, 36, 86, 0.36)');
            grd.addColorStop(1, 'rgba(34, 21, 40, 0)');
          }
          g.fillStyle = grd;
          g.beginPath();
          g.arc(rx + ox, ry + oy, rad, 0, Math.PI * 2);
          g.fill();
        }
      }
    }

    // Cracked cursed stone flagstones & faint violet soul veins
    for (let i = 0; i < 22; i++) {
      const x0 = hash2(i, 11, 204) * 256;
      const y0 = hash2(i, 12, 204) * 256;
      const dx = (hash2(i, 13, 204) - 0.5) * 44;
      const dy = (hash2(i, 14, 204) - 0.5) * 26;
      g.strokeStyle = i % 3 === 0 ? 'rgba(192, 132, 252, 0.24)' : 'rgba(12, 6, 16, 0.65)';
      g.lineWidth = i % 3 === 0 ? 1.4 : 1.6;
      g.beginPath();
      g.moveTo(x0, y0);
      g.lineTo(x0 + dx * 0.5, y0 + dy * 0.6);
      g.lineTo(x0 + dx, y0 + dy);
      g.stroke();
    }
    addTex(scene, 'tile_huyet_nguc', c);
  }

  // 3. Thiên Ma Cấm Đỉnh — Charred Demon Obsidian & Glowing Hellfire Veins
  {
    const [c, g] = makeCanvas(256, 256);
    g.fillStyle = '#1b0f10';
    g.fillRect(0, 0, 256, 256);

    for (let i = 0; i < 34; i++) {
      const rx = hash2(i, 1, 303) * 256;
      const ry = hash2(i, 2, 303) * 256;
      const rad = 20 + hash2(i, 3, 303) * 34;
      for (const ox of [-256, 0, 256]) {
        for (const oy of [-256, 0, 256]) {
          const grd = g.createRadialGradient(rx + ox, ry + oy, 2, rx + ox, ry + oy, rad);
          grd.addColorStop(0, i % 3 === 0 ? 'rgba(127, 29, 29, 0.36)' : 'rgba(46, 24, 24, 0.48)');
          grd.addColorStop(1, 'rgba(27, 15, 16, 0)');
          g.fillStyle = grd;
          g.beginPath();
          g.arc(rx + ox, ry + oy, rad, 0, Math.PI * 2);
          g.fill();
        }
      }
    }

    // Glowing hellfire magma fissures
    for (let i = 0; i < 18; i++) {
      const x0 = hash2(i, 5, 305) * 256;
      const y0 = hash2(i, 6, 305) * 256;
      const x1 = x0 + (hash2(i, 7, 305) - 0.5) * 52;
      const y1 = y0 + (hash2(i, 8, 305) - 0.5) * 28;
      g.strokeStyle = 'rgba(220, 38, 38, 0.38)';
      g.lineWidth = 3.2;
      g.beginPath();
      g.moveTo(x0, y0);
      g.lineTo(x1, y1);
      g.stroke();
      g.strokeStyle = 'rgba(251, 146, 60, 0.65)';
      g.lineWidth = 1.1;
      g.beginPath();
      g.moveTo(x0, y0);
      g.lineTo(x1, y1);
      g.stroke();
    }
    addTex(scene, 'tile_thien_ma', c);
  }

  // =========================================================================
  // B. VLTK 2 SCENIC TREES, ARCHWAYS, CRYSTALS, POOLS & LANDMARKS
  // =========================================================================

  // 4. Crimson Autumn Maple Tree (Cây Phong Lá Đỏ — Kim Lôi Sơn Trang) (136x156, anchor 0.5, 0.94)
  {
    const [c, g] = makeCanvas(136, 156);
    const cx = 68;
    const baseY = 146;
    // Curved dark-mahogany trunk & spreading branches
    g.strokeStyle = '#3b2116';
    g.lineCap = 'round';
    g.lineWidth = 11;
    g.beginPath();
    g.moveTo(cx, baseY);
    g.quadraticCurveTo(cx - 5, baseY - 34, cx + 2, baseY - 68);
    g.stroke();
    g.lineWidth = 6;
    g.beginPath();
    g.moveTo(cx - 1, baseY - 46);
    g.quadraticCurveTo(cx - 24, baseY - 64, cx - 34, baseY - 78);
    g.moveTo(cx + 2, baseY - 54);
    g.quadraticCurveTo(cx + 24, baseY - 70, cx + 34, baseY - 82);
    g.stroke();
    // Layered fiery crimson / vermilion / golden maple foliage clusters
    const clusters = [
      { x: cx - 32, y: baseY - 78, rx: 28, ry: 18, col: '#7f1d1d' },
      { x: cx + 32, y: baseY - 82, rx: 28, ry: 18, col: '#991b1b' },
      { x: cx, y: baseY - 96, rx: 38, ry: 24, col: '#b91c1c' },
      { x: cx - 22, y: baseY - 90, rx: 26, ry: 17, col: '#dc2626' },
      { x: cx + 22, y: baseY - 94, rx: 25, ry: 17, col: '#ea580c' },
      { x: cx - 4, y: baseY - 110, rx: 30, ry: 19, col: '#ef4444' },
      { x: cx + 10, y: baseY - 114, rx: 19, ry: 12, col: '#f59e0b' },
      { x: cx - 14, y: baseY - 104, rx: 16, ry: 10, col: '#fb923c' },
    ];
    for (const cl of clusters) {
      g.fillStyle = cl.col;
      g.beginPath();
      g.ellipse(cl.x, cl.y, cl.rx, cl.ry, 0, 0, Math.PI * 2);
      g.fill();
    }
    // Crisp bright leaf highlights
    for (let i = 0; i < 28; i++) {
      const lx = cx + (hash2(i, 1, 88) - 0.5) * 86;
      const ly = baseY - 74 - hash2(i, 2, 88) * 52;
      g.fillStyle = i % 3 === 0 ? '#fde047' : '#fb923c';
      g.beginPath();
      g.ellipse(lx, ly, 4.2, 2.5, hash2(i, 3, 88) * 3, 0, Math.PI * 2);
      g.fill();
    }
    addTex(scene, 'prop_maple_tree', c);
  }

  // 5. Snow-Capped Mountain Pine (Thông Tuyết — Hàn Băng Tuyết Lĩnh) (116x156, anchor 0.5, 0.94)
  {
    const [c, g] = makeCanvas(116, 156);
    const cx = 58;
    const baseY = 146;
    // Trunk
    g.fillStyle = '#422c20';
    g.fillRect(cx - 5, baseY - 34, 10, 34);
    // 4 layered evergreen tiers with thick snowy caps
    const tiers = [
      { y: baseY - 26, w: 46, h: 36 },
      { y: baseY - 54, w: 38, h: 34 },
      { y: baseY - 82, w: 30, h: 32 },
      { y: baseY - 108, w: 20, h: 28 },
    ];
    for (const t of tiers) {
      // Deep frost pine needles
      g.fillStyle = '#1b434c';
      g.beginPath();
      g.moveTo(cx, t.y - t.h);
      g.lineTo(cx + t.w, t.y);
      g.lineTo(cx, t.y + 7);
      g.lineTo(cx - t.w, t.y);
      g.closePath();
      g.fill();
      // Left sunlit snow blanket
      g.fillStyle = '#e0f2fe';
      g.beginPath();
      g.moveTo(cx, t.y - t.h);
      g.lineTo(cx + t.w * 0.78, t.y - t.h * 0.24);
      g.quadraticCurveTo(cx + t.w * 0.22, t.y - t.h * 0.12, cx, t.y - t.h * 0.34);
      g.quadraticCurveTo(cx - t.w * 0.28, t.y - t.h * 0.1, cx - t.w * 0.82, t.y - t.h * 0.22);
      g.closePath();
      g.fill();
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.moveTo(cx, t.y - t.h);
      g.lineTo(cx - t.w * 0.6, t.y - t.h * 0.38);
      g.lineTo(cx + t.w * 0.35, t.y - t.h * 0.42);
      g.closePath();
      g.fill();
    }
    addTex(scene, 'prop_snow_pine', c);
  }

  // 6. Twisted Charred / Withered Dead Tree (Cổ Thụ Khô — Xích Diệm / Huyết Ngục) (110x142, anchor 0.5, 0.94)
  {
    const [c, g] = makeCanvas(110, 142);
    const cx = 55;
    const baseY = 133;
    g.strokeStyle = '#2c2226';
    g.lineCap = 'round';
    g.lineWidth = 10;
    g.beginPath();
    g.moveTo(cx, baseY);
    g.quadraticCurveTo(cx - 10, baseY - 36, cx + 4, baseY - 74);
    g.stroke();
    g.lineWidth = 5.5;
    g.beginPath();
    g.moveTo(cx - 3, baseY - 48);
    g.quadraticCurveTo(cx - 28, baseY - 70, cx - 36, baseY - 96);
    g.moveTo(cx + 2, baseY - 62);
    g.quadraticCurveTo(cx + 24, baseY - 82, cx + 34, baseY - 108);
    g.moveTo(cx + 4, baseY - 72);
    g.quadraticCurveTo(cx - 6, baseY - 98, cx - 14, baseY - 118);
    g.stroke();
    g.strokeStyle = '#4a3a40';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(cx - 3, baseY - 10);
    g.quadraticCurveTo(cx - 9, baseY - 40, cx + 1, baseY - 70);
    g.stroke();
    addTex(scene, 'prop_dead_tree', c);
  }

  // 7. Glacier Ice Crystal Cluster (Tinh Thể Băng — Hàn Băng Lĩnh) (72x92, anchor 0.5, 0.90)
  {
    const [c, g] = makeCanvas(72, 92);
    const cx = 36;
    const baseY = 82;
    const shards = [
      { dx: -16, h: 42, w: 11, tilt: -0.24 },
      { dx: 15, h: 48, w: 12, tilt: 0.22 },
      { dx: 0, h: 68, w: 15, tilt: 0.03 },
    ];
    for (const s of shards) {
      g.save();
      g.translate(cx + s.dx, baseY);
      g.rotate(s.tilt);
      const grd = g.createLinearGradient(-s.w, -s.h, s.w, 0);
      grd.addColorStop(0, '#e0f2fe');
      grd.addColorStop(0.45, '#38bdf8');
      grd.addColorStop(1, '#0369a1');
      g.fillStyle = grd;
      g.beginPath();
      g.moveTo(0, -s.h);
      g.lineTo(s.w, -s.h * 0.28);
      g.lineTo(s.w * 0.72, 2);
      g.lineTo(-s.w * 0.72, 2);
      g.lineTo(-s.w, -s.h * 0.28);
      g.closePath();
      g.fill();
      g.strokeStyle = '#bae6fd';
      g.lineWidth = 1.2;
      g.stroke();
      // Inner specular facet
      g.fillStyle = 'rgba(255,255,255,0.45)';
      g.beginPath();
      g.moveTo(0, -s.h);
      g.lineTo(-s.w * 0.25, -s.h * 0.25);
      g.lineTo(-s.w * 0.78, -s.h * 0.3);
      g.closePath();
      g.fill();
      g.restore();
    }
    addTex(scene, 'prop_ice_crystal', c);
  }

  // 8. Cursed Violet Soul Crystal (Huyết Hồn Tinh — Huyết Ngục) (72x92, anchor 0.5, 0.90)
  {
    const [c, g] = makeCanvas(72, 92);
    const cx = 36;
    const baseY = 82;
    const shards = [
      { dx: -15, h: 40, w: 10, tilt: -0.25 },
      { dx: 14, h: 46, w: 11, tilt: 0.24 },
      { dx: 0, h: 66, w: 14, tilt: -0.02 },
    ];
    for (const s of shards) {
      g.save();
      g.translate(cx + s.dx, baseY);
      g.rotate(s.tilt);
      const grd = g.createLinearGradient(-s.w, -s.h, s.w, 0);
      grd.addColorStop(0, '#f5d0fe');
      grd.addColorStop(0.45, '#a855f7');
      grd.addColorStop(1, '#4c1d95');
      g.fillStyle = grd;
      g.beginPath();
      g.moveTo(0, -s.h);
      g.lineTo(s.w, -s.h * 0.25);
      g.lineTo(s.w * 0.7, 2);
      g.lineTo(-s.w * 0.7, 2);
      g.lineTo(-s.w, -s.h * 0.25);
      g.closePath();
      g.fill();
      g.strokeStyle = '#e879f9';
      g.lineWidth = 1.2;
      g.stroke();
      g.restore();
    }
    addTex(scene, 'prop_soul_crystal', c);
  }

  // 9. Kim Lôi Golden Sword Pillar (Kiếm Trụ Kim Lôi — Kim Lôi Sơn Trang) (64x118, anchor 0.5, 0.92)
  {
    const [c, g] = makeCanvas(64, 118);
    const cx = 32;
    const baseY = 109;
    // Stone pedestal
    g.fillStyle = '#44403c';
    g.fillRect(cx - 18, baseY - 14, 36, 14);
    g.strokeStyle = '#d97706';
    g.lineWidth = 1.4;
    g.strokeRect(cx - 18, baseY - 14, 36, 14);
    // Giant upright antique bronze-gold sword
    const bladeG = g.createLinearGradient(cx - 8, baseY - 96, cx + 8, baseY - 14);
    bladeG.addColorStop(0, '#fef08a');
    bladeG.addColorStop(0.5, '#d97706');
    bladeG.addColorStop(1, '#78350f');
    g.fillStyle = bladeG;
    g.beginPath();
    g.moveTo(cx, baseY - 98);
    g.lineTo(cx + 8, baseY - 82);
    g.lineTo(cx + 7, baseY - 14);
    g.lineTo(cx - 7, baseY - 14);
    g.lineTo(cx - 8, baseY - 82);
    g.closePath();
    g.fill();
    g.strokeStyle = '#fef3c7';
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(cx, baseY - 92);
    g.lineTo(cx, baseY - 18);
    g.stroke();
    // Crossguard
    g.fillStyle = '#b45309';
    g.fillRect(cx - 18, baseY - 24, 36, 6);
    g.strokeStyle = '#fde047';
    g.strokeRect(cx - 18, baseY - 24, 36, 6);
    addTex(scene, 'prop_sword_pillar', c);
  }

  // 10. Frozen Ancient Sword in Ice (Huyền Băng Cổ Kiếm — Hàn Băng Lĩnh) (60x104, anchor 0.5, 0.92)
  {
    const [c, g] = makeCanvas(60, 104);
    const cx = 30;
    const baseY = 95;
    // Frost rock mound
    g.fillStyle = '#64748b';
    g.beginPath();
    g.ellipse(cx, baseY - 4, 20, 10, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#e0f2fe';
    g.beginPath();
    g.ellipse(cx - 2, baseY - 7, 15, 6, 0, 0, Math.PI * 2);
    g.fill();
    // Slanted ice-blue greatsword embedded in stone
    g.save();
    g.translate(cx, baseY - 6);
    g.rotate(-0.18);
    g.fillStyle = '#bae6fd';
    g.fillRect(-4, -56, 8, 56);
    g.strokeStyle = '#0284c7';
    g.lineWidth = 1.2;
    g.strokeRect(-4, -56, 8, 56);
    g.fillStyle = '#0369a1';
    g.fillRect(-14, -60, 28, 5);
    g.fillStyle = '#38bdf8';
    g.fillRect(-2.5, -76, 5, 16);
    g.beginPath();
    g.arc(0, -78, 4.5, 0, Math.PI * 2);
    g.fill();
    g.restore();
    addTex(scene, 'prop_ice_sword', c);
  }

  // 11. Demon Obelisk (Ma Trụ Huyết Ấn — Thiên Ma Cấm Đỉnh) (64x126, anchor 0.5, 0.92)
  {
    const [c, g] = makeCanvas(64, 126);
    const cx = 32;
    const baseY = 117;
    g.fillStyle = '#1c1917';
    g.beginPath();
    g.moveTo(cx - 17, baseY);
    g.lineTo(cx - 12, baseY - 94);
    g.lineTo(cx, baseY - 110);
    g.lineTo(cx + 12, baseY - 94);
    g.lineTo(cx + 17, baseY);
    g.closePath();
    g.fill();
    g.strokeStyle = '#7f1d1d';
    g.lineWidth = 1.6;
    g.stroke();
    // Glowing crimson demon runes along the spine
    g.strokeStyle = '#ef4444';
    g.lineWidth = 2.2;
    g.beginPath();
    g.moveTo(cx, baseY - 92);
    g.lineTo(cx, baseY - 20);
    g.moveTo(cx - 7, baseY - 76);
    g.lineTo(cx + 7, baseY - 76);
    g.moveTo(cx - 6, baseY - 56);
    g.lineTo(cx + 6, baseY - 46);
    g.moveTo(cx + 6, baseY - 56);
    g.lineTo(cx - 6, baseY - 46);
    g.stroke();
    addTex(scene, 'prop_demon_obelisk', c);
  }

  // 12. Wuxia Town Archway / Paifang (Cổng Trấn Võ Lâm) (164x136, anchor 0.5, 0.92)
  {
    const [c, g] = makeCanvas(164, 136);
    const cx = 82;
    const baseY = 126;
    // Left & right crimson-lacquered pillars on stone bases
    for (const dx of [-46, 46]) {
      g.fillStyle = '#78716c';
      g.fillRect(cx + dx - 10, baseY - 10, 20, 12);
      g.fillStyle = '#7f1d1d';
      g.fillRect(cx + dx - 6, baseY - 82, 12, 74);
      g.strokeStyle = '#f59e0b';
      g.lineWidth = 1.1;
      g.strokeRect(cx + dx - 6, baseY - 82, 12, 74);
    }
    // Crossbeams
    g.fillStyle = '#991b1b';
    g.fillRect(cx - 56, baseY - 80, 112, 11);
    g.strokeStyle = '#fbbf24';
    g.strokeRect(cx - 56, baseY - 80, 112, 11);
    // Sweeping upturned pagoda roof eaves
    g.fillStyle = '#292524';
    g.beginPath();
    g.moveTo(cx - 72, baseY - 82);
    g.quadraticCurveTo(cx - 42, baseY - 94, cx, baseY - 114);
    g.quadraticCurveTo(cx + 42, baseY - 94, cx + 72, baseY - 82);
    g.lineTo(cx + 58, baseY - 74);
    g.lineTo(cx - 58, baseY - 74);
    g.closePath();
    g.fill();
    g.strokeStyle = '#d97706';
    g.lineWidth = 2;
    g.stroke();
    // Golden center plaque
    g.fillStyle = '#451a03';
    g.fillRect(cx - 26, baseY - 90, 52, 17);
    g.strokeStyle = '#fde047';
    g.lineWidth = 1.4;
    g.strokeRect(cx - 26, baseY - 90, 52, 17);
    g.fillStyle = '#fef08a';
    g.font = 'bold 10px Georgia, serif';
    g.textAlign = 'center';
    g.fillText('VÕ LÂM', cx, baseY - 78);
    addTex(scene, 'prop_paifang', c);
  }

  // 13. Scenic Ground Pools (Lotus Jade Pond / Molten Lava Pool / Cursed Blood Pool) (152x84, anchor 0.5, 0.5)
  // 13a. Lotus Pond (Mộc Khê Trấn)
  {
    const [c, g] = makeCanvas(152, 84);
    const cx = 76;
    const cy = 42;
    g.save();
    g.translate(cx, cy);
    g.scale(1, 0.52);
    const wg = g.createRadialGradient(0, 0, 8, 0, 0, 68);
    wg.addColorStop(0, '#0e7490');
    wg.addColorStop(0.55, '#155e75');
    wg.addColorStop(0.85, 'rgba(22, 78, 99, 0.65)');
    wg.addColorStop(1, 'rgba(22, 78, 99, 0)');
    g.fillStyle = wg;
    g.beginPath();
    g.arc(0, 0, 68, 0, Math.PI * 2);
    g.fill();
    // Water ripples
    g.strokeStyle = 'rgba(165, 243, 252, 0.35)';
    g.lineWidth = 1.6;
    g.beginPath();
    g.arc(-10, -4, 24, 0.3, 2.5);
    g.stroke();
    // Lily pads & pink lotus blossoms
    for (const [lx, ly, r, hasFlower] of [
      [-26, 8, 12, true],
      [22, -8, 11, true],
      [6, 18, 9, false],
      [-10, -18, 10, false],
    ] as const) {
      g.fillStyle = '#15803d';
      g.beginPath();
      g.arc(lx, ly, r, 0.3, Math.PI * 2 - 0.3);
      g.lineTo(lx, ly);
      g.closePath();
      g.fill();
      if (hasFlower) {
        g.fillStyle = '#f472b6';
        g.beginPath();
        g.arc(lx, ly - 2, 5.2, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = '#fef08a';
        g.beginPath();
        g.arc(lx, ly - 2, 2.2, 0, Math.PI * 2);
        g.fill();
      }
    }
    g.restore();
    addTex(scene, 'prop_pond', c);
  }

  // 13b. Molten Lava Pool (Xích Diệm / Thiên Ma)
  {
    const [c, g] = makeCanvas(152, 84);
    const cx = 76;
    const cy = 42;
    g.save();
    g.translate(cx, cy);
    g.scale(1, 0.52);
    const lg = g.createRadialGradient(0, 0, 6, 0, 0, 66);
    lg.addColorStop(0, '#fef08a');
    lg.addColorStop(0.32, '#f97316');
    lg.addColorStop(0.68, '#b91c1c');
    lg.addColorStop(0.88, 'rgba(69, 10, 10, 0.72)');
    lg.addColorStop(1, 'rgba(69, 10, 10, 0)');
    g.fillStyle = lg;
    g.beginPath();
    g.arc(0, 0, 66, 0, Math.PI * 2);
    g.fill();
    // Cooled dark magma crust islands
    g.fillStyle = '#291512';
    g.beginPath();
    g.ellipse(-18, 6, 14, 9, 0.3, 0, Math.PI * 2);
    g.ellipse(20, -10, 12, 8, -0.4, 0, Math.PI * 2);
    g.fill();
    g.restore();
    addTex(scene, 'prop_lava_pool', c);
  }

  // 13c. Cursed Violet Soul Pool (Huyết Ngục)
  {
    const [c, g] = makeCanvas(152, 84);
    const cx = 76;
    const cy = 42;
    g.save();
    g.translate(cx, cy);
    g.scale(1, 0.52);
    const bg = g.createRadialGradient(0, 0, 6, 0, 0, 66);
    bg.addColorStop(0, '#e879f9');
    bg.addColorStop(0.35, '#9333ea');
    bg.addColorStop(0.7, '#581c87');
    bg.addColorStop(1, 'rgba(59, 7, 100, 0)');
    g.fillStyle = bg;
    g.beginPath();
    g.arc(0, 0, 66, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = 'rgba(245, 208, 254, 0.55)';
    g.lineWidth = 2;
    g.beginPath();
    g.arc(0, 0, 36, 0, Math.PI * 2);
    g.stroke();
    g.restore();
    addTex(scene, 'prop_blood_pool', c);
  }

  // 14. Ghostfire Soul Lantern (Huyết Ngục) & Ice Crystal Lantern (Hàn Băng) (28x44, anchor 0.5, 0.94)
  for (const [key, bodyCol, glowCol] of [
    ['prop_ghost_lantern', '#3b0764', '#d8b4fe'],
    ['prop_ice_lantern', '#1e3a5f', '#7dd3fc'],
  ] as const) {
    const [c, g] = makeCanvas(28, 44);
    const cx = 14;
    const cy = 41;
    g.fillStyle = '#334155';
    g.fillRect(cx - 3.5, cy - 22, 7, 22);
    g.fillStyle = bodyCol;
    g.fillRect(cx - 7, cy - 3, 14, 5);
    g.fillStyle = glowCol;
    g.fillRect(cx - 4.5, cy - 30, 9, 8);
    g.fillStyle = bodyCol;
    g.beginPath();
    g.moveTo(cx - 10, cy - 30);
    g.lineTo(cx, cy - 38);
    g.lineTo(cx + 10, cy - 30);
    g.closePath();
    g.fill();
    addTex(scene, key, c);
  }

  // 15. Wildflower Meadow Patch (Mộc Khê Trấn) (64x36, anchor 0.5, 0.5)
  {
    const [c, g] = makeCanvas(64, 36);
    const flowers = [
      [14, 16, '#fbcfe8'],
      [26, 11, '#fde047'],
      [38, 19, '#f472b6'],
      [48, 14, '#fef08a'],
      [22, 24, '#ffffff'],
      [34, 12, '#fbcfe8'],
      [44, 24, '#fde047'],
    ] as const;
    for (const [fx, fy, col] of flowers) {
      g.fillStyle = '#166534';
      g.fillRect(fx - 1, fy, 2, 5);
      g.fillStyle = col;
      g.beginPath();
      g.arc(fx, fy, 2.8, 0, Math.PI * 2);
      g.fill();
    }
    addTex(scene, 'prop_flower_patch', c);
  }

  // 16. Imperial Capital City Seamless Courtyard Stone Tile (Thiên Đô Thành) (256x256)
  {
    const [c, g] = makeCanvas(256, 256);
    g.fillStyle = '#9a8e7a';
    g.fillRect(0, 0, 256, 256);

    // Dressed isometric stone slab grid (warm Song-dynasty sandstone & subtle moss/gold grain)
    const stepX = 64;
    const stepY = 32;
    for (let row = -1; row <= 9; row++) {
      for (let col = -1; col <= 5; col++) {
        const cx = col * stepX + (row % 2 === 0 ? 0 : stepX * 0.5);
        const cy = row * stepY;
        const shade = Math.round((hash2(col + 10, row + 10, 411) - 0.5) * 18);
        const r = Math.min(255, Math.max(0, 152 + shade));
        const gr = Math.min(255, Math.max(0, 141 + shade));
        const b = Math.min(255, Math.max(0, 122 + shade));
        g.fillStyle = `rgb(${r},${gr},${b})`;
        g.beginPath();
        g.moveTo(cx, cy - stepY * 0.5);
        g.lineTo(cx + stepX * 0.5, cy);
        g.lineTo(cx, cy + stepY * 0.5);
        g.lineTo(cx - stepX * 0.5, cy);
        g.closePath();
        g.fill();
        g.strokeStyle = 'rgba(72, 60, 46, 0.42)';
        g.lineWidth = 1.2;
        g.stroke();
        // Subtle sunlit top bevel
        g.strokeStyle = 'rgba(245, 236, 214, 0.25)';
        g.lineWidth = 0.9;
        g.beginPath();
        g.moveTo(cx - stepX * 0.44, cy);
        g.lineTo(cx, cy - stepY * 0.44);
        g.lineTo(cx + stepX * 0.44, cy);
        g.stroke();
      }
    }
    addTex(scene, 'tile_city', c);
  }

  // 17. Blooming Wuxia Peach Blossom Tree (Cây Đào Thiên Đô) (136x156, anchor 0.5, 0.94)
  {
    const [c, g] = makeCanvas(136, 156);
    const cx = 68;
    const baseY = 146;
    g.strokeStyle = '#4a2c20';
    g.lineCap = 'round';
    g.lineWidth = 10;
    g.beginPath();
    g.moveTo(cx, baseY);
    g.quadraticCurveTo(cx - 6, baseY - 34, cx + 3, baseY - 68);
    g.stroke();
    g.lineWidth = 5.5;
    g.beginPath();
    g.moveTo(cx - 1, baseY - 46);
    g.quadraticCurveTo(cx - 24, baseY - 64, cx - 34, baseY - 78);
    g.moveTo(cx + 2, baseY - 54);
    g.quadraticCurveTo(cx + 24, baseY - 70, cx + 34, baseY - 82);
    g.stroke();
    const clusters = [
      { x: cx - 32, y: baseY - 78, rx: 28, ry: 18, col: '#be185d' },
      { x: cx + 32, y: baseY - 82, rx: 28, ry: 18, col: '#db2777' },
      { x: cx, y: baseY - 96, rx: 38, ry: 24, col: '#ec4899' },
      { x: cx - 20, y: baseY - 90, rx: 25, ry: 17, col: '#f472b6' },
      { x: cx + 22, y: baseY - 94, rx: 24, ry: 17, col: '#f9a8d4' },
      { x: cx - 4, y: baseY - 110, rx: 29, ry: 18, col: '#fbcfe8' },
      { x: cx + 10, y: baseY - 114, rx: 18, ry: 11, col: '#fdf2f8' },
    ];
    for (const cl of clusters) {
      g.fillStyle = cl.col;
      g.beginPath();
      g.ellipse(cl.x, cl.y, cl.rx, cl.ry, 0, 0, Math.PI * 2);
      g.fill();
    }
    for (let i = 0; i < 24; i++) {
      const lx = cx + (hash2(i, 1, 512) - 0.5) * 84;
      const ly = baseY - 74 - hash2(i, 2, 512) * 50;
      g.fillStyle = i % 2 === 0 ? '#ffffff' : '#fde68a';
      g.beginPath();
      g.arc(lx, ly, 2.3, 0, Math.PI * 2);
      g.fill();
    }
    addTex(scene, 'prop_peach_tree', c);
  }

  // 18. Martial Arts Arena Stage (Lôi Đài Tỷ Võ) (260x148, anchor 0.5, 0.55)
  {
    const [c, g] = makeCanvas(260, 148);
    const cx = 130;
    const cy = 78;
    const rw = 116;
    const rh = 58;
    // Raised stone base sides
    g.fillStyle = '#57534e';
    g.beginPath();
    g.moveTo(cx - rw, cy);
    g.lineTo(cx, cy + rh);
    g.lineTo(cx, cy + rh + 12);
    g.lineTo(cx - rw, cy + 12);
    g.closePath();
    g.fill();
    g.fillStyle = '#44403c';
    g.beginPath();
    g.moveTo(cx + rw, cy);
    g.lineTo(cx, cy + rh);
    g.lineTo(cx, cy + rh + 12);
    g.lineTo(cx + rw, cy + 12);
    g.closePath();
    g.fill();
    // Top stone stage diamond
    g.fillStyle = '#d6cfc2';
    g.beginPath();
    g.moveTo(cx, cy - rh);
    g.lineTo(cx + rw, cy);
    g.lineTo(cx, cy + rh);
    g.lineTo(cx - rw, cy);
    g.closePath();
    g.fill();
    g.strokeStyle = '#b45309';
    g.lineWidth = 2.4;
    g.stroke();
    // Inner crimson martial combat carpet
    g.fillStyle = '#7f1d1d';
    g.beginPath();
    g.moveTo(cx, cy - rh * 0.72);
    g.lineTo(cx + rw * 0.72, cy);
    g.lineTo(cx, cy + rh * 0.72);
    g.lineTo(cx - rw * 0.72, cy);
    g.closePath();
    g.fill();
    g.strokeStyle = '#facc15';
    g.lineWidth = 2;
    g.stroke();
    // Golden center emblem ring
    g.save();
    g.translate(cx, cy);
    g.scale(1, 0.5);
    g.strokeStyle = '#fde047';
    g.lineWidth = 2.4;
    g.beginPath();
    g.arc(0, 0, 32, 0, Math.PI * 2);
    g.stroke();
    g.restore();
    // 4 Corner crimson-gold banner posts
    for (const [px, py] of [
      [cx, cy - rh + 4],
      [cx + rw - 6, cy],
      [cx - rw + 6, cy],
      [cx, cy + rh - 4],
    ] as const) {
      g.fillStyle = '#78350f';
      g.fillRect(px - 2.5, py - 30, 5, 30);
      g.fillStyle = '#dc2626';
      g.beginPath();
      g.moveTo(px + 2, py - 28);
      g.lineTo(px + 14, py - 23);
      g.lineTo(px + 2, py - 17);
      g.closePath();
      g.fill();
      g.fillStyle = '#fde047';
      g.beginPath();
      g.arc(px, py - 31, 3.2, 0, Math.PI * 2);
      g.fill();
    }
    addTex(scene, 'prop_arena_platform', c);
  }
}
