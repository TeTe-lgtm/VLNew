/**
 * Pre-baked soft shadow & radial glow sprite cache.
 * Eliminates hundreds of per-frame ctx.createRadialGradient() allocations at 60 FPS.
 */

const cache = new Map<string, HTMLCanvasElement>();

function bakeRadialTexture(
  key: string,
  size: number,
  stops: Array<[number, string]>
): HTMLCanvasElement {
  const existing = cache.get(key);
  if (existing) return existing;

  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d')!;
  const r = size * 0.5;
  const grad = g.createRadialGradient(r, r, r * 0.08, r, r, r);
  for (const [offset, color] of stops) {
    grad.addColorStop(offset, color);
  }
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  cache.set(key, c);
  return c;
}

export function getSoftShadowTexture(): HTMLCanvasElement {
  return bakeRadialTexture('shadow', 96, [
    [0, 'rgba(6, 10, 6, 1)'],
    [0.62, 'rgba(6, 10, 6, 0.55)'],
    [1, 'rgba(6, 10, 6, 0)'],
  ]);
}

export function getGlowTexture(kind: 'fire' | 'gold' | 'crimson' | 'cyan' | 'warmLantern' | 'fireLantern'): HTMLCanvasElement {
  switch (kind) {
    case 'fire':
      return bakeRadialTexture('glow_fire', 96, [
        [0, 'rgba(255, 255, 235, 0.95)'],
        [0.4, 'rgba(253, 224, 71, 0.78)'],
        [0.75, 'rgba(249, 115, 22, 0.42)'],
        [1, 'rgba(234, 88, 12, 0)'],
      ]);
    case 'gold':
      return bakeRadialTexture('glow_gold', 96, [
        [0, 'rgba(255, 212, 59, 0.85)'],
        [0.55, 'rgba(249, 115, 22, 0.35)'],
        [1, 'rgba(220, 38, 38, 0)'],
      ]);
    case 'crimson':
      return bakeRadialTexture('glow_crimson', 96, [
        [0, 'rgba(239, 68, 68, 0.72)'],
        [0.55, 'rgba(220, 38, 38, 0.32)'],
        [1, 'rgba(220, 38, 38, 0)'],
      ]);
    case 'cyan':
      return bakeRadialTexture('glow_cyan', 96, [
        [0, 'rgba(110, 231, 183, 0.85)'],
        [0.55, 'rgba(56, 189, 248, 0.35)'],
        [1, 'rgba(56, 189, 248, 0)'],
      ]);
    case 'fireLantern':
      return bakeRadialTexture('glow_fire_lantern', 96, [
        [0, 'rgba(255, 224, 130, 0.55)'],
        [0.45, 'rgba(249, 115, 22, 0.24)'],
        [1, 'rgba(220, 38, 38, 0)'],
      ]);
    case 'warmLantern':
    default:
      return bakeRadialTexture('glow_warm_lantern', 96, [
        [0, 'rgba(254, 240, 138, 0.45)'],
        [0.5, 'rgba(251, 191, 36, 0.16)'],
        [1, 'rgba(251, 191, 36, 0)'],
      ]);
  }
}

export function drawCachedSoftShadow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rx: number,
  ry: number,
  alpha = 0.44
): void {
  const tex = getSoftShadowTexture();
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.drawImage(tex, x - rx, y - ry, rx * 2, ry * 2);
  ctx.restore();
}

export function drawCachedGlow(
  ctx: CanvasRenderingContext2D,
  kind: 'fire' | 'gold' | 'crimson' | 'cyan' | 'warmLantern' | 'fireLantern',
  x: number,
  y: number,
  rx: number,
  ry = rx,
  alpha = 1,
  additive = false
): void {
  const tex = getGlowTexture(kind);
  ctx.save();
  if (additive) ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = alpha;
  ctx.drawImage(tex, x - rx, y - ry, rx * 2, ry * 2);
  ctx.restore();
}
