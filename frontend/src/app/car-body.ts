import * as THREE from 'three';
import { carFinish } from './surfaces';

// Builds a car body from measurements, with no 3D file.
// The idea is that of a model maker: sections along the length, joined by a skin.
// Headlights, windows, grilles and creases are drawn on a sheet and projected on the bodywork.
// All in metres: front at +x, height in y, sides in z.

export type Line = [number, number][];
type Pair = [number, number]; // [front, back]

export interface BodyShape {
  length: number;
  width: number;
  radius: number;           // of the wheel
  axles: Pair;           // x position of the wheels
  clearance: number;            // height from the ground
  hood: Line;            // height of the hood, beltline and boot lid, along x
  outline: Line;          // half width along x (1 = full width)
  squareness: number;          // 2 = round, 8 = square
  crown: number;          // how much the hood drops from the middle to the sides
  shoulder?: Line;          // height of the flank along x; without it, follows the hood
  fenders: Pair;       // how much the fender rises above the hood
  widening: Pair;          // how much the wheel arch bulges out
  front: Line;          // setback of the front according to height
  back: Line;
  curve: Pair;           // how curved the front and back are, seen from above
  roof: Line;            // cabin outline, from back to front
  cabin: number;         // half width at the base of the windows
  lean: number;        // how much the side windows lean inwards
}

const SCALE = 409.6, SHEET = [2048, 1536] as const;
const smooth = (t: number) => { const u = Math.max(0, Math.min(1, t)); return u * u * (3 - 2 * u); };

/** Value of the line at a point, passing smoothly through the given points without ripples. */
export function valueAt(line: Line, x: number): number {
  const end = line.length - 1;
  if (x <= line[0][0]) return line[0][1];
  if (x >= line[end][0]) return line[end][1];
  const i = line.findIndex((p) => p[0] > x) - 1;
  const slope = (k: number) => (line[k + 1][1] - line[k][1]) / (line[k + 1][0] - line[k][0]);
  const tangent = (k: number) => {
    if (k === 0) return slope(0);
    if (k === end) return slope(end - 1);
    const a = slope(k - 1), b = slope(k);
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  };
  const [x0, y0] = line[i], [x1, y1] = line[i + 1], d = x1 - x0, t = (x - x0) / d, t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * y0 + (t3 - 2 * t2 + t) * d * tangent(i) + (3 * t2 - 2 * t3) * y1 + (t3 - t2) * d * tangent(i + 1);
}

/** Joins the sections into a skin. Each section goes from one side of the car to the other. */
function skin(sections: THREE.Vector3[][]): THREE.BufferGeometry {
  const n = sections[0].length, indices: number[] = [];
  for (let i = 0; i + 1 < sections.length; i++) {
    for (let k = 0; k + 1 < n; k++) {
      const a = i * n + k, b = a + 1, c = a + n, d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }
  const shape = new THREE.BufferGeometry().setFromPoints(sections.flat()).setIndex(indices);
  shape.computeVertexNormals();
  return shape;
}

const mirror = (middle: THREE.Vector3[]) => [
  ...middle.map((p) => new THREE.Vector3(p.x, p.y, -p.z)), ...middle.slice(0, -1).reverse()];

/** How many sections and points the bodywork has. From afar, a few are enough. */
export type Detail = 'high' | 'medium' | 'low';
const MESH = {
  high: { steps: 170, cap: 30, sides: 16, around: 34, cabin: [110, 40] },
  medium: { steps: 64, cap: 10, sides: 7, around: 15, cabin: [44, 16] },
  low: { steps: 34, cap: 5, sides: 4, around: 9, cabin: [22, 9] },
};

function underside(f: BodyShape, detail: Detail): THREE.BufferGeometry {
  const tip = f.length / 2, radius = 0.09;
  const { steps, cap, sides, around } = MESH[detail];
  const section = (start: number, shrink: number, core: number): THREE.Vector3[] => {
    const points: THREE.Vector3[] = [];
    // height: 0 = sill, 1 = middle of the door, 2 = hood; wide: 1 = flank, 0 = middle of the car
    const put = (height: number, wide: number) => {
      let x = start, y = 0, z = 0;
      // the front setback depends on the height, which depends on where the point fell: repeats until it settles
      for (let phase = 0; phase < 6; phase++) {
        const w = (f.width / 2) * valueAt(f.outline, x) - shrink;
        const center = valueAt(f.hood, x), flank = f.shoulder ? valueAt(f.shoulder, x) : center;
        const topY = center + (flank - center) * smooth((wide - 0.3) / 0.55) - shrink;
        const base = f.clearance + shrink * 0.6, middle = base + (topY - base) * 0.5;
        y = height < 1 ? base + (middle - base) * height : middle + (topY - middle) * (height - 1);
        z = w * wide;
        const high = smooth((y - middle) / (topY - middle));
        const rise = [0, 1].reduce((t, e) => t + f.fenders[e] * Math.exp(-(((x - f.axles[e]) / 0.42) ** 2)), 0);
        y += high * (rise * Math.exp(-(((wide - 0.8) / 0.2) ** 2)) - f.crown * wide * wide);
        for (const e of [0, 1]) { // the wheel arch bulges around the tyre
          const d = Math.hypot(x - f.axles[e], y - f.radius);
          z += f.widening[e] * Math.exp(-(((d - f.radius * 1.1) / 0.17) ** 2)) * smooth((wide - 0.6) / 0.3);
        }
        const atMiddle = smooth((f.axles[0] - x) / 0.5) * smooth((x - f.axles[1]) / 0.5);
        z -= 0.012 * atMiddle * Math.exp(-(((y - middle - 0.02) / 0.05) ** 2)) * smooth((wide - 0.8) / 0.2); // door crease
        y = base + (y - base) * core; // the cap closes down to the lower edge
        z *= core;
        // the setback spreads over a stretch longer than itself; otherwise the bodywork folds over
        const zz = Math.pow(Math.abs(z) / (f.width / 2), 2.4);
        const atFront = valueAt(f.front, y) + f.curve[0] * zz, behind = valueAt(f.back, y) + f.curve[1] * zz;
        const dF = Math.max(0.8, atFront * 2.4), dT = Math.max(0.6, behind * 2.4);
        x = start - atFront * smooth((start - (tip - dF)) / dF) + behind * smooth((-start - (tip - dT)) / dT);
      }
      points.push(new THREE.Vector3(x, y, z));
    };
    for (let k = 0; k < sides; k++) put(k / sides, 1 - 0.055 * (1 - k / sides) ** 2);
    for (let k = 0; k <= around; k++) {
      const a = (k / around) * Math.PI / 2;
      put(1 + Math.pow(Math.sin(a), 2 / f.squareness), k === around ? 0 : Math.pow(Math.cos(a), 2 / f.squareness));
    }
    return mirror(points);
  };
  const sections: THREE.Vector3[][] = [];
  for (let k = 0; k < cap; k++) sections.push(section(-tip, radius, k / cap));
  for (let k = 0; k <= 6; k++) { const a = (k / 6) * Math.PI / 2; sections.push(section(-tip + radius * (1 - Math.cos(a)), radius * (1 - Math.sin(a)), 1)); }
  for (let k = 1; k < steps; k++) sections.push(section(-tip + radius + (k / steps) * (f.length - radius * 2), 0, 1));
  for (let k = 6; k >= 0; k--) { const a = (k / 6) * Math.PI / 2; sections.push(section(tip - radius * (1 - Math.cos(a)), radius * (1 - Math.sin(a)), 1)); }
  for (let k = cap - 1; k >= 0; k--) sections.push(section(tip, radius, k / cap));
  return skin(sections);
}

function cabin(f: BodyShape, detail: Detail): THREE.BufferGeometry {
  const from = f.roof[0][0], until = f.roof[f.roof.length - 1][0], [steps, around] = MESH[detail].cabin;
  const largest = Math.max(...f.roof.map((p) => p[1]));
  const sections: THREE.Vector3[][] = [];
  for (let i = 0; i <= steps; i++) {
    const x = from + (i / steps) * (until - from);
    const beltline = valueAt(f.hood, x) - 0.05, high = Math.max(valueAt(f.roof, x) - beltline, 0.002);
    const points: THREE.Vector3[] = [];
    // the base narrows a little at the ends, like a curved windscreen
    const edge = 1 - 0.1 * Math.max(0, 1 - (until - x) / 0.5) ** 2 - 0.14 * Math.max(0, 1 - (x - from) / 0.6) ** 2;
    for (let k = 0; k <= around; k++) {
      const a = (k / around) * Math.PI / 2, y = high * Math.pow(Math.sin(a), 2 / 5.5);
      const w = f.cabin * edge * (1 - (f.lean * y) / (largest - 0.8));
      const z = k === around ? 0 : w * Math.pow(Math.cos(a), 2 / 5.5);
      const curved = 0.09 * (z / f.cabin) ** 2; // curved front and rear windows
      const middle = (from + until) / 2;
      points.push(new THREE.Vector3(x - curved * Math.max(-1, Math.min(1, (x - middle) / 0.8)), beltline + y - 0.025 * (z / f.cabin) ** 2 * smooth(high / 0.3), z));
    }
    sections.push(mirror(points));
  }
  return skin(sections);
}

/** Sheet where windows, headlights and creases are drawn. As the car is symmetrical, only half is drawn. */
export class Sheet {
  // Each channel stores one thing: red = tone, green = "not bodywork", blue = brake light.
  static readonly GLASS = 'rgb(4,255,0)';
  static readonly TINTED = 'rgb(48,255,20)';   // light glass, for a dark car
  static readonly AMBER = 'rgb(160,255,170)';
  static readonly CREASE_LIGHT = 'rgba(58,255,0,0.9)'; // crease for a dark car
  static readonly BLACK = 'rgb(16,255,0)';
  static readonly GRILLE = 'rgb(28,255,0)';
  static readonly CHROME = 'rgb(150,255,0)';
  static readonly LENS = 'rgb(122,255,0)';
  static readonly WHITE = 'rgb(200,255,0)';
  static readonly HEADLIGHT = 'rgb(255,255,0)';
  static readonly TAIL_LIGHT = 'rgb(20,255,110)';
  static readonly BRAKE_LIGHT = 'rgb(60,255,255)';
  static readonly CREASE = 'rgba(10,255,0,0.85)';

  readonly screen = document.createElement('canvas');
  readonly plates = new THREE.Vector4(0, 0, 0, 0); // licence plates: bottom and height, front and back
  private readonly c: CanvasRenderingContext2D;

  constructor() {
    [this.screen.width, this.screen.height] = SHEET;
    this.c = this.screen.getContext('2d')!;
    this.c.fillStyle = 'rgb(0,0,0)';
    this.c.fillRect(0, 0, ...SHEET);
    this.c.lineJoin = this.c.lineCap = 'round';
  }

  /** Chooses the view. After this, coordinates are in metres. */
  private view(x: number, y: number, width: number, height: number, originX: number, draw: (c: CanvasRenderingContext2D) => void): void {
    this.c.save();
    this.c.beginPath();
    this.c.rect(x, y, width, height);
    this.c.clip();
    this.c.setTransform(SCALE, 0, 0, -SCALE, x + originX * SCALE, y + height);
    draw(this.c);
    this.c.restore();
  }
  side(d: (l: Pencil) => void): void { this.view(0, 0, 2048, 560, 2.5, (c) => d(new Pencil(c))); }
  above(d: (l: Pencil) => void): void { this.view(0, 560, 2048, 436, 2.5, (c) => d(new Pencil(c))); } // y = distance from the middle
  front(d: (l: Pencil) => void): void { this.view(0, 1000, 436, 536, 0, (c) => d(new Pencil(c, (y, high) => { this.plates.x = y; this.plates.y = high; }))); }  // x = distance from the middle
  back(d: (l: Pencil) => void): void { this.view(440, 1000, 436, 536, 0, (c) => d(new Pencil(c, (y, high) => { this.plates.z = y; this.plates.w = high; }))); }
}

export class Pencil {
  constructor(private readonly c: CanvasRenderingContext2D, private readonly plate?: (y: number, high: number) => void) {}

  /** Polygon with rounded corners. */
  shape(color: string, points: number[], corner = 0.02): this {
    const c = this.c, n = points.length / 2, p = (i: number): [number, number] => [points[(i % n) * 2], points[(i % n) * 2 + 1]];
    const middle = (i: number): [number, number] => [(p(i)[0] + p(i + 1)[0]) / 2, (p(i)[1] + p(i + 1)[1]) / 2];
    c.beginPath();
    c.moveTo(...middle(0));
    for (let i = 1; i <= n; i++) c.arcTo(...p(i), ...middle(i), corner);
    c.closePath();
    c.fillStyle = color;
    c.fill();
    return this;
  }
  box(color: string, x: number, y: number, width: number, height: number, corner = 0.012): this {
    if (color === Sheet.WHITE && x === -0.1) this.plate?.(y, height);
    return this.shape(color, [x, y, x + width, y, x + width, y + height, x, y + height], corner);
  }
  line(color: string, thickness: number, points: number[]): this {
    const c = this.c;
    c.beginPath();
    c.moveTo(points[0], points[1]);
    for (let i = 2; i < points.length; i += 2) c.lineTo(points[i], points[i + 1]);
    c.strokeStyle = color;
    c.lineWidth = thickness;
    c.stroke();
    return this;
  }
  circle(color: string, x: number, y: number, radius: number): this {
    this.c.beginPath();
    this.c.arc(x, y, radius, 0, Math.PI * 2);
    this.c.fillStyle = color;
    this.c.fill();
    return this;
  }
  /** Round tail light: lit ring with a dark core. */
  tailLight(x: number, y: number, radius: number): this {
    return this.circle(Sheet.BLACK, x, y, radius * 1.18).circle(Sheet.BRAKE_LIGHT, x, y, radius).circle(Sheet.TAIL_LIGHT, x, y, radius * 0.62).circle(Sheet.BRAKE_LIGHT, x, y, radius * 0.25);
  }
}

/** Car paint: reads the sheet from the front, side or top, according to the surface direction. */
export function paintwork(sheet: THREE.Texture, f: BodyShape, color: number, lit: boolean): THREE.MeshPhysicalMaterial {
  const mat = new THREE.MeshPhysicalMaterial({ color: color, metalness: 0.5, roughness: 0.34, clearcoat: 1, clearcoatRoughness: 0.18 });
  mat.onBeforeCompile = (p) => {
    p.uniforms['sheet'] = { value: sheet };
    p.uniforms['wheels'] = { value: new THREE.Vector4(f.axles[0], f.axles[1], f.radius, f.radius * 1.09) };
    p.uniforms['plates'] = { value: sheet.userData['plates'] };
    p.uniforms['plate'] = { value: sheet.userData['plate'] };
    const roof = f.roof, inside = (roof[0][0] + roof[roof.length - 1][0]) / 2;
    p.uniforms['seats'] = { value: new THREE.Vector2(inside, valueAt(f.hood, inside)) };
    p.uniforms['lit'] = { value: lit ? 1 : 0.03 };
    p.vertexShader = p.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSpot;\nvarying vec3 vHeading;\nvarying vec3 vEye;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      vSpot = position; vHeading = normal;
      mat4 whole = modelMatrix;
      #ifdef USE_INSTANCING
        whole = whole * instanceMatrix;
      #endif
      vEye = (inverse(whole) * vec4(cameraPosition, 1.0)).xyz;`);
    p.fragmentShader = p.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vSpot; varying vec3 vHeading; varying vec3 vEye;
      uniform sampler2D sheet, plate; uniform vec4 wheels, plates; uniform vec2 seats; uniform float lit;
      vec4 drawing;
      float block(vec3 p, vec3 half_) { vec3 q = abs(p) - half_; return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0) - 0.04; }
      float cockpit(vec3 p) { // seats, dashboard and steering wheel, seen through the glass
        p.xy -= seats;
        vec3 q = vec3(p.x + 0.12 * p.y, p.y, abs(p.z) - 0.36);
        float d = min(block(q - vec3(0.0, -0.14, 0.0), vec3(0.05, 0.27, 0.19)), block(q - vec3(-0.01, 0.23, 0.0), vec3(0.025, 0.05, 0.09)));
        d = min(d, block(p - vec3(0.86, -0.1, 0.0), vec3(0.2, 0.06, 0.62)));
        vec3 w = p - vec3(0.52, 0.0, -0.36);
        return min(d, length(vec2(length(w.yz) - 0.16, w.x + w.y * 0.35)) - 0.016);
      }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      if (abs(vSpot.z) > 0.5 && min(distance(vSpot.xy, vec2(wheels.x, wheels.z)), distance(vSpot.xy, vec2(wheels.y, wheels.z))) < wheels.w) discard;
      vec3 heading = abs(vHeading); float dz = max(abs(vSpot.z), 0.012); vec2 where;
      if (heading.x > heading.y && heading.x > heading.z) where = vec2((vSpot.x > 0.0 ? 0.0 : 440.0) + min(dz, 1.05) * ${SCALE}, 1536.0 - vSpot.y * ${SCALE});
      else if (heading.z > heading.y) where = vec2((vSpot.x + 2.5) * ${SCALE}, 560.0 - vSpot.y * ${SCALE});
      else where = vec2((vSpot.x + 2.5) * ${SCALE}, 996.0 - min(dz, 1.05) * ${SCALE});
      drawing = textureGrad(sheet, where / vec2(2048.0, 1536.0), dFdx(vSpot.xy) * 0.2, dFdy(vSpot.xy) * 0.2);
      glassy = drawing.g * step(drawing.r, 0.03) * step(drawing.b, 0.05);
      vec3 drawn = vec3(drawing.r * drawing.r);
      float crisp = 1.0 - smoothstep(0.004, 0.012, length(fwidth(vSpot)));
      vec2 flat_ = heading.x > heading.z ? vSpot.zy : vSpot.xy;
      if (drawing.g > 0.9 && drawing.b < 0.05 && abs(drawing.r - 0.11) < 0.025) { // grille: honeycomb
        vec2 g = flat_ / vec2(0.034, 0.03); g.x += 0.5 * mod(floor(g.y), 2.0);
        vec2 e = abs(fract(g) - 0.5);
        drawn = mix(drawn, vec3(0.16) * smoothstep(0.33, 0.43, max(e.x, e.y * 0.9 + e.x * 0.35)), crisp);
      }
      #ifdef DENTS
        if (glassy > 0.5 && vHurt > 0.012) { // cracked glass: the borders between random cells
          vec2 v = flat_ / 0.075, cell = floor(v);
          float first = 9.0, second = 9.0;
          for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) {
            vec2 q = cell + vec2(i, j), at = q + vec2(dentNoise(vec3(q, 1.0)), dentNoise(vec3(q, 2.0)));
            float far = distance(v, at);
            if (far < first) { second = first; first = far; } else second = min(second, far);
          }
          drawn += 0.3 * (1.0 - smoothstep(0.0, 0.07, second - first)) * smoothstep(0.012, 0.05, vHurt);
        }
      #endif
      vec2 plateAt = heading.x > max(heading.y, heading.z) ? (vSpot.x > 0.0 ? plates.xy : plates.zw) : vec2(0.0);
      if (plateAt.y > 0.0 && abs(vSpot.z) < 0.205 && vSpot.y > plateAt.x && vSpot.y < plateAt.x + plateAt.y)
        drawn = texture2D(plate, vec2(0.5 + vSpot.z / 0.41 * (vSpot.x > 0.0 ? -1.0 : 1.0), (vSpot.y - plateAt.x) / plateAt.y)).rgb * 0.8;
      diffuseColor.rgb = mix(diffuseColor.rgb, drawn, drawing.g);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      roughnessFactor = mix(roughnessFactor, drawing.r < 0.035 || (drawing.b > 0.05 && drawing.b < 0.1) ? 0.04 : 0.45, drawing.g);`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
      metalnessFactor = mix(metalnessFactor, drawing.r > 0.45 && drawing.r < 0.7 ? 1.0 : 0.0, drawing.g);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      if (drawing.g > 0.9 && drawing.r < 0.03 && drawing.b < 0.05) {
        vec3 along = normalize(vSpot - vEye), p = vSpot;
        float d = 1.0, gone = 0.0;
        for (int i = 0; i < 16 && d > 0.006 && gone < 1.8; i++) { d = cockpit(p); p += along * d; gone += d; }
        float through = 1.0 - pow(1.0 - abs(dot(normalize(vHeading), along)), 3.0);
        vec3 air = d < 0.02 ? vec3(0.075, 0.068, 0.062) * smoothstep(-0.35, 0.45, p.y - seats.y) * (0.6 + 0.4 * clamp(cockpit(p + vec3(0.0, 0.05, 0.03)) * 20.0, 0.0, 1.0)) : vec3(0.006, 0.007, 0.01);
        totalEmissiveRadiance += air * through;
      }
      // lamps: small prisms in the lens, brighter in the middle of each one
      vec2 prism = abs(fract(flat_ / 0.021) - 0.5);
      float lens = mix(0.62, 1.25 - 1.7 * max(prism.x, prism.y), crisp);
      float working = 1.0;
      #ifdef DENTS
        working = 1.0 - 0.97 * smoothstep(0.05, 0.12, vHurt); // a broken lamp
      #endif
      totalEmissiveRadiance += working * lit * drawing.g * mix(1.0, lens, step(0.1, drawing.b)) * (vec3(0.95, 0.97, 1.0) * 1.7 * smoothstep(0.88, 0.98, drawing.r) + vec3(2.6, 0.04 + 0.6 * smoothstep(0.5, 0.6, drawing.r), 0.02) * drawing.b * drawing.b);`);
  };
  return carFinish(mat);
}

export function buildShape(f: BodyShape, detail: Detail): THREE.BufferGeometry[] {
  return [underside(f, detail), cabin(f, detail)];
}

/** The dark inside: wheel arches and floor. */
export function interior(f: BodyShape): THREE.BufferGeometry[] {
  const shapes: THREE.BufferGeometry[] = [];
  f.axles.forEach((x, e) => {
    const w = f.width / 2 + f.widening[e] * 0.9;
    for (const z of [-1, 1]) {
      shapes.push(new THREE.CylinderGeometry(f.radius * 1.14, f.radius * 1.14, 0.34, 28, 1, true).rotateX(Math.PI / 2).translate(x, f.radius, z * (w - 0.21)));
      shapes.push(new THREE.CircleGeometry(f.radius * 1.14, 28).rotateY(z > 0 ? 0 : Math.PI).translate(x, f.radius, z * (w - 0.38)));
    }
  });
  for (const shape of shapes) { // nothing of the wheel arch shows below the sill
    const p = shape.attributes['position'];
    for (let i = 0; i < p.count; i++) p.setY(i, Math.max(p.getY(i), f.clearance));
  }
  shapes.push(new THREE.BoxGeometry(f.length - 1, 0.1, f.width - 0.75).translate(0, f.clearance + 0.06, 0));
  shapes.push(new THREE.BoxGeometry(f.axles[0] - f.axles[1] - f.radius * 2.4, 0.07, f.width - 0.08).translate((f.axles[0] + f.axles[1]) / 2, f.clearance + 0.015, 0));
  return shapes;
}

/** Wheel to be seen from afar: tyre and hubcap, with about a hundred times fewer triangles. */
export function simpleWheel(radius: number): { material: string; shape: THREE.BufferGeometry }[] {
  const lathe = (points: number[][], sides: number) =>
    new THREE.LatheGeometry(points.map(([r, z]) => new THREE.Vector2(r * radius, z)), sides).rotateX(Math.PI / 2);
  return [
    { material: 'black', shape: lathe([[0.7, -0.1], [0.95, -0.1], [1, -0.07], [1, 0.07], [0.95, 0.1], [0.7, 0.1], [0.66, 0.05]], 18) },
    { material: 'metal', shape: lathe([[0.68, 0.06], [0.6, 0.04], [0.2, 0.05], [0, 0.06]], 10) },
  ];
}

/** Deep dish wheel: five dark spokes and a polished lip. Spins around z, facing +z. */
export function deepWheel(radius: number): { material: string; shape: THREE.BufferGeometry }[] {
  const lathe = (points: number[][]) =>
    new THREE.LatheGeometry(points.map(([r, z]) => new THREE.Vector2(r * radius, z)), 48).rotateX(Math.PI / 2);
  const parts: { material: string; shape: THREE.BufferGeometry }[] = [
    { material: 'black', shape: lathe([[0.74, -0.1], [0.88, -0.108], [0.97, -0.1], [1, -0.082], [1, 0.082], [0.97, 0.1], [0.88, 0.108], [0.74, 0.1]]) },
    { material: 'metal', shape: lathe([[0.77, 0.1], [0.765, 0.109], [0.735, 0.109], [0.72, 0.1], [0.7, 0.04], [0.64, 0.032]]) },
    { material: 'black', shape: lathe([[0.7, 0.03], [0.7, -0.1]]) },
    { material: 'metal', shape: lathe([[0.1, -0.02], [0.52, -0.02], [0.52, -0.04]]) }, // brake disc
    { material: 'rim', shape: lathe([[0.21, 0], [0.19, 0.036], [0.12, 0.04], [0.1, 0.05], [0, 0.05]]) },
  ];
  for (let i = 0; i < 5; i++) {
    const wheelRadius = new THREE.Shape();
    wheelRadius.moveTo(0.1 * radius, -0.13 * radius).lineTo(0.68 * radius, -0.085 * radius).lineTo(0.68 * radius, 0.085 * radius).lineTo(0.1 * radius, 0.13 * radius);
    const shape = new THREE.ExtrudeGeometry(wheelRadius, { depth: 0.018, bevelSize: 0.005, bevelThickness: 0.006, bevelSegments: 2 });
    parts.push({ material: 'rim', shape: shape.translate(0, 0, 0.012).rotateZ((i / 5) * Math.PI * 2) });
  }
  for (let i = 0; i < 25; i++) { // lip bolts
    const a = (i / 25) * Math.PI * 2;
    parts.push({ material: 'metal', shape: new THREE.CylinderGeometry(0.004, 0.004, 0.008, 6).rotateX(Math.PI / 2).translate(Math.cos(a) * 0.675 * radius, Math.sin(a) * 0.675 * radius, 0.04) });
  }
  return parts;
}
