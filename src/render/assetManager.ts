/**
 * Zero-BFS Pre-baked WebP Asset Manager & Pre-Tinted Sprite Cache.
 * Eliminates startup CPU flood-fill and per-frame ctx.filter stalls on mobile/desktop.
 */

export interface SpriteSlot {
  ready: boolean;
  canvas: HTMLCanvasElement | HTMLImageElement | null;
  cropX: number;
  cropY: number;
  cropW: number;
  cropH: number;
  footAnchorX: number;
  footRatioY: number;
  heightScale: number;
  tintCache?: Map<string, HTMLCanvasElement>;
}

export interface AssetManifest {
  tiles: Record<string, { url: string; w: number; h: number }>;
  sprites: Record<
    string,
    {
      url: string;
      w: number;
      h: number;
      footAnchorX: number;
      footRatioY: number;
      heightScale: number;
    }
  >;
  vfx: Record<string, { url: string; w: number; h: number }>;
  icons: Record<string, string>;
}

export const TINT_FILTERS: Record<string, string> = {
  hitFlash: 'sepia(1) saturate(6.5) hue-rotate(-52deg) brightness(1.38)',
  telegraph: 'sepia(0.45) saturate(2.4) hue-rotate(-25deg) brightness(1.12)',
  slow: 'hue-rotate(155deg) saturate(1.15) brightness(1.05)',
  burn: 'sepia(0.35) saturate(1.8) brightness(1.08)',
  gold: 'sepia(0.42) saturate(1.65) hue-rotate(8deg) brightness(1.10)',
  crimson: 'sepia(0.30) saturate(1.55) hue-rotate(-18deg) brightness(1.04)',
  violet: 'hue-rotate(255deg) saturate(1.45) brightness(1.04)',
  obsidian: 'hue-rotate(225deg) saturate(1.15) contrast(1.16) brightness(0.92)',
  frost: 'hue-rotate(175deg) saturate(1.38) brightness(1.12)',
  hellfire: 'sepia(0.55) saturate(2.5) hue-rotate(-32deg) brightness(1.06)',
  runGhost: 'sepia(1) saturate(3) hue-rotate(165deg) brightness(1.25)',
  castGhost: 'sepia(1) saturate(4) hue-rotate(-15deg) brightness(1.3)',
  castBright: 'brightness(1.18)',
};

export function makeSpriteSlot(): SpriteSlot {
  return {
    ready: false,
    canvas: null,
    cropX: 0,
    cropY: 0,
    cropW: 1,
    cropH: 1,
    footAnchorX: 0.5,
    footRatioY: 0.98,
    heightScale: 1.0,
    tintCache: new Map(),
  };
}

/**
 * Returns a cached offscreen tinted version of a sprite so ctx.filter is NEVER
 * invoked per-frame during 60 FPS rendering.
 */
export function getTintedSpriteCanvas(
  sp: SpriteSlot,
  tintKey: string | null | undefined
): HTMLCanvasElement | HTMLImageElement | null {
  if (!sp.ready || !sp.canvas) return null;
  if (!tintKey) return sp.canvas;

  const filterStr = TINT_FILTERS[tintKey];
  if (!filterStr) return sp.canvas;

  if (!sp.tintCache) sp.tintCache = new Map();
  const cached = sp.tintCache.get(tintKey);
  if (cached) return cached;

  const w = sp.cropW;
  const h = sp.cropH;
  const off = document.createElement('canvas');
  off.width = w;
  off.height = h;
  const octx = off.getContext('2d');
  if (!octx) return sp.canvas;

  // Apply filter ONCE onto offscreen canvas, then reuse via fast drawImage forever
  if ('filter' in octx) {
    octx.filter = filterStr;
  }
  octx.drawImage(sp.canvas, sp.cropX, sp.cropY, sp.cropW, sp.cropH, 0, 0, w, h);
  octx.filter = 'none';

  sp.tintCache.set(tintKey, off);
  return off;
}

export function loadPrebakedSprite(
  targetObj: SpriteSlot,
  meta: {
    url: string;
    w: number;
    h: number;
    footAnchorX?: number;
    footRatioY?: number;
    heightScale?: number;
  },
  onReady?: () => void
): void {
  const img = new Image();
  img.decoding = 'async';
  img.referrerPolicy = 'no-referrer';
  img.onerror = () => {
    targetObj.ready = false;
  };
  img.onload = () => {
    targetObj.canvas = img;
    targetObj.cropX = 0;
    targetObj.cropY = 0;
    targetObj.cropW = img.naturalWidth || meta.w;
    targetObj.cropH = img.naturalHeight || meta.h;
    targetObj.footAnchorX = meta.footAnchorX ?? 0.5;
    targetObj.footRatioY = meta.footRatioY ?? 0.98;
    targetObj.heightScale = meta.heightScale ?? 1.0;
    targetObj.tintCache?.clear();
    targetObj.ready = true;
    if (onReady) onReady();
  };
  img.src = meta.url;
}
