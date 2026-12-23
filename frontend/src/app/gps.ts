import type { Measures } from './scene';

export interface Point { x: number; y: number }

const away = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/**
 * The shortest way by street to a race. Every street is horizontal or vertical and every race
 * starts on a horizontal one, so it takes at most one street across: the one that adds the least.
 * The expressway is only reached by its ramps, and goes one way.
 */
export function route(city: Measures, from: Point, target: Point): Point[] {
  const vertical = city.streets.filter((s) => s.x1 === s.x2).map((s) => s.x1);
  const horizontal = city.streets.filter((s) => s.y1 === s.y2).map((s) => s.y1);
  const closest = (list: number[], v: number) => list.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a));
  const top = Math.min(...horizontal), expressway = city.races.find((r) => r.width > city.asphaltWidth)!;
  const ramps = city.ramps.map((r) => r.x1), detour = (v: number) => Math.abs(v - from.x) + Math.abs(v - target.x);
  const best = (list: number[]) => list.reduce((a, b) => (detour(b) < detour(a) ? b : a));

  if (from.y < top - 100) { // on the expressway or on a ramp
    const ramp = closest(ramps, from.x), onRamp = Math.abs(ramp - from.x) < 90 && from.y > expressway.line[0].y + 200;
    if (onRamp) return [from, { x: ramp, y: target.y }, target];
    const { line } = expressway, near = (p: Point) => line.reduce((a, q, i) => (away(q, p) < away(line[a], p) ? i : a), 0);
    const exit = target.y < top ? target : { x: best(ramps), y: line[0].y };
    const way: Point[] = [from], end = near(exit);
    const straightOn = Math.abs(from.y - exit.y) < 200 && from.x < exit.x; // already on the last straight
    for (let i = (near(from) + 1) % line.length; !straightOn && i !== end; i = (i + 1) % line.length) way.push(line[i]);
    way.push(exit);
    if (target.y >= top) way.push({ x: exit.x, y: target.y }, target);
    return way;
  }
  const x = closest(vertical, from.x), y = closest(horizontal, from.y);
  if (target.y < top) { // up to the expressway
    const ramp = best(ramps.filter((r) => r < target.x)); // before the start, because it goes one way
    return Math.abs(x - from.x) < Math.abs(y - from.y) && x !== ramp
      ? [from, { x, y }, { x: ramp, y }, { x: ramp, y: target.y }, target] : [from, { x: ramp, y }, { x: ramp, y: target.y }, target];
  }
  if (Math.abs(x - from.x) < Math.abs(y - from.y)) return [from, { x, y: target.y }, target]; // already on a street across
  if (Math.abs(y - target.y) < 1) return [from, target];
  const across = best(vertical);
  return [from, { x: across, y }, { x: across, y: target.y }, target];
}
