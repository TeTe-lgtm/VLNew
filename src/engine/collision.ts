import { MAP_SIZE } from '../shared/constants';
import { clamp } from '../shared/isoMath';

export interface SolidProp {
  kind: string;
  wx: number;
  wy: number;
  radius?: number;
}

const SOLID_PROP_KINDS = new Set([
  'tree',
  'rock',
  'fence',
  'cliff',
  'lantern',
  'stele',
  'forgeStation',
  'apothecaryStall',
]);

/**
 * Resolves circle-vs-prop solid obstacle collisions with smooth sliding.
 * Prevents heroes and monsters from walking through trees, cliffs, fences, and workshops.
 */
export function resolvePropCollision(
  nx: number,
  ny: number,
  entityRadius: number,
  props: SolidProp[]
): { wx: number; wy: number } {
  let wx = clamp(nx, 0.8, MAP_SIZE - 1.2);
  let wy = clamp(ny, 0.8, MAP_SIZE - 1.2);

  // Two relaxation passes handle corner/fence clusters cleanly without jitter
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < props.length; i++) {
      const pr = props[i];
      if (!pr.radius || !SOLID_PROP_KINDS.has(pr.kind)) continue;
      // Keep effective collision footprint slightly tighter than visual canopy so movement feels fair
      const propR = pr.radius * 0.72;
      const minD = entityRadius + propR;
      const dx = wx - pr.wx;
      const dy = wy - pr.wy;
      const d2 = dx * dx + dy * dy;
      if (d2 >= minD * minD) continue;

      if (d2 < 0.0001) {
        wx += minD;
      } else {
        const d = Math.sqrt(d2);
        const push = minD - d;
        wx += (dx / d) * push;
        wy += (dy / d) * push;
      }
    }
  }

  return {
    wx: clamp(wx, 0.8, MAP_SIZE - 1.2),
    wy: clamp(wy, 0.8, MAP_SIZE - 1.2),
  };
}
