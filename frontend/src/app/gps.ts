import type { Measures } from './scene';

export interface Point { x: number; y: number }

/**
 * The shortest way by street to a race. Every street is horizontal or vertical and every race
 * starts on a horizontal one, so it takes at most one street across: the one that adds the least.
 */
export function route(city: Measures, from: Point, target: Point): Point[] {
  const vertical = city.streets.filter((s) => s.x1 === s.x2).map((s) => s.x1);
  const horizontal = city.streets.filter((s) => s.y1 === s.y2).map((s) => s.y1);
  const closest = (list: number[], v: number) => list.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a));
  const x = closest(vertical, from.x), y = closest(horizontal, from.y);
  if (Math.abs(x - from.x) < Math.abs(y - from.y)) return [from, { x, y: target.y }, target]; // already on a street across
  if (Math.abs(y - target.y) < 1) return [from, target];
  const detour = (v: number) => Math.abs(v - from.x) + Math.abs(v - target.x);
  const across = vertical.reduce((a, b) => (detour(b) < detour(a) ? b : a));
  return [from, { x: across, y }, { x: across, y: target.y }, target];
}
