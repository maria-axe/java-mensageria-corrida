// The drawings of the race dashboard, computed only once.

// ---- rev counter: 0 to 8 thousand revolutions over 220 degrees; speed sits below ----

const START = 160, SWEEP = 220;
const onCircle = (radius: number, degrees: number) => {
  const a = (degrees * Math.PI) / 180;
  return { x: +(140 + Math.cos(a) * radius).toFixed(1), y: +(140 + Math.sin(a) * radius).toFixed(1) };
};
const arc = (radius: number, from: number, until: number) => {
  const a = onCircle(radius, from), b = onCircle(radius, until);
  return `M${a.x} ${a.y} A${radius} ${radius} 0 ${Math.abs(until - from) > 180 ? 1 : 0} ${until > from ? 1 : 0} ${b.x} ${b.y}`;
};
export const ARCS = {
  tyre: arc(121, 152, 306), nitro: arc(121, 494, 322), // the nitro one fills from bottom to top
  ring: arc(105, START, START + SWEEP * 0.86), redline: arc(105, START + SWEEP * 0.87, START + SWEEP),
};
export const MARKS = Array.from({ length: 17 }, (_, i) => {
  const degrees = START + (i / 16) * SWEEP, whole = i % 2 === 0;
  const outside = onCircle(110, degrees), inside = onCircle(whole ? 98 : 101, degrees), text = onCircle(83, degrees);
  return { x1: outside.x, y1: outside.y, x2: inside.x, y2: inside.y, tx: text.x, ty: text.y, number: whole ? String(i / 2) : '' };
});
/** Where the needle turns to, from 0 to 100% of the revolutions. */
export const needleTransform = (rpm: number) => `rotate(${(START + 90 - 360 + (rpm / 100) * SWEEP).toFixed(1)}deg)`;

// ---- digital display: each digit lights some of the seven segments ----

export const SEGMENTS = ['M3 0H17L14 3H6Z', 'M18 1V15L15 13V4Z', 'M18 17V31L15 28V19Z', 'M3 32H17L14 29H6Z',
  'M2 17V31L5 28V19Z', 'M2 1V15L5 13V4Z', 'M4 16L6 14.5H14L16 16L14 17.5H6Z'];
const LIT_SEGMENTS = ['012345', '12', '01346', '01236', '1256', '02356', '023456', '012', '0123456', '012356'];

/** Three places; the ones on the left stay off when unused. */
export function digits(number: number): boolean[][] {
  return String(number).padStart(3, ' ').split('')
    .map((d) => SEGMENTS.map((_, i) => d !== ' ' && LIT_SEGMENTS[+d].includes(String(i))));
}

const SHIFTS = [0, 45, 90, 135, 185, 235]; // the speed at which each gear engages

/** Gear and revs (0 to 100% of the counter) at a speed: the drawing and the sound use the same ones. */
export function revs(kmh: number): { gear: number; rpm: number } {
  const gear = SHIFTS.filter((v) => kmh >= v).length;
  const from = SHIFTS[gear - 1], until = SHIFTS[gear] ?? 360;
  return { gear, rpm: kmh < 1 ? 8 : 25 + ((kmh - from) / (until - from)) * 75 };
}
