import * as THREE from 'three';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { Sheet, BodyShape, Pencil, Line, valueAt } from './car-body';

// The cars of the game. They are our own designs, inspired by the style of well-known classics,
// with no brand names, logos or files. All of them handle the same.

export type Kind = 'paintwork' | 'detail' | 'metal' | 'headlight' | 'brakeLight' | 'black';
export interface Extra { shape: THREE.BufferGeometry; material: Kind }

/** What gives each engine its voice. "rough": 0 = even firing, 1 = gallops like an old V8. */
export interface Engine { cylinders: number; rough: number; turbo?: number }

export interface Design {
  name: string;
  style: string;
  engine: Engine;
  color: number;
  rim: number;
  deepWheel?: boolean;
  shape?: BodyShape; // without a shape, uses the model from the file
  draw?: (sheet: Sheet) => void;
  extras?: (f: BodyShape) => Extra[];
}

const { GLASS, BLACK, GRILLE, CHROME, LENS, TINTED, AMBER, CREASE_LIGHT, WHITE, HEADLIGHT, TAIL_LIGHT, BRAKE_LIGHT, CREASE } = Sheet;

// ---- parts used by several cars ----

const cube = (material: Kind, x: number, y: number, z: number, cx: number, cy: number, cz: number): Extra =>
  ({ material, shape: new THREE.BoxGeometry(cx, cy, cz).translate(x, y, z) });

const onBothSides = (perform: (side: number) => Extra[]) => [-1, 1].flatMap(perform);

function wingBlade(material: Kind, x: number, y: number, span: number, chord: number, tilt = 0.12): Extra {
  const profile = new THREE.Shape();
  profile.moveTo(-chord / 2, 0.02);
  profile.quadraticCurveTo(chord * 0.1, -0.03, chord / 2, 0);
  profile.quadraticCurveTo(chord * 0.1, 0.045, -chord / 2, 0.035);
  return { material, shape: new THREE.ExtrudeGeometry(profile, { depth: span, bevelEnabled: false })
    .translate(0, 0, -span / 2).rotateZ(-tilt).translate(x, y, 0) };
}

function spoiler(f: BodyShape, x: number, high: number, span: number, material: Kind = 'paintwork'): Extra[] {
  const base = valueAt(f.hood, x);
  return [wingBlade(material, x, base + high, span, 0.26), ...onBothSides((l) => [
    cube(material, x + 0.02, base + high / 2 - 0.02, l * span * 0.36, 0.13, high + 0.04, 0.03),
    cube(material, x, base + high + 0.01, l * span / 2, 0.28, 0.09, 0.02)])];
}

function exhausts(f: BodyShape, y: number, zs: number[], radius = 0.045): Extra[] {
  const x = -f.length / 2 + 0.13;
  return onBothSides((l) => zs.flatMap((z): Extra[] => [
    { material: 'metal', shape: new THREE.CylinderGeometry(radius, radius, 0.2, 18, 1, true).rotateZ(Math.PI / 2).translate(x, y, l * z) },
    { material: 'black', shape: new THREE.CircleGeometry(radius * 0.95, 18).rotateY(-Math.PI / 2).translate(x - 0.07, y, l * z) }]));
}

export function mirrors(f: BodyShape, x: number, material: Kind = 'paintwork'): Extra[] {
  const y = valueAt(f.hood, x) + 0.1;
  return onBothSides((l) => [
    { material, shape: new THREE.SphereGeometry(0.1, 18, 12).scale(0.6, 0.62, 1).translate(x, y, l * (f.cabin + 0.13)) },
    cube('black', x + 0.01, y - 0.05, l * (f.cabin + 0.03), 0.05, 0.03, 0.14)]);
}

function roundHeadlight(x: number, y: number, z: number, radius: number, tumble = 0): Extra[] {
  return onBothSides((l): Extra[] => {
    const put = (g: THREE.BufferGeometry) => g.rotateZ(-Math.PI / 2 + tumble).translate(x, y, l * z);
    return [
      { material: 'metal', shape: put(new THREE.TorusGeometry(radius, 0.014, 10, 30).rotateX(Math.PI / 2)) },
      { material: 'paintwork', shape: put(new THREE.CylinderGeometry(radius, radius * 1.1, 0.16, 30, 1, true).translate(0, -0.08, 0)) },
      { material: 'headlight', shape: put(new THREE.SphereGeometry(radius * 1.25, 24, 8, 0, Math.PI * 2, 0, 0.9).scale(1, 0.4, 1).translate(0, -radius * 0.3, 0)) }];
  });
}

/** Blade under the bumper, following the curve of the front. */
function lip(f: BodyShape): Extra {
  const half = f.width / 2 * 0.9, tip = f.length / 2 - valueAt(f.front, f.clearance) + 0.02;
  const plate = new THREE.Shape();
  for (let i = 0; i <= 24; i++) {
    const z = half * (i / 12 - 1), x = tip - f.curve[0] * Math.pow(Math.abs(z) / (f.width / 2), 2.4) - 0.05 * Math.pow(Math.abs(z) / half, 8);
    if (i) plate.lineTo(x, z); else plate.moveTo(x, z);
  }
  plate.lineTo(tip - 0.75, half).lineTo(tip - 0.75, -half);
  return { material: 'detail', shape: new THREE.ExtrudeGeometry(plate, { depth: 0.025, bevelEnabled: false }).rotateX(Math.PI / 2).translate(0, f.clearance + 0.01, 0) };
}

/** Chrome bumper that wraps the front (1) or the back (-1), following the curve of the bodywork. */
function bumper(f: BodyShape, tip: 1 | -1, y: number, high: number, bulge: number): Extra {
  const half = f.width / 2 + 0.02, curve = f.curve[tip > 0 ? 0 : 1], plate = new THREE.Shape();
  const edge = (z: number, inside: number) => f.length / 2 + bulge - inside - curve * Math.pow(Math.abs(z) / half, 2.4) - 0.07 * Math.pow(Math.abs(z) / half, 10);
  for (let i = 0; i <= 40; i++) {
    const z = half * (i / 20 - 1);
    if (i) plate.lineTo(edge(z, 0), z); else plate.moveTo(edge(z, 0), z);
  }
  plate.lineTo(edge(half, 0.34), half).lineTo(edge(half, 0.34), half - 0.05);
  for (let i = 39; i > 0; i--) { const z = (half - 0.05) * (i / 20 - 1); plate.lineTo(edge(z, 0.14), z); }
  plate.lineTo(edge(half, 0.34), 0.05 - half).lineTo(edge(half, 0.34), -half);
  const shape = toCreasedNormals(new THREE.ExtrudeGeometry(plate, { depth: high, bevelSize: 0.03, bevelThickness: 0.035, bevelSegments: 5 }), 0.7)
    .rotateX(Math.PI / 2).translate(0, y + high, 0);
  return { material: 'metal', shape: tip > 0 ? shape : shape.rotateY(Math.PI) };
}
/** Old style mirror: a chrome disc on a thin stem. */
const roundMirrors = (f: BodyShape, x: number) => onBothSides((l) => [
  { material: 'metal', shape: new THREE.SphereGeometry(0.065, 20, 14).scale(0.5, 1, 1).translate(x, valueAt(f.hood, x) + 0.11, l * (f.cabin + 0.1)) },
  cube('metal', x + 0.01, valueAt(f.hood, x) + 0.05, l * (f.cabin + 0.08), 0.018, 0.09, 0.018)]);
const wheelArch = (l: Pencil, f: BodyShape) => f.axles.forEach((x) => l.line(CHROME, 0.014,
  Array.from({ length: 25 }, (_, i) => (i / 24) * Math.PI).flatMap((a) => [x + Math.cos(a) * f.radius * 1.13, f.radius + Math.sin(a) * f.radius * 1.13])));

/** Windows seen from above and licence plate: the same on all, only the positions change. */
export function windows(p: Sheet, windscreen: [number, number], rearWindow: [number, number], base: number, topY: number, glass: string = GLASS): void {
  p.above((l) => {
    const [a, b] = windscreen, [c, d] = rearWindow;
    l.shape(glass, [a, -0.2, b, -0.2, b, base, a, topY], 0.05);
    if (d > c) l.shape(glass, [c, -0.2, d, -0.2, d, topY, c, base * 0.92], 0.05);
  });
}
/** Side window with frame and pillars. */
export function pane(l: Pencil, points: number[], poles: number[][] = [], glass: string = GLASS): void {
  l.shape(glass, points, 0.03);
  for (const c of poles) l.line(BLACK, 0.045, c);
}
const hoodPanel = (l: Pencil, from: number, until: number, width: number) =>
  l.line(CREASE, 0.009, [from, width * 0.96, (from + until) / 2, width, until, width * 0.8, until + 0.02, 0]);

// ---- the cars ----

const outline = (front: number, back: number, L: number): Line =>
  [[-L / 2, back], [-L / 2 + 0.45, (back + 2) / 3], [-L / 2 + 1, 1], [L / 2 - 1.2, 1], [L / 2 - 0.5, (front + 2) / 3], [L / 2, front]];

const ANTELOPE: BodyShape = {
  length: 5, width: 1.92, radius: 0.34, axles: [1.6, -1.22], clearance: 0.19, squareness: 9, crown: 0.025,
  hood: [[-2.5, 0.8], [-2, 0.87], [-1.2, 0.9], [0, 0.88], [1, 0.9], [1.8, 0.87], [2.5, 0.8]],
  shoulder: [[-2.5, 0.8], [-1.9, 0.9], [-1.2, 0.95], [-0.5, 0.9], [0.3, 0.87], [1.2, 0.9], [2, 0.88], [2.5, 0.81]],
  outline: outline(0.96, 0.93, 5), fenders: [0.01, 0.02], widening: [0.012, 0.02],
  front: [[0.19, 0.16], [0.36, 0.05], [0.5, 0.07], [0.72, 0.05], [0.84, 0]], back: [[0.19, 0.18], [0.4, 0.04], [0.7, 0.03], [0.85, 0]], curve: [0.15, 0.08],
  roof: [[-1.86, 0.87], [-1.45, 1.08], [-1.08, 1.27], [-0.75, 1.32], [-0.1, 1.34], [0.22, 1.31], [0.56, 1.11], [0.92, 0.87]], cabin: 0.79, lean: 0.16,
};

export const GARAGE: Design[] = [
  {
    name: 'Kaiju R35', style: 'Japanese legend', engine: { cylinders: 6, rough: 0.25, turbo: 1 }, color: 0x8d959f, rim: 0x3a3d42,
    shape: {
      length: 4.67, width: 1.9, radius: 0.355, axles: [1.42, -1.36], clearance: 0.15, squareness: 5, crown: 0.05,
      hood: [[-2.33, 0.97], [-1.7, 1.01], [-1, 0.98], [0, 0.94], [0.85, 0.95], [1.5, 0.87], [2.05, 0.76], [2.33, 0.66]],
      outline: outline(0.9, 0.93, 4.67), fenders: [0.05, 0.02], widening: [0.035, 0.05],
      front: [[0.15, 0.06], [0.35, 0], [0.55, 0.02], [0.75, 0.2]], back: [[0.15, 0.14], [0.45, 0], [0.75, 0.03], [1, 0.1]], curve: [0.32, 0.13],
      roof: [[-1.95, 0.98], [-1.55, 1.1], [-1, 1.27], [-0.45, 1.36], [0, 1.37], [0.3, 1.32], [0.75, 1.1], [1.06, 0.9]], cabin: 0.76, lean: 0.16,
    },
    draw(p) {
      windows(p, [0.28, 1.02], [-1.75, -0.8], 0.66, 0.53);
      p.side((l) => {
        pane(l, [-1.2, 1.02, 0.78, 1.0, 0.24, 1.29, -0.25, 1.32, -0.75, 1.26, -1.3, 1.08], [[-0.62, 0.98, -0.68, 1.32]]);
        l.line(CREASE, 0.009, [0.82, 0.98, 0.78, 0.35, 0.66, 0.22, -0.5, 0.22, -0.68, 0.45, -0.62, 0.98]);
        l.shape(BLACK, [0.86, 0.72, 1.0, 0.74, 0.92, 0.42, 0.86, 0.4], 0.02).box(GRILLE, -0.5, 0.83, 0.17, 0.03);
        l.shape(HEADLIGHT, [1.86, 0.7, 2.2, 0.62, 2.2, 0.67, 1.8, 0.78], 0.01);
      });
      p.above((l) => {
        hoodPanel(l, 1.1, 2.1, 0.66);
        l.shape(BLACK, [1.32, 0.3, 1.52, 0.26, 1.5, 0.4, 1.34, 0.44], 0.02);
        l.shape(BLACK, [1.62, 0.9, 2.12, 0.55, 2.24, 0.62, 1.95, 0.98], 0.03).shape(HEADLIGHT, [1.72, 0.86, 2.12, 0.6, 2.16, 0.65, 1.8, 0.9], 0.015);
      });
      p.front((l) => {
        l.shape(GRILLE, [-0.4, 0.62, 0.36, 0.62, 0.43, 0.42, 0.34, 0.25, -0.4, 0.25], 0.03).line(CHROME, 0.018, [0, 0.6, 0.35, 0.6, 0.41, 0.43]);
        l.line(BLACK, 0.03, [0, 0.44, 0.43, 0.44]);
        l.shape(BLACK, [0.52, 0.42, 0.86, 0.46, 0.86, 0.28, 0.56, 0.25], 0.03).line(HEADLIGHT, 0.014, [0.6, 0.37, 0.8, 0.39]);
        l.shape(HEADLIGHT, [0.55, 0.66, 0.9, 0.7, 0.9, 0.78, 0.58, 0.71], 0.015);
      });
      p.back((l) => {
        l.box(WHITE, -0.1, 0.5, 0.3, 0.1).tailLight(0.74, 0.8, 0.088).tailLight(0.5, 0.79, 0.074);
        l.shape(BLACK, [-0.4, 0.33, 0.8, 0.33, 0.86, 0.14, -0.4, 0.14], 0.03).line(CREASE, 0.009, [0, 0.66, 0.6, 0.66, 0.7, 0.92]);
      });
    },
    extras: (f) => [...spoiler(f, -2.0, 0.2, 1.5), ...exhausts(f, 0.27, [0.46, 0.6], 0.055), ...mirrors(f, 0.72), lip(f)],
  },
  {
    name: 'Rossa 40', style: 'Mid-engine Italian', engine: { cylinders: 8, rough: 0.12, turbo: 0.6 }, color: 0xc4060c, rim: 0xb9bcc2,
    shape: {
      length: 4.4, width: 1.97, radius: 0.33, axles: [1.22, -1.21], clearance: 0.13, squareness: 6, crown: 0.02,
      hood: [[-2.2, 0.88], [-1.5, 0.93], [-0.8, 0.88], [0, 0.8], [0.7, 0.77], [1.3, 0.69], [1.8, 0.59], [2.2, 0.49]],
      shoulder: [[-2.2, 0.9], [-1.4, 0.94], [-0.6, 0.86], [0.2, 0.79], [0.8, 0.81], [1.25, 0.79], [1.7, 0.68], [2.2, 0.49]],
      outline: [[-2.2, 0.96], [-1.6, 1], [0.6, 0.98], [1.3, 1], [1.8, 0.97], [2.2, 0.9]], fenders: [0, 0], widening: [0.012, 0.02],
      front: [[0.13, 0.1], [0.24, 0.01], [0.34, 0], [0.42, 0.03], [0.5, 0.12]], back: [[0.13, 0.16], [0.4, 0], [0.9, 0.02]], curve: [0.26, 0.05],
      roof: [[-2.0, 0.86], [-1.3, 0.97], [-0.6, 1.08], [-0.15, 1.12], [0.15, 1.1], [0.65, 0.92], [1.08, 0.7]], cabin: 0.74, lean: 0.2,
    },
    draw(p) {
      windows(p, [0.16, 1.02], [-1.5, -0.62], 0.64, 0.5);
      p.side((l) => {
        pane(l, [-0.5, 0.9, 0.72, 0.82, 0.12, 1.06, -0.18, 1.08, -0.42, 1.05], [[0.38, 0.8, 0.36, 1.05]]);
        l.line(CREASE, 0.009, [0.74, 0.8, 0.72, 0.3, 0.6, 0.2, -0.35, 0.2, -0.5, 0.5, -0.45, 0.88]);
        l.line(BLACK, 0.022, [1.95, 0.44, 0.0, 0.44]).line(BLACK, 0.022, [-1.62, 0.44, -2.15, 0.44]);
        l.shape(BLACK, [-0.48, 0.62, -0.12, 0.6, -0.42, 0.42, -0.62, 0.42], 0.03).shape(BLACK, [-0.85, 0.96, -0.6, 0.95, -0.7, 1.03, -0.82, 1.02], 0.02);
      });
      p.above((l) => {
        l.line(CREASE, 0.009, [1.12, 0.62, 1.5, 0.66, 1.95, 0.6, 1.97, 0]).shape(BLACK, [1.42, 0.12, 1.6, 0.12, 1.6, 0.44, 1.42, 0.48], 0.03);
        l.shape(BLACK, [1.5, 0.64, 1.86, 0.55, 1.87, 0.85, 1.56, 0.89], 0.03).shape(CHROME, [1.6, 0.67, 1.83, 0.6, 1.84, 0.8, 1.63, 0.84], 0.02).circle(HEADLIGHT, 1.75, 0.71, 0.055);
        for (let x = -1.42; x < -0.7; x += 0.13) l.line(BLACK, 0.035, [x, 0, x, 0.44]); // engine louvres
      });
      p.front((l) => {
        l.shape(GRILLE, [-0.4, 0.33, 0.3, 0.33, 0.32, 0.2, -0.4, 0.2], 0.02).shape(GRILLE, [0.4, 0.34, 0.78, 0.35, 0.76, 0.21, 0.42, 0.2], 0.02);
      });
      p.back((l) => {
        l.box(GRILLE, -0.4, 0.56, 1.25, 0.24, 0.02).tailLight(0.74, 0.68, 0.082).tailLight(0.53, 0.68, 0.082);
        l.box(WHITE, -0.1, 0.42, 0.3, 0.09).shape(BLACK, [-0.4, 0.34, 0.85, 0.34, 0.8, 0.13, -0.4, 0.13], 0.03);
      });
    },
    extras: (f) => [wingBlade('paintwork', -2.03, 1.17, 1.84, 0.34, 0.05),
      ...onBothSides((l) => [cube('paintwork', -1.98, 1.02, l * 0.91, 0.4, 0.32, 0.045)]),
      ...exhausts(f, 0.25, [0.09], 0.05), ...exhausts(f, 0.25, [0], 0.04), ...mirrors(f, 0.62), lip(f)],
  },
  {
    name: 'Toro V12', style: 'Italian wedge', engine: { cylinders: 12, rough: 0.1 }, color: 0xe39a00, rim: 0x17181a,
    shape: {
      length: 4.78, width: 2.03, radius: 0.352, axles: [1.36, -1.34], clearance: 0.12, squareness: 8, crown: 0.02,
      hood: [[-2.39, 0.86], [-1.7, 0.95], [-0.9, 0.9], [0, 0.78], [0.9, 0.74], [1.5, 0.65], [2, 0.53], [2.39, 0.42]],
      shoulder: [[-2.39, 0.88], [-1.6, 0.97], [-0.8, 0.88], [0, 0.8], [0.8, 0.82], [1.35, 0.83], [1.8, 0.69], [2.39, 0.42]],
      outline: [[-2.39, 0.92], [-1.8, 1], [-1.2, 1], [-0.4, 0.95], [0.6, 0.96], [1.3, 1], [1.9, 0.97], [2.39, 0.88]],
      fenders: [0, 0], widening: [0.02, 0.03],
      front: [[0.12, 0.05], [0.2, 0], [0.3, 0.04], [0.42, 0.14]], back: [[0.12, 0.24], [0.45, 0.08], [0.85, 0]], curve: [0.34, 0.2],
      roof: [[-2.1, 0.86], [-1.4, 1.0], [-0.6, 1.11], [-0.1, 1.14], [0.2, 1.11], [0.8, 0.92], [1.38, 0.67]], cabin: 0.76, lean: 0.3,
    },
    draw(p) {
      windows(p, [0.2, 1.3], [0, 0], 0.62, 0.48);
      p.side((l) => {
        pane(l, [-0.62, 0.95, 0.98, 0.8, 0.2, 1.07, -0.2, 1.09], [[0.52, 0.78, 0.5, 1.05]]);
        l.line(CREASE, 0.009, [0.95, 0.78, 0.86, 0.32, 0.7, 0.2, -0.3, 0.24, -0.6, 0.9]);
        l.shape(BLACK, [-0.35, 0.66, -0.12, 0.42, -0.3, 0.26, -0.72, 0.3, -0.74, 0.62], 0.02).shape(BLACK, [-0.75, 0.98, -0.5, 0.92, -0.95, 0.84, -1.05, 0.93], 0.015);
        l.line(CREASE, 0.014, [0.75, 0.3, -0.1, 0.44]);
      });
      p.above((l) => {
        l.line(CREASE, 0.012, [1.3, 0.5, 2.1, 0.22, 2.22, 0]).line(CREASE, 0.01, [1.3, 0.72, 1.85, 0.52]);
        l.shape(BLACK, [1.6, 0.86, 2.12, 0.5, 2.2, 0.6, 1.85, 0.9], 0.015);
        l.line(HEADLIGHT, 0.022, [1.72, 0.83, 1.95, 0.69, 2.12, 0.56]).line(HEADLIGHT, 0.022, [1.95, 0.69, 2.02, 0.76]);
        for (const x of [-0.75, -1.02, -1.29, -1.56]) l.shape(GLASS, [x, -0.2, x + 0.2, -0.2, x + 0.16, 0.3, x - 0.04, 0.38], 0.01);
        l.shape(BLACK, [-1.5, 0.6, -0.9, 0.62, -1.0, 0.76, -1.45, 0.74], 0.02);
      });
      p.front((l) => {
        l.shape(GRILLE, [0.24, 0.34, 0.86, 0.42, 0.9, 0.2, 0.42, 0.13], 0.015).line(BLACK, 0.02, [0, 0.2, 0.36, 0.2]);
        l.line(HEADLIGHT, 0.018, [0.55, 0.45, 0.85, 0.52]);
      });
      p.back((l) => {
        l.shape(BLACK, [-0.4, 0.78, 0.92, 0.8, 0.86, 0.56, 0.4, 0.5, -0.4, 0.5], 0.02);
        for (const z of [0.46, 0.62, 0.78]) l.line(BRAKE_LIGHT, 0.022, [z - 0.07, 0.74, z, 0.68, z - 0.05, 0.6]).line(BRAKE_LIGHT, 0.022, [z, 0.68, z + 0.08, 0.69]);
        l.box(WHITE, -0.1, 0.53, 0.3, 0.09).shape(GRILLE, [-0.4, 0.42, 0.7, 0.42, 0.82, 0.14, -0.4, 0.14], 0.02);
        for (const z of [0.15, 0.4, 0.65]) l.line(BLACK, 0.03, [z, 0.4, z, 0.12]);
      });
    },
    extras: (f) => [...spoiler(f, -2.12, 0.13, 1.6, 'detail'), ...exhausts(f, 0.36, [0.1], 0.07), ...mirrors(f, 0.85, 'detail'), lip(f)],
  },
  {
    name: 'Citizen 98', style: 'Lowered 90s coupe', engine: { cylinders: 4, rough: 0.15 }, color: 0x0c0b12, rim: 0x4a4238, deepWheel: true,
    shape: {
      length: 4.45, width: 1.71, radius: 0.305, axles: [1.38, -1.24], clearance: 0.11, squareness: 5.2, crown: 0.03,
      hood: [[-2.22, 0.9], [-1.75, 0.93], [-1.2, 0.9], [-0.4, 0.86], [0.6, 0.85], [1.05, 0.87], [1.6, 0.81], [2, 0.73], [2.22, 0.67]],
      outline: [[-2.22, 0.93], [-1.7, 0.98], [-1, 1], [1.2, 1], [1.8, 0.985], [2.22, 0.93]], fenders: [0.015, 0.01], widening: [0.03, 0.03],
      front: [[0.11, 0.04], [0.25, 0], [0.48, 0], [0.55, 0.045], [0.7, 0.11]], back: [[0.11, 0.07], [0.3, 0], [0.56, 0], [0.64, 0.05], [0.9, 0.1]], curve: [0.24, 0.12],
      roof: [[-1.86, 0.9], [-1.5, 1.02], [-1.0, 1.19], [-0.55, 1.29], [-0.1, 1.32], [0.25, 1.285], [0.7, 1.09], [1.16, 0.83]], cabin: 0.72, lean: 0.2,
    },
    draw(p) {
      windows(p, [0.24, 1.1], [-1.72, -0.82], 0.65, 0.52, TINTED);
      p.side((l) => {
        pane(l, [-1.2, 0.95, -1.12, 0.91, 0.94, 0.885, 0.62, 1.07, 0.22, 1.225, -0.2, 1.26, -0.6, 1.23, -0.95, 1.12], [], TINTED);
        l.line('rgb(0,0,0)', 0.075, [-0.34, 0.8, -0.38, 1.35]); // pillar between the windows, in the car color
        l.line(CREASE_LIGHT, 0.007, [0.92, 0.87, 0.9, 0.36, 0.78, 0.2, -0.32, 0.2, -0.36, 0.4, -0.33, 0.87]);
        l.line(CREASE_LIGHT, 0.009, [0.98, 0.46, -0.84, 0.46]).line(CREASE_LIGHT, 0.007, [1.82, 0.52, 2.5, 0.52]).line(CREASE_LIGHT, 0.007, [-1.68, 0.6, -2.5, 0.6]);
        l.box(BLACK, -0.27, 0.735, 0.16, 0.04).line(CREASE_LIGHT, 0.006, [-0.26, 0.775, -0.12, 0.775]);
        // headlight and tail light wrap around the corner
        l.shape(LENS, [1.8, 0.735, 2.5, 0.8, 2.5, 0.55, 1.86, 0.57], 0.03).shape(AMBER, [1.82, 0.715, 1.98, 0.7, 1.98, 0.585, 1.87, 0.59], 0.02);
        l.shape(BRAKE_LIGHT, [-1.93, 0.86, -2.5, 0.88, -2.5, 0.75, -1.93, 0.755], 0.01).shape(AMBER, [-1.93, 0.745, -2.5, 0.745, -2.5, 0.665, -1.97, 0.67], 0.01);
      });
      p.above((l) => {
        l.line(CREASE_LIGHT, 0.008, [1.14, 0.63, 1.6, 0.6, 1.98, 0.42, 2.06, 0]).line(CREASE_LIGHT, 0.012, [1.3, 0.38, 1.98, 0.26]);
        l.shape(LENS, [1.9, 0.62, 2.02, 0.42, 2.5, 0.34, 2.5, 1, 1.86, 1], 0.03);
        l.line(CREASE_LIGHT, 0.008, [-1.88, 0, -1.9, 0.62, -2.4, 0.6]);
      });
      p.front((l) => {
        // wide lens: low tip near the grille, round reflector and amber indicator in the corner
        l.shape(LENS, [0.33, 0.575, 0.48, 0.54, 0.95, 0.545, 0.95, 1, 0.5, 1, 0.36, 0.66], 0.03);
        l.circle(BLACK, 0.57, 0.61, 0.058).circle(HEADLIGHT, 0.57, 0.61, 0.046).shape(AMBER, [0.71, 0.66, 0.84, 0.67, 0.84, 0.57, 0.73, 0.565], 0.02);
        l.line(CREASE_LIGHT, 0.008, [0, 0.53, 0.9, 0.53]);
        l.shape(BLACK, [-0.3, 0.655, 0.31, 0.65, 0.27, 0.565, -0.3, 0.56], 0.02);
        for (const y of [0.585, 0.608, 0.631]) l.line(CREASE_LIGHT, 0.007, [0, y, 0.285, y]);
        l.shape(BLACK, [-0.4, 0.4, 0.47, 0.4, 0.42, 0.22, -0.4, 0.22], 0.025);
        for (const y of [0.28, 0.34]) l.line(CREASE_LIGHT, 0.01, [0, y, 0.44, y]);
        l.line(CREASE_LIGHT, 0.006, [-0.1, 0.405, 0.475, 0.405, 0.42, 0.215, -0.1, 0.215]);
        l.shape(BLACK, [0.57, 0.38, 0.79, 0.385, 0.78, 0.27, 0.58, 0.26], 0.02).line(CREASE_LIGHT, 0.006, [0.57, 0.38, 0.79, 0.385, 0.78, 0.27, 0.58, 0.26, 0.57, 0.38]);
      });
      p.back((l) => {
        l.box(BRAKE_LIGHT, 0.42, 0.755, 0.55, 0.115, 0.012).box(AMBER, 0.62, 0.665, 0.35, 0.082, 0.01).box(CHROME, 0.44, 0.665, 0.165, 0.082, 0.01);
        l.line(BLACK, 0.008, [0.61, 0.66, 0.61, 0.87]).line(BLACK, 0.01, [0.42, 0.75, 1, 0.75]);
        l.box(BLACK, -0.1, 0.665, 0.32, 0.13, 0.02).line(CREASE_LIGHT, 0.006, [0, 0.8, 0.225, 0.8, 0.225, 0.66, 0, 0.66]);
        l.line(CREASE_LIGHT, 0.012, [0, 0.6, 0.9, 0.6]).line(CREASE_LIGHT, 0.007, [0, 0.62, 0.38, 0.62, 0.4, 0.95]).line(CREASE_LIGHT, 0.008, [0, 0.24, 0.9, 0.24]);
      });
    },
    extras: (f) => [...exhausts(f, 0.17, [0.52], 0.052).slice(2), ...mirrors(f, 0.86), lip(f), wingBlade('paintwork', -1.99, 0.915, 1.22, 0.24, -0.1)],
  },
  {
    name: 'Stallion 67', style: 'American classic', engine: { cylinders: 8, rough: 0.9 }, color: 0x123a2a, rim: 0xb4b8be,
    shape: {
      length: 4.66, width: 1.82, radius: 0.34, axles: [1.45, -1.27], clearance: 0.18, squareness: 6, crown: 0.035,
      hood: [[-2.33, 0.9], [-1.7, 0.94], [-1, 0.93], [0, 0.9], [0.7, 0.93], [1.5, 0.91], [2.1, 0.86], [2.33, 0.82]],
      outline: outline(0.94, 0.95, 4.66), fenders: [0.02, 0.03], widening: [0.015, 0.02],
      front: [[0.18, 0.18], [0.4, 0.05], [0.55, 0.08], [0.85, 0]], back: [[0.18, 0.2], [0.45, 0.02], [0.7, 0.08], [0.92, 0]], curve: [0.1, 0.06],
      roof: [[-2.12, 0.9], [-1.5, 1.09], [-0.8, 1.27], [-0.35, 1.32], [0, 1.31], [0.25, 1.26], [0.55, 1.08], [0.82, 0.88]], cabin: 0.74, lean: 0.18,
    },
    draw(p) {
      windows(p, [0.26, 0.78], [-1.75, -0.95], 0.66, 0.56);
      p.side((l) => {
        pane(l, [-0.62, 0.98, 0.6, 0.97, 0.22, 1.23, -0.3, 1.27, -0.66, 1.23], [[0.36, 0.95, 0.34, 1.25]]);
        for (const x of [-0.82, -0.92, -1.02]) l.line(BLACK, 0.045, [x, 1.0, x + 0.05, 1.15]);
        l.line(CREASE, 0.009, [0.7, 0.92, 0.72, 0.3, -0.5, 0.3, -0.62, 0.92]).line(CHROME, 0.016, [1.0, 0.24, -0.82, 0.24]);
        l.shape(BLACK, [-0.62, 0.8, -0.72, 0.8, -0.95, 0.52, -0.72, 0.56], 0.02).line(CREASE, 0.014, [2.1, 0.7, -0.62, 0.64]);
        l.box(CHROME, -0.46, 0.78, 0.15, 0.028);
        l.box(WHITE, -0.85, 0.32, 1.85, 0.045, 0).box(WHITE, -0.85, 0.385, 1.85, 0.015, 0);
      });
      p.above((l) => {
        l.box(WHITE, -2.4, 0.1, 4.8, 0.19, 0).shape(GLASS, [0.26, -0.2, 0.78, -0.2, 0.78, 0.66, 0.26, 0.56], 0.05).shape(GLASS, [-1.75, -0.2, -0.95, -0.2, -0.95, 0.56, -1.75, 0.6], 0.05);
        hoodPanel(l, 0.9, 2.2, 0.7);
      });
      p.front((l) => {
        l.box(BLACK, -0.4, 0.5, 1.24, 0.27, 0.03).box(GRILLE, -0.4, 0.52, 0.92, 0.23, 0.02).line(CHROME, 0.016, [0, 0.5, 0.84, 0.5, 0.84, 0.77, 0, 0.77]);
        for (let y = 0.56; y < 0.74; y += 0.045) l.line(BLACK, 0.012, [0, y, 0.5, y]);
        l.circle(CHROME, 0.34, 0.63, 0.068).circle(HEADLIGHT, 0.34, 0.63, 0.052);
        l.box(GRILLE, -0.4, 0.27, 0.95, 0.08);
      });
      p.back((l) => {
        l.box(BLACK, -0.4, 0.6, 1.22, 0.2, 0.02);
        for (const z of [0.42, 0.54, 0.66]) l.box(CHROME, z - 0.012, 0.608, 0.108, 0.184).box(BRAKE_LIGHT, z, 0.62, 0.084, 0.16);
        l.circle(CHROME, 0, 0.7, 0.07).box(WHITE, -0.1, 0.3, 0.3, 0.1);
      });
    },
    extras: (f) => [...roundHeadlight(2.27, 0.635, 0.68, 0.092), ...mirrors(f, 0.5, 'metal'), ...exhausts(f, 0.27, [0.5], 0.05),
      wingBlade('paintwork', -2.26, 0.92, 1.6, 0.2, -0.25), cube('metal', 2.28, 0.43, 0, 0.09, 0.09, 1.66), cube('metal', -2.27, 0.47, 0, 0.09, 0.09, 1.68),
      cube('paintwork', 1.25, 0.94, 0, 0.62, 0.07, 0.42), cube('black', 1.57, 0.94, 0, 0.02, 0.05, 0.36)],
  },
  {
    name: 'Antelope 67', style: 'Four-door American sedan', engine: { cylinders: 8, rough: 1 }, color: 0x08080a, rim: 0xc9ccd2, deepWheel: true,
    shape: ANTELOPE,
    draw(p) {
      windows(p, [0.27, 0.86], [-1.62, -0.98], 0.7, 0.57, TINTED);
      p.side((l) => {
        const glass = [0.76, 0.93, 0.28, 1.25, -0.3, 1.29, -0.8, 1.25, -1.2, 1.09, -1.34, 0.96];
        pane(l, glass, [], TINTED);
        l.line(CHROME, 0.018, [...glass, 0.76, 0.93]).line(CHROME, 0.02, [-0.3, 0.93, -0.32, 1.29]).line(BLACK, 0.016, [0.4, 0.93, 0.36, 1.2]);
        l.line(CREASE_LIGHT, 0.008, [0.84, 0.9, 0.82, 0.27, -0.28, 0.27, -0.28, 0.92]).line(CREASE_LIGHT, 0.008, [-0.28, 0.27, -0.86, 0.27, -0.98, 0.62, -1.12, 0.7, -1.1, 0.92]);
        l.line(CHROME, 0.022, [1.2, 0.43, -0.78, 0.43]).line(CHROME, 0.022, [-1.62, 0.43, -2.4, 0.47]).line(CHROME, 0.022, [2.05, 0.43, 2.3, 0.44]);
        l.line(CHROME, 0.02, [0.95, 0.225, -0.75, 0.225]).box(CHROME, -0.2, 0.76, 0.17, 0.026).box(CHROME, -1.0, 0.77, 0.17, 0.026);
        wheelArch(l, ANTELOPE);
        l.shape(CHROME, [2.28, 0.76, 2.5, 0.76, 2.5, 0.5, 2.28, 0.5], 0.015).shape(WHITE, [2.31, 0.73, 2.5, 0.73, 2.5, 0.53, 2.31, 0.53], 0.01);
        for (const y of [0.6, 0.665]) l.line(CHROME, 0.01, [2.3, y, 2.5, y]);
      });
      p.above((l) => {
        l.line(CHROME, 0.02, [0.86, 0, 0.86, 0.7]).line(CREASE_LIGHT, 0.009, [0.98, 0.72, 1.7, 0.74, 2.44, 0.66]).line(CREASE_LIGHT, 0.012, [1.0, 0.3, 2.44, 0.2]);
        l.line(CHROME, 0.03, [2.47, 0, 2.44, 0.5, 2.36, 0.9]).line(CREASE_LIGHT, 0.009, [-1.78, 0, -1.8, 0.7, -2.42, 0.68]);
      });
      p.front((l) => {
        l.box(BLACK, -0.4, 0.5, 1.4, 0.25, 0.02).line(CHROME, 0.024, [0, 0.765, 0.98, 0.765]);
        for (const y of [0.535, 0.575, 0.615, 0.655, 0.695, 0.735]) l.line(CHROME, 0.013, [0, y, 0.47, y]);
        l.line(CHROME, 0.014, [0.49, 0.5, 0.49, 0.76]).box(CHROME, 0.5, 0.51, 0.37, 0.235, 0.03);
        for (const z of [0.592, 0.772]) l.circle(BLACK, z, 0.628, 0.088).circle(HEADLIGHT, z, 0.628, 0.068);
        l.box(WHITE, 0.885, 0.52, 0.12, 0.21, 0.01);
        for (const y of [0.59, 0.66]) l.line(CHROME, 0.01, [0.88, y, 1, y]);
        l.box(BLACK, -0.4, 0.2, 1.3, 0.1, 0.02).box(AMBER, 0.52, 0.235, 0.2, 0.045);
      });
      p.back((l) => {
        l.line(CHROME, 0.018, [0, 0.755, 0.94, 0.755]).box(BLACK, -0.4, 0.52, 1.33, 0.2, 0.015);
        for (const z of [0.42, 0.59, 0.76]) l.box(CHROME, z - 0.012, 0.548, 0.164, 0.134).box(BRAKE_LIGHT, z, 0.56, 0.14, 0.11);
        l.line(CHROME, 0.012, [0, 0.62, 0.38, 0.62]).box(WHITE, -0.1, 0.2, 0.3, 0.1);
      });
    },
    extras: (f) => [bumper(f, 1, 0.37, 0.055, 0.04), bumper(f, -1, 0.39, 0.055, 0.04), ...roundMirrors(f, 0.66), ...exhausts(f, 0.21, [0.55], 0.04)],
  },
  {
    name: 'Sky 34', style: '90s Japanese coupe', engine: { cylinders: 6, rough: 0.1, turbo: 0.9 }, color: 0x0b3fae, rim: 0xc3c6cb,
    shape: {
      length: 4.6, width: 1.8, radius: 0.335, axles: [1.38, -1.29], clearance: 0.14, squareness: 7, crown: 0.03,
      hood: [[-2.3, 0.96], [-1.6, 0.98], [-1, 0.94], [0, 0.91], [0.9, 0.92], [1.6, 0.86], [2.1, 0.78], [2.3, 0.73]],
      outline: outline(0.93, 0.94, 4.6), fenders: [0.02, 0.01], widening: [0.03, 0.035],
      front: [[0.14, 0], [0.4, 0], [0.6, 0.05], [0.78, 0.1]], back: [[0.14, 0.08], [0.4, 0], [0.7, 0.03], [0.96, 0.05]], curve: [0.2, 0.08],
      roof: [[-1.78, 0.96], [-1.3, 1.17], [-0.95, 1.31], [-0.4, 1.36], [0.05, 1.36], [0.32, 1.31], [0.7, 1.1], [1.04, 0.88]], cabin: 0.74, lean: 0.16,
    },
    draw(p) {
      windows(p, [0.32, 0.99], [-1.65, -0.98], 0.66, 0.54);
      p.side((l) => {
        pane(l, [-1.22, 1.03, 0.78, 0.98, 0.28, 1.28, -0.35, 1.31, -0.88, 1.27], [[-0.52, 0.95, -0.55, 1.33]]);
        l.line(CREASE, 0.009, [0.84, 0.96, 0.82, 0.3, 0.72, 0.22, -0.5, 0.22, -0.58, 0.4, -0.54, 0.95]).line(CREASE, 0.013, [2.0, 0.62, -2.1, 0.68]);
        l.box(BLACK, -0.42, 0.79, 0.16, 0.035).shape(BLACK, [0.9, 0.68, 1.0, 0.68, 0.94, 0.5, 0.88, 0.5], 0.01);
        l.shape(HEADLIGHT, [1.98, 0.62, 2.2, 0.6, 2.2, 0.71, 1.94, 0.74], 0.01);
      });
      p.above((l) => hoodPanel(l, 1.08, 2.16, 0.68).shape(BLACK, [1.5, 0.22, 1.72, 0.2, 1.72, 0.4, 1.5, 0.42], 0.015));
      p.front((l) => {
        l.shape(BLACK, [0.42, 0.72, 0.84, 0.74, 0.84, 0.58, 0.46, 0.59], 0.015).circle(HEADLIGHT, 0.72, 0.655, 0.055).circle(HEADLIGHT, 0.56, 0.652, 0.042).line(HEADLIGHT, 0.012, [0.46, 0.605, 0.8, 0.597]);
        l.shape(GRILLE, [-0.4, 0.7, 0.36, 0.7, 0.34, 0.6, -0.4, 0.6], 0.015);
        l.shape(GRILLE, [-0.4, 0.47, 0.5, 0.47, 0.46, 0.21, -0.4, 0.21], 0.025).line(CHROME, 0.1, [0, 0.33, 0.38, 0.33]).line(GRILLE, 0.012, [0, 0.33, 0.42, 0.33]);
        l.shape(GRILLE, [0.58, 0.44, 0.8, 0.45, 0.8, 0.26, 0.56, 0.24], 0.02);
      });
      p.back((l) => {
        l.tailLight(0.7, 0.76, 0.1).tailLight(0.45, 0.76, 0.08).line(CREASE, 0.009, [0, 0.62, 0.56, 0.62, 0.58, 0.93]);
        l.box(WHITE, -0.1, 0.66, 0.3, 0.1).shape(BLACK, [-0.4, 0.27, 0.7, 0.27, 0.74, 0.14, -0.4, 0.14], 0.02);
      });
    },
    extras: (f) => [...spoiler(f, -2.06, 0.27, 1.56), ...exhausts(f, 0.25, [0.55], 0.065), ...mirrors(f, 0.76), lip(f)],
  },
  {
    name: 'Scarab Turbo', style: 'German sports car', engine: { cylinders: 6, rough: 0.4, turbo: 0.7 }, color: 0xd8d5cc, rim: 0x55585e,
    shape: {
      length: 4.29, width: 1.8, radius: 0.32, axles: [1.2, -1.08], clearance: 0.15, squareness: 2.9, crown: 0.03,
      hood: [[-2.14, 0.66], [-1.8, 0.8], [-1.2, 0.9], [-0.4, 0.88], [0.5, 0.86], [1.1, 0.79], [1.7, 0.67], [2.14, 0.53]],
      outline: outline(0.8, 0.84, 4.29), fenders: [0.13, 0.06], widening: [0.03, 0.075],
      front: [[0.15, 0.08], [0.35, 0], [0.5, 0.04], [0.65, 0.2]], back: [[0.15, 0.1], [0.4, 0], [0.6, 0.1], [0.8, 0.3]], curve: [0.32, 0.26],
      roof: [[-1.95, 0.72], [-1.5, 0.95], [-1, 1.14], [-0.4, 1.28], [0, 1.31], [0.25, 1.27], [0.52, 1.1], [0.82, 0.83]], cabin: 0.68, lean: 0.2,
    },
    draw(p) {
      windows(p, [0.24, 0.77], [-1.22, -0.62], 0.62, 0.5);
      p.side((l) => {
        pane(l, [-1.02, 0.97, 0.58, 0.93, 0.2, 1.22, -0.25, 1.24, -0.7, 1.13], [[-0.36, 0.9, -0.38, 1.26]]);
        l.line(CREASE, 0.009, [0.66, 0.86, 0.68, 0.3, -0.4, 0.3, -0.52, 0.5, -0.38, 0.88]).line(BLACK, 0.03, [0.76, 0.24, -0.62, 0.24]);
        l.box(BLACK, -0.3, 0.75, 0.15, 0.03).shape(BLACK, [-0.78, 0.68, -0.66, 0.66, -0.7, 0.4, -0.76, 0.38], 0.02);
      });
      p.above((l) => {
        l.line(CREASE, 0.009, [0.88, 0.5, 1.5, 0.46, 1.98, 0.3, 2.0, 0]);
        for (let x = -1.72; x < -1.34; x += 0.06) l.line(BLACK, 0.025, [x, 0, x, 0.36]);
      });
      p.front((l) => l.line(BLACK, 0.03, [0, 0.44, 0.8, 0.44]).shape(GRILLE, [-0.4, 0.34, 0.5, 0.34, 0.48, 0.24, -0.4, 0.24], 0.02)
        .box(TAIL_LIGHT, 0.56, 0.34, 0.16, 0.055).box(HEADLIGHT, 0.58, 0.25, 0.12, 0.045));
      p.back((l) => l.box(BRAKE_LIGHT, -0.4, 0.55, 1.1, 0.085, 0.01).box(BRAKE_LIGHT, 0.52, 0.53, 0.32, 0.12, 0.02).line(BLACK, 0.03, [0, 0.45, 0.8, 0.45])
        .box(WHITE, -0.1, 0.32, 0.3, 0.1).line(BLACK, 0.05, [0, 0.2, 0.62, 0.2]));
    },
    extras: (f) => [...roundHeadlight(1.68, 0.7, 0.64, 0.098, 0.5), ...mirrors(f, 0.52), ...exhausts(f, 0.23, [0.42, 0.53], 0.04),
      wingBlade('paintwork', -1.86, 0.98, 1.28, 0.5, -0.14), wingBlade('black', -2.02, 1.0, 1.36, 0.22, -0.3), cube('paintwork', -1.7, 0.87, 0, 0.36, 0.2, 0.9)],
  },
  {
    name: 'Rotor 7', style: 'Smooth-curved Japanese', engine: { cylinders: 4, rough: 0.5, turbo: 0.8 }, color: 0x7a0f2b, rim: 0xd0d2d6,
    shape: {
      length: 4.28, width: 1.78, radius: 0.32, axles: [1.22, -1.2], clearance: 0.13, squareness: 3.1, crown: 0.05,
      hood: [[-2.14, 0.84], [-1.6, 0.92], [-1, 0.9], [0, 0.82], [0.7, 0.83], [1.3, 0.76], [1.8, 0.64], [2.14, 0.5]],
      outline: [[-2.14, 0.84], [-1.7, 0.95], [-1.1, 1], [-0.2, 0.94], [0.6, 0.95], [1.2, 1], [1.7, 0.94], [2.14, 0.76]],
      fenders: [0.09, 0.05], widening: [0.03, 0.04],
      front: [[0.13, 0.04], [0.28, 0], [0.45, 0.06], [0.62, 0.26]], back: [[0.13, 0.12], [0.4, 0], [0.65, 0.03], [0.88, 0.16]], curve: [0.38, 0.26],
      roof: [[-1.85, 0.88], [-1.3, 1.02], [-0.8, 1.16], [-0.35, 1.22], [0, 1.22], [0.25, 1.17], [0.6, 0.99], [0.95, 0.78]], cabin: 0.7, lean: 0.24,
    },
    draw(p) {
      windows(p, [0.24, 0.9], [-1.7, -0.62], 0.62, 0.46);
      p.side((l) => {
        pane(l, [-0.95, 0.96, 0.7, 0.88, 0.2, 1.13, -0.22, 1.16, -0.62, 1.1], [[-0.48, 0.86, -0.5, 1.18]]);
        l.line(CREASE, 0.009, [0.72, 0.84, 0.7, 0.3, 0.58, 0.2, -0.45, 0.2, -0.58, 0.45, -0.5, 0.86]);
        l.shape(BLACK, [0.76, 0.6, 0.86, 0.6, 0.86, 0.36, 0.78, 0.38], 0.03);
      });
      p.above((l) => {
        l.line(CREASE, 0.009, [0.98, 0.58, 1.5, 0.5, 1.95, 0.4, 1.98, 0]).line(CREASE, 0.01, [1.5, 0.52, 1.88, 0.46, 1.86, 0.74, 1.52, 0.8, 1.5, 0.52]);
      });
      p.front((l) => l.shape(GRILLE, [-0.4, 0.38, 0.36, 0.38, 0.42, 0.28, 0.34, 0.18, -0.4, 0.18], 0.04)
        .shape(HEADLIGHT, [0.52, 0.42, 0.74, 0.44, 0.74, 0.37, 0.54, 0.35], 0.03).shape(GRILLE, [0.52, 0.3, 0.72, 0.31, 0.7, 0.2, 0.52, 0.19], 0.03));
      p.back((l) => {
        l.shape(BLACK, [-0.4, 0.78, 0.68, 0.78, 0.8, 0.7, 0.72, 0.6, -0.4, 0.6], 0.04).tailLight(0.62, 0.69, 0.062).tailLight(0.46, 0.69, 0.062);
        l.box(WHITE, -0.1, 0.44, 0.3, 0.1).shape(BLACK, [-0.4, 0.27, 0.6, 0.27, 0.64, 0.13, -0.4, 0.13], 0.03);
      });
    },
    extras: (f) => [...spoiler(f, -1.9, 0.19, 1.34), ...exhausts(f, 0.23, [0.48], 0.06), ...mirrors(f, 0.66), lip(f)],
  },
  { name: 'Ember GT', style: 'Hypercar', engine: { cylinders: 10, rough: 0.2 }, color: 0x12b3a4, rim: 0x24262a },
];
