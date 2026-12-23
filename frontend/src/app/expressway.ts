import * as THREE from 'three';
import { Piece, distance, repeatPieces, seededRandom, texture } from './shapes';
import { Lamppost, groundLight } from './lights';
import { weathered, wornPaint } from './surfaces';
import { CREST, DECK, FOOT, heightAt } from './elevation';

// The expressway north of the city, as if it left Rio for the suburbs: a road on pillars that winds between
// glass towers, with noise barriers, green signs, a covered stretch, viaducts overhead and a red tower.

export interface Way { points: THREE.Vector2[]; half: number }
interface Spot { x: number; z: number; heading: number; along: number }

const BLOCK = 24;          // length of each piece of wall
const TUNNEL = 72;         // height of the ceiling
export const TOWER = new THREE.Vector2(-1650, -4480);
/** Roads that pass over the expressway. Nobody drives there: they are scenery. */
export const VIADUCTS = [{ x: 0, z: -4150, width: 7800, depth: 116 }, { x: 300, z: -5600, width: 116, depth: 2800 }];
const UPPER = DECK + 96;
// made-up advertisers, all from Rio
const SCREENS = [['MATE NA PRAIA', '#ff2d55'], ['PASTEL DA FEIRA', '#ffb020'], ['BONDE DE SANTA', '#35d0ff'], ['SAMBA NA LAPA', '#ff5ae0'],
  ['AÇAÍ CARIOCA', '#8dff5a'], ['HOTEL ARPOADOR', '#7aa2ff'], ['BISCOITO DE PRAIA', '#ff7a3d'], ['RIO À NOITE', '#5affd2']];

/** What a sign says. "road" is the number of the highway; "sight" is for places to visit, on brown as in Brazil. */
interface Destination { name: string; km: number; road?: string; sight?: boolean }
const DESTINATIONS: Destination[][] = [
  [{ name: 'Av. Brasil', km: 2, road: 'BR 101' }, { name: 'Linha Vermelha', km: 3, road: 'RJ 071' }, { name: 'Maracanã', km: 5, sight: true }],
  [{ name: 'Centro', km: 4 }, { name: 'Ponte Rio-Niterói', km: 6, road: 'BR 101' }, { name: 'Pão de Açúcar', km: 9, sight: true }],
  [{ name: 'Aeroporto Galeão', km: 8, road: 'RJ 071' }, { name: 'Petrópolis', km: 60, road: 'BR 040' }, { name: 'São Paulo', km: 420, road: 'BR 116' }],
  [{ name: 'Lagoa', km: 7 }, { name: 'Copacabana', km: 10 }, { name: 'Cristo Redentor', km: 11, sight: true }],
  [{ name: 'Barra da Tijuca', km: 18 }, { name: 'Linha Amarela', km: 6 }, { name: 'Jardim Botânico', km: 9, sight: true }]];

/** "mouths" are the x of the streets that arrive from the city. Returns the lamps. */
export function createExpressway(world: THREE.Scene, way: Way, mouths: number[], streetWidth: number): Lamppost[] {
  const lamps: Lamppost[] = [], scene = new THREE.Group();
  scene.position.y = DECK; // everything on the road is measured from the road
  world.add(scene);
  const spots = walk(way.points, BLOCK), start = way.points[0].y;
  const top = Math.min(...way.points.map((p) => p.y));
  const inTunnel = (s: { x: number; z: number }, slack = 0) => Math.abs(s.z - top) < 5 && s.x < -1000 + slack && s.x > -2150 - slack;
  const beside = (s: Spot, d: number) => ({ x: s.x - Math.sin(s.heading) * d, z: s.z + Math.cos(s.heading) * d });
  const box = new THREE.BoxGeometry(1, 1, 1);

  // walls, with a line of light on top; open where the streets arrive
  const walls: Piece[] = [], lines: Piece[] = [], white: Piece[] = [], chevrons: Piece[] = [], glass: Piece[] = [], ribs: Piece[] = [];
  spots.forEach((s, i) => {
    for (const side of [-1, 1]) {
      const p = beside(s, side * (way.half + 3));
      if (p.z > start && mouths.some((x) => Math.abs(x - p.x) < streetWidth / 2 + BLOCK / 2)) continue;
      walls.push({ ...p, y: -3, spin: -s.heading, scale: new THREE.Vector3(BLOCK * 1.18, 27, 5) });
      if ((i + (side > 0 ? 40 : 0)) % 80 < 44 && !inTunnel(s, 40)) {
        glass.push({ ...p, y: 27, spin: -s.heading, scale: new THREE.Vector3(BLOCK * 1.05, 32, 0.8) });
        ribs.push({ ...beside(s, side * (way.half + 4)), y: 26, spin: -s.heading, scale: new THREE.Vector3(1.6, 35, 2) });
      }
      if (!inTunnel(s)) lines.push({ ...p, y: 11.8, spin: -s.heading, scale: new THREE.Vector3(BLOCK * 1.18, 2, 2), color: side > 0 ? 0x4aa8ff : 0xff7a2a });
      const edge = beside(s, side * (way.half - 9));
      white.push({ ...edge, y: 0.12, spin: -s.heading, scale: new THREE.Vector3(BLOCK * 1.05, 1, 2) });
      // arrows on the outside of the bends
      const bend = turnAt(spots, i);
      if (i % 3 === 0 && Math.abs(bend) > 0.12 && Math.sign(bend) !== side) {
        chevrons.push({ ...beside(s, side * (way.half - 1)), y: 20, spin: Math.atan2(-Math.cos(s.heading), -Math.sin(s.heading)), scale: new THREE.Vector3(bend > 0 ? 18 : -18, 14, 1) });
      }
    }
    if (i % 2) for (const lane of [-2, -1, 0, 1, 2]) {
      white.push({ ...beside(s, (lane * way.half) / 3), y: 0.12, spin: -s.heading, scale: new THREE.Vector3(BLOCK, 1, 1.7) });
    }
  });
  repeatPieces(scene, box, weathered(new THREE.MeshStandardMaterial({ color: 0x8b8d90, roughness: 0.8, envMapIntensity: 0.3 }), 'concrete', { size: 90, stains: 1 }), walls);
  repeatPieces(scene, box, bright(3.2), lines);
  repeatPieces(scene, box, new THREE.MeshStandardMaterial({ color: 0x8fb6c8, transparent: true, opacity: 0.2, roughness: 0.1, depthWrite: false }), glass);
  repeatPieces(scene, new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), wornPaint(new THREE.MeshStandardMaterial({ color: 0xd2d2cc, roughness: 0.7, envMapIntensity: 0.3 })), white);
  const arrow = texture(128, 100, (c) => {
    c.fillStyle = '#0b0b0b';
    c.fillRect(0, 0, 128, 100);
    c.strokeStyle = '#ffb020';
    c.lineWidth = 24;
    c.beginPath();
    c.moveTo(36, 4);
    c.lineTo(88, 50);
    c.lineTo(36, 96);
    c.stroke();
  });
  repeatPieces(scene, new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: arrow, side: THREE.DoubleSide }), chevrons);

  // tall lamps on both sides, one after the other
  const iron = new THREE.MeshStandardMaterial({ color: 0x565c64, roughness: 0.5, metalness: 0.6 });
  repeatPieces(scene, box, iron, ribs);
  const poles: Piece[] = [], arms: Piece[] = [], bulbs: Piece[] = [];
  spots.forEach((s, i) => {
    if (i % 7) return;
    const side = i % 14 ? 1 : -1, post = beside(s, side * (way.half + 9)), lamp = beside(s, side * (way.half - 62));
    if (post.z > start && mouths.some((x) => Math.abs(x - post.x) < streetWidth / 2 + 20)) return;
    const tunnel = inTunnel(s, 60);
    if (!tunnel) {
      poles.push({ ...post, y: 48 });
      arms.push({ x: (post.x + lamp.x) / 2, z: (post.z + lamp.z) / 2, y: 96, spin: -s.heading, scale: new THREE.Vector3(1.3, 1.3, 71) });
      bulbs.push({ ...lamp, y: 94.8, spin: -s.heading, scale: new THREE.Vector3(5, 1.2, 14) });
    }
    const color = tunnel ? 0xff9a3c : 0xd6e4ff;
    lamps.push({ ...lamp, color });
    groundLight.paint(lamp.x, lamp.z, 250, color, 0.75);
  });
  repeatPieces(scene, new THREE.CylinderGeometry(1, 1.8, 96, 8), iron, poles);
  repeatPieces(scene, box, iron, arms);
  repeatPieces(scene, box, bright(7, 0xdbe7ff), bulbs);

  tunnel(scene, spots.filter((s) => inTunnel(s)), way.half, beside);
  signs(scene, spots, way.half, iron, (s) => inTunnel(s, 260) || Math.abs(turnAt(spots, spots.indexOf(s))) > 0.02);
  screens(scene, spots, way.half, iron, beside, (s) => inTunnel(s, 120), mouths, start);
  tower(world);
  pillars(world, spots, way.half);
  viaducts(world, way);
  for (const x of mouths) ramp(world, x, streetWidth / 2);
  return lamps;
}

/** Points at equal distances along the road. */
function walk(points: THREE.Vector2[], step: number): Spot[] {
  const spots: Spot[] = [];
  let along = 0, next = 0;
  points.forEach((p, i) => {
    const q = points[(i + 1) % points.length], length = p.distanceTo(q), heading = Math.atan2(q.y - p.y, q.x - p.x);
    for (; next < along + length; next += step) {
      const t = (next - along) / length;
      spots.push({ x: p.x + (q.x - p.x) * t, z: p.y + (q.y - p.y) * t, heading, along: next });
    }
    along += length;
  });
  return spots;
}

/** How much the road turns around here: positive to the right. */
function turnAt(spots: Spot[], i: number): number {
  const a = spots[(i + spots.length - 4) % spots.length].heading, b = spots[(i + 4) % spots.length].heading;
  return Math.atan2(Math.sin(b - a), Math.cos(b - a));
}

/** Glowing material: above 1, the light spreads around. */
function bright(strength: number, color = 0xffffff): THREE.MeshBasicMaterial {
  const mat = new THREE.MeshBasicMaterial({ color });
  mat.color.multiplyScalar(strength);
  return mat;
}

function tunnel(scene: THREE.Object3D, spots: Spot[], half: number, beside: (s: Spot, d: number) => { x: number; z: number }): void {
  const first = spots[0], last = spots[spots.length - 1], length = first.x - last.x + BLOCK, middle = (first.x + last.x) / 2;
  const tiles = texture(256, 128, (c) => {
    c.fillStyle = '#8d8a80';
    c.fillRect(0, 0, 256, 128);
    c.strokeStyle = '#5d5b54';
    for (let x = 0; x < 256; x += 32) c.strokeRect(x, -2, 32, 132);
    for (let y = 0; y < 128; y += 32) c.strokeRect(-2, y, 260, 32);
    c.fillStyle = '#4b6a7a';
    c.fillRect(0, 78, 256, 8);
  });
  tiles.wrapS = THREE.RepeatWrapping;
  tiles.repeat.set(length / 120, 1);
  const wall = new THREE.MeshStandardMaterial({ map: tiles, emissiveMap: tiles, emissive: 0xff9a4a, emissiveIntensity: 0.32, roughness: 0.4 });
  const concrete = weathered(new THREE.MeshStandardMaterial({ color: 0x55585c, emissive: 0x3a2412, emissiveIntensity: 0.5, roughness: 0.9 }), 'concrete', { size: 120 });
  const part = (width: number, height: number, depth: number, x: number, y: number, z: number, mat: THREE.Material) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), mat);
    mesh.position.set(x, y, z);
    scene.add(mesh);
  };
  for (const side of [-1, 1]) part(length, TUNNEL, 14, middle, TUNNEL / 2, first.z + side * (half + 13), wall);
  part(length, 10, half * 2 + 40, middle, TUNNEL + 5, first.z, concrete);
  for (const x of [first.x + BLOCK / 2, last.x - BLOCK / 2]) { // the portals, with a frame of light
    part(12, 34, half * 2 + 70, x, TUNNEL + 17, first.z, concrete);
    part(14, 1.6, half * 2, x, TUNNEL - 1, first.z, bright(3, 0xffa040));
  }
  const strips: Piece[] = [];
  spots.forEach((s, i) => {
    if (i % 2 === 0) for (const d of [-half * 0.62, half * 0.62]) strips.push({ ...beside(s, d), y: TUNNEL - 1.5, scale: new THREE.Vector3(30, 1.5, 4) });
  });
  repeatPieces(scene, new THREE.BoxGeometry(1, 1, 1), bright(4.5, 0xff9a3c), strips);
}

/** One of the three boards of a sign, as on Brazilian roads. */
function panel(c: CanvasRenderingContext2D, x: number, { name, km, road, sight }: Destination): void {
  c.fillStyle = '#07090a';
  c.fillRect(x, 0, 512, 256);
  c.fillStyle = sight ? '#6b3a1c' : '#0a6b3c';
  c.fillRect(x + 8, 8, 496, 240);
  c.strokeStyle = c.fillStyle = '#f2f5f0';
  c.lineWidth = 7;
  c.strokeRect(x + 20, 20, 472, 216);
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.font = 'bold 74px sans-serif';
  c.fillText(name, x + 256, 84, 440);
  c.font = 'bold 56px sans-serif';
  c.fillText(`↑ ${km} km`, x + (road ? 344 : 256), 176);
  if (!road) return;
  // the white shield with the number of the highway
  c.beginPath();
  c.moveTo(x + 52, 132);
  c.lineTo(x + 188, 132);
  c.lineTo(x + 188, 184);
  c.quadraticCurveTo(x + 180, 210, x + 120, 226);
  c.quadraticCurveTo(x + 60, 210, x + 52, 184);
  c.fill();
  c.fillStyle = '#101010';
  const [letters, number] = road.split(' ');
  c.font = 'bold 28px sans-serif';
  c.fillText(letters, x + 120, 150);
  c.font = 'bold 46px sans-serif';
  c.fillText(number, x + 120, 188);
}

/** Signs that cover the whole road, on the straights. */
function signs(scene: THREE.Object3D, spots: Spot[], half: number, iron: THREE.Material, skip: (s: Spot) => boolean): void {
  let which = 0, last = -Infinity;
  for (const s of spots) {
    if (s.along < 500 || s.along - last < 900 || skip(s)) continue;
    last = s.along;
    const places = DESTINATIONS[which++ % DESTINATIONS.length];
    const map = texture(1536, 256, (c) => places.forEach((place, i) => panel(c, i * 512, place)));
    map.anisotropy = 8;
    const width = half * 1.7, board = new THREE.Mesh(new THREE.PlaneGeometry(width, width / 6),
      new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: 0.75, roughness: 0.6 }));
    board.position.set(0, 96, 4);
    const group = new THREE.Group();
    const part = (w: number, h: number, d: number, x: number, y: number) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), iron);
      mesh.position.set(x, y, 0);
      group.add(mesh);
    };
    for (const y of [82, 110]) part(half * 2 + 30, 3, 3, 0, y);
    for (const side of [-1, 1]) part(6, 112, 6, side * (half + 12), 56);
    group.add(board);
    group.position.set(s.x, 0, s.z);
    group.rotation.y = Math.atan2(-Math.cos(s.heading), -Math.sin(s.heading));
    scene.add(group);
  }
}

/** Screens on posts beyond the walls, turned to whoever arrives. */
function screens(scene: THREE.Object3D, spots: Spot[], half: number, iron: THREE.Material,
                 beside: (s: Spot, d: number) => { x: number; z: number }, skip: (s: Spot) => boolean, mouths: number[], start: number): void {
  const places: Piece[][] = SCREENS.map(() => []), posts: Piece[] = [];
  let n = 0;
  spots.forEach((s, i) => {
    if (i % 9 !== 4 || skip(s)) return;
    const side = n % 2 ? 1 : -1, p = beside(s, side * (half + 52));
    if (p.z > start && mouths.some((x) => Math.abs(x - p.x) < 170)) return;
    // the inside of a bend may touch another stretch of the road
    if (distance({ x: p.x, y: p.z }, [spots.map((q) => new THREE.Vector2(q.x, q.z))]) < half + 45) return;
    const y = 74 + seededRandom(n) * 34;
    places[n++ % SCREENS.length].push({ ...p, y, spin: Math.atan2(-Math.cos(s.heading), -Math.sin(s.heading)) - side * 0.35 });
    posts.push({ ...p, y: (y - 20 - DECK) / 2, scale: new THREE.Vector3(5, y - 20 + DECK, 5) });
    groundLight.paint(p.x, p.z, 260, parseInt(SCREENS[(n - 1) % SCREENS.length][1].slice(1), 16), 0.5);
  });
  repeatPieces(scene, new THREE.BoxGeometry(1, 1, 1), iron, posts);
  SCREENS.forEach(([text, color], which) => {
    const map = texture(512, 256, (c) => {
      const back = c.createLinearGradient(0, 0, 512, 256);
      back.addColorStop(0, '#0a0a16');
      back.addColorStop(1, color);
      c.fillStyle = back;
      c.fillRect(0, 0, 512, 256);
      c.globalAlpha = 0.35;
      c.fillStyle = color;
      for (let i = 0; i < 9; i++) { // slanted bars of different sizes
        const x = seededRandom(i + which * 11) * 560;
        c.beginPath();
        c.moveTo(x, 0);
        c.lineTo(x + 26 + i * 4, 0);
        c.lineTo(x - 90 + i * 4, 256);
        c.lineTo(x - 116, 256);
        c.fill();
      }
      c.globalAlpha = 1;
      c.fillStyle = '#fff';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillStyle = 'rgba(6, 6, 14, .72)'; // a dark band: the glow of the screen would swallow the letters
      c.fillRect(0, 66, 512, 128);
      c.fillStyle = '#e6e6e6';
      c.font = 'bold 64px sans-serif';
      c.fillText(text, 256, 132, 460);
      c.strokeStyle = color;
      c.lineWidth = 12;
      c.strokeRect(6, 6, 500, 244);
    });
    const front = new THREE.MeshBasicMaterial({ map }), back = new THREE.MeshBasicMaterial({ color: 0x101216 });
    front.color.setScalar(0.95);
    const mesh = new THREE.PlaneGeometry(92, 46).translate(0, 0, 2.1);
    repeatPieces(scene, mesh, front, places[which]);
    repeatPieces(scene, new THREE.BoxGeometry(94, 48, 4), back, places[which]);
  });
}

/** Concrete pillars with a beam across, one every few metres. */
function pillars(world: THREE.Scene, spots: Spot[], half: number): void {
  const pieces: Piece[] = [];
  spots.forEach((s, i) => {
    if (i % 8) return;
    pieces.push({ x: s.x, y: (DECK - 26) / 2, z: s.z, spin: -s.heading, scale: new THREE.Vector3(22, DECK - 26, 44) });
    pieces.push({ x: s.x, y: DECK - 20, z: s.z, spin: -s.heading, scale: new THREE.Vector3(24, 13, half * 2 - 10) });
  });
  repeatPieces(world, new THREE.BoxGeometry(1, 1, 1), weathered(new THREE.MeshStandardMaterial({ color: 0x6a6d70, roughness: 0.9 }), 'concrete', { size: 90, stains: 1 }), pieces);
}

/** Higher roads that cross over this one, with a line of light on each side. */
function viaducts(world: THREE.Scene, way: Way): void {
  const concrete: Piece[] = [], lights: Piece[] = [];
  for (const { x, z, width, depth } of VIADUCTS) {
    const alongX = width > depth, length = Math.max(width, depth), wide = Math.min(width, depth);
    const at = (a: number, d: number) => alongX ? { x: x + a, z: z + d } : { x: x + d, z: z + a };
    const size = (a: number, y: number, d: number) => alongX ? new THREE.Vector3(a, y, d) : new THREE.Vector3(d, y, a);
    concrete.push({ ...at(0, 0), y: UPPER, scale: size(length, 14, wide) });
    for (const side of [-1, 1]) {
      concrete.push({ ...at(0, side * wide / 2), y: UPPER + 6, scale: size(length, 28, 4) });
      lights.push({ ...at(0, side * (wide / 2 + 2.4)), y: UPPER + 14, scale: size(length, 1.6, 1), color: alongX ? 0xff7a2a : 0x4aa8ff });
    }
    for (let a = -length / 2 + 60; a < length / 2; a += 150) {
      const p = at(a, 0);
      if (distance({ x: p.x, y: p.z }, [way.points]) < way.half + 40) continue; // not on the road below
      concrete.push({ ...p, y: UPPER / 2, scale: size(20, UPPER, 34) });
    }
  }
  repeatPieces(world, new THREE.BoxGeometry(1, 1, 1), weathered(new THREE.MeshStandardMaterial({ color: 0x63666a, roughness: 0.9 }), 'concrete', { size: 120, stains: 1 }), concrete);
  repeatPieces(world, new THREE.BoxGeometry(1, 1, 1), bright(2.6), lights);
}

/** Walls, line of light and markings of a street that climbs to the expressway. */
function ramp(world: THREE.Scene, x: number, half: number): void {
  const strip = (from: (h: number) => [number, number], to: (h: number) => [number, number], mat: THREE.Material, dashed = false) => {
    const p: number[] = [], index: number[] = [], steps = 40;
    for (let i = 0; i <= steps; i++) {
      const z = FOOT + ((CREST - FOOT) * i) / steps, h = heightAt(z);
      for (const [px, y] of [from(h), to(h)]) p.push(px, y, z);
      const k = i * 2;
      if (i < steps && !(dashed && i % 2)) index.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
    const shape = new THREE.BufferGeometry();
    shape.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    shape.setIndex(index);
    shape.computeVertexNormals();
    mat.side = THREE.DoubleSide;
    world.add(new THREE.Mesh(shape, mat));
  };
  const concrete = weathered(new THREE.MeshStandardMaterial({ color: 0x8b8d90, roughness: 0.8, envMapIntensity: 0.3 }), 'concrete', { size: 90, stains: 1 });
  for (const side of [-1, 1]) {
    const inner = x + side * (half + 1), outer = x + side * (half + 6);
    strip((h) => [inner, h - 2], (h) => [inner, h + 11], concrete);
    strip((h) => [inner, h + 11], (h) => [outer, h + 11], concrete);
    strip(() => [outer, -2], (h) => [outer, h + 11], concrete);
    strip((h) => [inner - side * 0.4, h + 9.6], (h) => [inner - side * 0.4, h + 11.4], bright(3, side > 0 ? 0x4aa8ff : 0xff7a2a));
  }
  strip((h) => [x - 1, h + 0.35], (h) => [x + 1, h + 0.35], new THREE.MeshBasicMaterial({ color: 0xa87a20 }), true);
}

/** A lattice tower, red and white, lit from below. */
function tower(scene: THREE.Scene): void {
  const height = 1050, floors = 21, bars: THREE.Matrix4[] = [], colors: number[] = [];
  const width = (y: number) => 14 + 150 * Math.pow(1 - y / height, 2.2);
  const corner = (k: number, y: number) => new THREE.Vector3([-1, 1, 1, -1][k % 4] * width(y), y, [-1, -1, 1, 1][k % 4] * width(y));
  const up = new THREE.Vector3(0, 1, 0);
  const bar = (a: THREE.Vector3, b: THREE.Vector3, thick: number, color: number) => {
    const along = b.clone().sub(a), size = along.length();
    bars.push(new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5),
      new THREE.Quaternion().setFromUnitVectors(up, along.normalize()), new THREE.Vector3(thick, size, thick)));
    colors.push(color);
  };
  for (let f = 0; f < floors; f++) {
    const low = (f / floors) * height, high = ((f + 1) / floors) * height, color = f % 6 === 5 ? 0xfff0dc : 0xff4a1c;
    for (let k = 0; k < 4; k++) {
      bar(corner(k, low), corner(k, high), 9 - f * 0.3, color);
      bar(corner(k, high), corner(k + 1, high), 4, color);
      bar(corner(k, low), corner(k + 1, high), 3.4, color);
      bar(corner(k + 1, low), corner(k, high), 3.4, color);
    }
  }
  const mat = bright(1.15), mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat, bars.length);
  bars.forEach((m, i) => { mesh.setMatrixAt(i, m); mesh.setColorAt(i, new THREE.Color(colors[i])); });
  const group = new THREE.Group();
  group.add(mesh);
  for (const [y, size, high] of [[430, 150, 34], [760, 60, 20]]) { // the two decks
    const deck = new THREE.Mesh(new THREE.BoxGeometry(size, high, size), bright(1.6, 0xffe2b0));
    deck.position.y = y;
    group.add(deck);
  }
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(2, 5, 190, 8), bright(1.2, 0xff4a1c));
  mast.position.y = height + 90;
  group.add(mast);
  group.position.set(TOWER.x, 0, TOWER.y);
  scene.add(group);
  groundLight.paint(TOWER.x, TOWER.y, 420, 0xff6a30, 0.8);
}
