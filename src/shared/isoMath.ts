import { HALF_W, HALF_H } from './constants';

export interface IsoPoint {
  wx: number;
  wy: number;
}

export interface ScreenPoint {
  x: number;
  y: number;
}

export function isoToScreen(wx: number, wy: number): ScreenPoint {
  return {
    x: (wx - wy) * HALF_W,
    y: (wx + wy) * HALF_H,
  };
}

export function screenToIso(sx: number, sy: number): IsoPoint {
  const wx = (sx / HALF_W + sy / HALF_H) * 0.5;
  const wy = (sy / HALF_H - sx / HALF_W) * 0.5;
  return { wx, wy };
}

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export function rand(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

export function randInt(min: number, max: number): number {
  return Math.floor(rand(min, max + 1));
}

export function dist(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(bx - ax, by - ay);
}

export function distToSeg(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const vx = bx - ax;
  const vy = by - ay;
  const len2 = vx * vx + vy * vy || 1;
  const t = clamp(((px - ax) * vx + (py - ay) * vy) / len2, 0, 1);
  return Math.hypot(px - (ax + vx * t), py - (ay + vy * t));
}

export function snapIso8Dir(angle: number): number {
  const sector = Math.round(angle / (Math.PI / 4));
  return sector * (Math.PI / 4);
}

export function worldAngleToIso8Dir(worldAng: number): number {
  const sdx = (Math.cos(worldAng) - Math.sin(worldAng)) * HALF_W;
  const sdy = (Math.cos(worldAng) + Math.sin(worldAng)) * HALF_H;
  const screenAng = Math.atan2(sdy, sdx);
  const shifted = ((screenAng - Math.PI * 0.5) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
  return Math.round(shifted / (Math.PI * 0.25)) % 8;
}

let fallbackSeq = 0;

/**
 * Generates collision-resistant unique entity/item IDs across reloads.
 */
export function generateUniqueId(prefix: string): string {
  fallbackSeq += 1;
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 12)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${fallbackSeq.toString(36)}`;
}
