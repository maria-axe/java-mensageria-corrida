import * as THREE from 'three';
import { Piece, distance, repeatPieces, seededRandom, texture } from './shapes';
import { Lamppost, groundLight } from './lights';
import { CURB, Streets } from './streets';
import { TOWER, Way } from './expressway';

// Buildings, shops, signs and lampposts. One metre is 8 units.

const WINDOW = 28, FLOOR = 24, TILE = 16; // each facade picture has 16 by 16 windows
const FRONTAGE = 64; // minimum distance between the asphalt and a building

/** Merges many boxes into a single mesh, with windows always the same size. */
class Blocks {
  private readonly p: number[] = [];
  private readonly n: number[] = [];
  private readonly uv: number[] = [];
  private readonly color: number[] = [];

  constructor(private readonly u: number, private readonly v: number) { }

  box(x: number, z: number, spin: number, width: number, depth: number,
        from: number, until: number, tone: THREE.Color, seed: number, roof = false): void {
    const c = Math.cos(spin), s = Math.sin(spin);
    const corner = (a: number, b: number) => [x + a * c + b * s, z - a * s + b * c];
    const l = width / 2, f = depth / 2;
    const corners = [corner(-l, f), corner(l, f), corner(l, -f), corner(-l, -f)];
    const jump = Math.floor(seed * TILE) / TILE;
    for (let i = 0; i < 4 && !roof; i++) {
      const [ax, az] = corners[i], [bx, bz] = corners[(i + 1) % 4];
      const length = i % 2 ? depth : width;
      const u0 = jump + i * 0.25, u1 = u0 + Math.round((length / this.u) * TILE) / TILE;
      const v0 = this.v < 50 ? 0 : jump, v1 = v0 + (until - from) / this.v;
      const nx = (bz - az) / -length, nz = (bx - ax) / length;
      this.frame([ax, from, az, bx, from, bz, bx, until, bz, ax, until, az], [-nx, 0, nz], [u0, v0, u1, v0, u1, v1, u0, v1], tone);
    }
    if (roof) {
      const [a, b, d, e] = corners;
      this.frame([a[0], until, a[1], b[0], until, b[1], d[0], until, d[1], e[0], until, e[1]], [0, 1, 0], [0, 0, 1, 0, 1, 1, 0, 1], tone);
    }
  }

  private frame(p: number[], n: number[], uv: number[], tone: THREE.Color): void {
    for (const i of [0, 1, 2, 0, 2, 3]) {
      this.p.push(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]);
      this.n.push(...n);
      this.uv.push(uv[i * 2], uv[i * 2 + 1]);
      this.color.push(tone.r, tone.g, tone.b);
    }
  }

  assemble(scene: THREE.Scene, mat: THREE.MeshStandardMaterial): void {
    const shape = new THREE.BufferGeometry();
    shape.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    shape.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    shape.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    shape.setAttribute('color', new THREE.Float32BufferAttribute(this.color, 3));
    mat.vertexColors = true;
    scene.add(new THREE.Mesh(shape, mat));
  }
}

const HOUSE_LIGHT = ['#ffd79a', '#ffc274', '#ffe9c8', '#fff4e0', '#cfe2ff', '#ffb45e'];

/** Draws the facade twice: as it is, and only what is lit. */
function facade(kind: number): THREE.MeshStandardMaterial {
  const px = 64, side = px * TILE;
  const draw = (lit: boolean) => (c: CanvasRenderingContext2D) => {
    c.fillStyle = lit ? '#000' : ['#b9b2a6', '#4a5058', '#a89c8c'][kind];
    c.fillRect(0, 0, side, side);
    for (let a = 0; a < TILE; a++) {
      const floorLit = seededRandom(a * 7.3 + kind) < 0.3; // offices light the whole floor
      for (let j = 0; j < TILE; j++) {
        const x = j * px, y = a * px, luck = seededRandom(a * 31.7 + j * 5.1 + kind * 91);
        const on = kind === 1 ? floorLit ? luck < 0.8 : luck < 0.1 : luck < 0.38;
        const [mx, my, w, h] = [[7, 16, 50, 34], [2, 10, 60, 44], [15, 14, 34, 34]][kind];
        if (!lit) {
          c.fillStyle = kind === 1 ? '#1a222c' : '#20262d';
          c.fillRect(x + mx, y + my, w, h);
          c.fillStyle = 'rgba(0,0,0,.35)';
          c.fillRect(x, y + 60, px, 4); // slab shadow
          if (kind === 1) { c.fillStyle = '#6d747d'; c.fillRect(x, y + 56, px, 5); c.fillRect(x, y, 3, px); c.fillRect(x + 32, y, 2, px); }
          if (kind === 0) { c.fillStyle = '#d8d2c6'; c.fillRect(x + 2, y + 44, 60, 12); } // balcony
          if (kind === 2 && luck > 0.6) { c.fillStyle = '#d5d5d2'; c.fillRect(x + 22, y + 49, 20, 10); } // air conditioner
          continue;
        }
        if (!on) continue;
        const color = HOUSE_LIGHT[Math.floor(seededRandom(a * 3.3 + j * 11.9 + kind) * (kind === 1 ? 5 : 6))];
        c.globalAlpha = 0.35 + seededRandom(a + j * 17.3) * 0.65;
        c.fillStyle = color;
        c.fillRect(x + mx, y + my, w, h);
        c.globalAlpha = 0.55; // curtain, furniture and frame
        c.fillStyle = '#1a0f06';
        if (seededRandom(a * 2.1 + j) < 0.5) c.fillRect(x + mx, y + my, w * (0.2 + seededRandom(j * 9 + a) * 0.35), h);
        c.fillRect(x + mx, y + my + h * 0.72, w * 0.9, h * 0.28 * seededRandom(a * 13 + j));
        c.fillRect(x + mx + w / 2 - 1, y + my, 2, h);
        if (kind === 0) { c.globalAlpha = 1; c.fillStyle = '#000'; c.fillRect(x + 2, y + 44, 60, 12); }
        c.globalAlpha = 1;
      }
    }
  };
  const [map, emissiveMap] = [false, true].map((lit) => {
    const t = texture(side, side, draw(lit));
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    return t;
  });
  return new THREE.MeshStandardMaterial({
    map, emissiveMap, emissive: 0xffffff, emissiveIntensity: 1.15, roughness: kind === 1 ? 0.4 : 0.85, envMapIntensity: 0.3 });
}

// made-up names, with inside jokes about the project's tools
const SHOPS = ['SPARK BAKERY', 'KAFKA CAFE', 'RABBIT BAR', 'PHARMACY', 'TROPICAL JUICE', 'LOG NEWSSTAND', 'THREAD PIZZA', 'MINI MARKET'];
const SIGNS = ['HOTEL', 'KAFKA', 'BAR', 'RABBIT', 'CINEMA', 'JAVA', 'SAMBA', 'SPARK'];
const NEON = ['#ff4d6d', '#5ae6ff', '#ffc13d', '#8dff7a', '#ff7ae0', '#ff8a3d', '#7aa2ff', '#5ae6c8'];

function groundFloor(): THREE.MeshStandardMaterial {
  const draw = (lit: boolean) => (c: CanvasRenderingContext2D) => {
    SHOPS.forEach((name, i) => {
      const x = i * 256;
      c.fillStyle = lit ? '#000' : '#3a3632';
      c.fillRect(x, 0, 256, 192);
      const showroom = c.createLinearGradient(0, 60, 0, 180);
      showroom.addColorStop(0, i % 3 === 1 ? '#dfeaff' : '#ffe2ae');
      showroom.addColorStop(1, i % 3 === 1 ? '#5d6f90' : '#a5702f');
      c.fillStyle = i === 5 && lit ? '#000' : lit ? showroom : '#22262b';
      c.fillRect(x + 12, 62, 232, 122);
      c.fillStyle = lit ? 'rgba(10,6,2,.75)' : '#17181a'; // shelves, door and people inside
      for (let k = 0; k < 9; k++) c.fillRect(x + 18 + k * 25, 184 - 25 - seededRandom(i * 9 + k) * 45, 13, 70);
      for (let k = 0; k < 4; k++) c.fillRect(x + 12 + k * 77, 62, 3, 122);
      c.fillStyle = lit ? '#0a0a0c' : '#1b1b20';
      c.fillRect(x + 6, 12, 244, 42);
      c.fillStyle = NEON[i];
      c.font = 'bold 25px sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(name, x + 128, 34);
    });
  };
  const [map, emissiveMap] = [false, true].map((lit) => {
    const t = texture(2048, 192, draw(lit));
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    return t;
  });
  return new THREE.MeshStandardMaterial({ map, emissiveMap, emissive: 0xffffff, emissiveIntensity: 1.1, roughness: 0.6, envMapIntensity: 0.3 });
}

export function createCity(scene: THREE.Scene, routes: THREE.Vector2[][], half: number, beach: number, streets: Streets, way: Way): void {
  const facades = [0, 1, 2].map(() => new Blocks(WINDOW * TILE, FLOOR * TILE));
  const shops = new Blocks(112 * SHOPS.length, 39);
  const slabs = new Blocks(1, 1);
  const occupied: { x: number; z: number; ex: number; ez: number }[] = [];
  const neons: { x: number; z: number; spin: number; y: number; which: number }[] = [];
  const tones = [0xffffff, 0xf0dcc4, 0xd9e2ea, 0xe8c9b0, 0xcfd6c8].map((c) => new THREE.Color(c));

  const build = (x: number, z: number, spin: number, poles: number, rows: number,
                     floors: number, seed: number, onRoad: boolean): boolean => {
    const l = poles * WINDOW, f = rows * WINDOW, r = Math.hypot(l, f) / 2;
    if (z + f / 2 > beach - 150) return false;
    const sideways = Math.abs(Math.sin(spin)) > 0.5; // width and depth swap axes
    if (!streets.isFree(x, z, (sideways ? f : l) / 2, (sideways ? l : f) / 2)) return false;
    const center = new THREE.Vector2(x, z);
    if (distance(center, [way.points]) < way.half + r + 34 || center.distanceTo(TOWER) < 330) return false;
    const distant = distance(center, routes);
    if (distant < half + FRONTAGE) return false;
    if (distant < half + FRONTAGE + r) {
      const c = Math.cos(spin), s = Math.sin(spin);
      for (const a of [-l / 2, 0, l / 2]) for (const b of [-f / 2, f / 2]) {
        if (distance(new THREE.Vector2(x + a * c + b * s, z - a * s + b * c), routes) < half + FRONTAGE - 4) return false;
      }
    }
    const ex = (sideways ? f : l) / 2, ez = (sideways ? l : f) / 2;
    if (occupied.some((o) => Math.abs(o.x - x) < o.ex + ex + 1 && Math.abs(o.z - z) < o.ez + ez + 1)) return false;
    // at the end of the straight everything is low, so the hill with the statue shows
    if (x > 1250 && z > 0) floors = Math.min(floors, 3);
    occupied.push({ x, z, ex, ez });
    const tone = tones[Math.floor(seed * tones.length)], base = onRoad ? 36 : 0, topY = base + floors * FLOOR;
    facades[Math.floor(seed * 97) % 3].box(x, z, spin, l, f, base, topY, tone, seededRandom(seed * 50));
    if (onRoad) shops.box(x, z, spin, l + 3, f + 3, -3, 36, tones[0], Math.floor(seed * 8) / 8);
    slabs.box(x, z, spin, l, f, 0, topY, tones[0], 0, true);
    if (floors > 5) { // machine room on the roof
      slabs.box(x, z, spin, l * 0.4, f * 0.4, topY, topY + 22, tones[0], 0);
      slabs.box(x, z, spin, l * 0.4, f * 0.4, topY, topY + 22, tones[0], 0, true);
    }
    return true;
  };

  // first row: facing the street, with shops below
  let n = 0;
  for (const points of routes) points.forEach((p, i) => {
    const stretch = points[(i + 1) % points.length].clone().sub(p);
    const length = stretch.length();
    const angle = Math.atan2(stretch.y, stretch.x);
    if (length < 200) return; // on the corners the buildings come from the filling below
    for (let s = -300; s < length + 300; s += 8) {
      for (const side of [-1, 1]) {
        n++;
        const poles = seededRandom(n) < 0.45 ? 4 : 8, rows = 4; // multiples of one shop
        const d = half + FRONTAGE + (rows * WINDOW) / 2 + 2;
        const x = p.x + Math.cos(angle) * s - Math.sin(angle) * d * side;
        const z = p.y + Math.sin(angle) * s + Math.cos(angle) * d * side;
        const floors = 4 + Math.floor(Math.pow(seededRandom(n + 0.2), 1.5) * 10);
        if (!build(x, z, -angle, poles, rows, floors, seededRandom(n + 0.8), true)) continue;
        const curbOffset = d - (rows * WINDOW) / 2;
        groundLight.paint(x + Math.sin(angle) * (d - curbOffset + 25) * side, z - Math.cos(angle) * (d - curbOffset + 25) * side,
          110, seededRandom(n) < 0.6 ? 0xffc070 : 0x9fc4ff, 0.28);
        if (seededRandom(n + 0.6) < 0.5) {
          neons.push({ x: x + Math.sin(angle) * (d - curbOffset + 12) * side, z: z - Math.cos(angle) * (d - curbOffset + 14) * side,
            spin: Math.atan2(-Math.cos(angle), -Math.sin(angle)), y: 88 + seededRandom(n + 0.4) * 30, which: n % SIGNS.length });
        }
      }
    }
  });

  // the rest of the district: large buildings first, then smaller ones in the gaps
  for (const [poles, rows, step, shop] of [[8, 4, 60, 1], [4, 4, 40, 1], [4, 4, 90, 0]] as const) {
    for (let x = -3900; x <= 3900; x += step) {
      for (let z = -5700; z < beach; z += step) {
        n++;
        const near = Math.abs(x) < 3100 && z > -5200;
        if (!shop === near) continue;
        const floors = 4 + Math.floor(Math.pow(seededRandom(n + 0.2), 2) * 13) + (z < -3000 ? 9 : z < -1300 ? 4 : 0);
        build(x, z, seededRandom(n) < 0.5 ? 0 : Math.PI / 2, poles, rows, floors, seededRandom(n + 0.8), !!shop);
      }
    }
  }

  facades.forEach((b, i) => b.assemble(scene, facade(i)));
  shops.assemble(scene, groundFloor());
  slabs.assemble(scene, new THREE.MeshStandardMaterial({ color: 0x3a3d42, roughness: 1, side: THREE.DoubleSide }));
  signs(scene, neons);
}

/** Vertical signs, facing oncoming drivers. */
function signs(scene: THREE.Scene, neons: { x: number; z: number; spin: number; y: number; which: number }[]): void {
  SIGNS.forEach((text, which) => {
    const height = text.length * 56 + 40;
    const map = texture(96, height, (c) => {
      c.fillStyle = '#0b0a10';
      c.fillRect(0, 0, 96, height);
      c.strokeStyle = c.fillStyle = NEON[which];
      c.lineWidth = 5;
      c.strokeRect(7, 7, 82, height - 14);
      c.font = 'bold 52px sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      [...text].forEach((letter, i) => c.fillText(letter, 48, 50 + i * 56));
    });
    const mat = new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide });
    mat.color.setScalar(1.7); // above 1: the glow spreads around
    const h = height / 5;
    repeatPieces(scene, new THREE.BoxGeometry(96 / 5, h, 3), mat,
      neons.filter((l) => l.which === which).map((l) => ({ x: l.x, y: l.y + h / 2 - 30, z: l.z, spin: l.spin })));
  });
}

/** Lampposts on the edge of the sidewalk, with the arm over the street. Returns where each lamp is. */
export function createLampposts(scene: THREE.Scene, routes: THREE.Vector2[][], half: number, beach: number, streets: Streets): Lamppost[] {
  const lampposts: Lamppost[] = [];
  const poles: Piece[] = [], arms: Piece[] = [], lamps: Piece[] = [];
  const put = (x: number, z: number, spin: number, arm: number, color: number, force = 0.8) => {
    // the arm leaves the post in the direction of "spin"
    const bx = x + Math.cos(spin) * arm, bz = z - Math.sin(spin) * arm;
    poles.push({ x, y: 38, z });
    arms.push({ x: (x + bx) / 2, y: 76, z: (z + bz) / 2, spin, scale: new THREE.Vector3(arm, 1, 1) });
    lamps.push({ x: bx, y: 74.5, z: bz, spin, color });
    lampposts.push({ x: bx, z: bz, color });
    groundLight.paint(bx, bz, 215, color, force);
  };
  let foul = 60, side = 1;
  for (const points of routes) points.forEach((p, i) => {
    const stretch = points[(i + 1) % points.length].clone().sub(p);
    const length = stretch.length(), angle = Math.atan2(stretch.y, stretch.x);
    for (; foul < length; foul += 150) {
      const d = half + CURB, c = Math.cos(angle), s = Math.sin(angle);
      const x = p.x + c * foul - s * d * side, z = p.y + s * foul + c * d * side;
      if (distance({ x, y: z }, routes) > half + CURB - 3 && !streets.onSideStreet(x, z, 4)) {
        put(x, z, Math.atan2(c * side, s * side), 62, seededRandom(i + foul) < 0.8 ? 0xffb765 : 0xe4ecff);
      }
      side = -side;
    }
    foul -= length;
  });
  for (const { x, z, spin } of streets.lamppostSpots()) put(x, z, spin, 40, seededRandom(x + z) < 0.8 ? 0xffb765 : 0xe4ecff, 0.7);
  for (let x = -2700; x < 2700; x += 210) put(x, beach + 128, -Math.PI / 2, 26, 0xeaf0ff, 0.4); // shore

  const iron = new THREE.MeshStandardMaterial({ color: 0x4b5057, roughness: 0.5, metalness: 0.6 });
  repeatPieces(scene, new THREE.CylinderGeometry(0.9, 1.5, 76, 8), iron, poles);
  repeatPieces(scene, new THREE.BoxGeometry(1, 1.2, 1.2), iron, arms);
  const lamp = new THREE.MeshBasicMaterial();
  lamp.color.setScalar(7);
  repeatPieces(scene, new THREE.BoxGeometry(9, 1.2, 3.4), lamp, lamps);
  return lampposts;
}
