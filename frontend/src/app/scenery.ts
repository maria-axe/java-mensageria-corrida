import * as THREE from 'three';
import type { TrafficLights } from './traffic-lights';
import { createCity, createLampposts } from './city';
import type { Measures } from './scene';
import { createStatue } from './statue';
import { softSpot } from './effects';
import { Piece, distance, photo, material, repeatPieces, seededRandom, texture } from './shapes';
import { Lamppost, groundLight } from './lights';
import { CURB, Streets, ParkingSpot } from './streets';
import { Way, createExpressway } from './expressway';
import { DECK, SAND, SEA_LEVEL, heightAt } from './elevation';
import { createWaves } from './waves';
import { beachSand, usedRoad, weathered, wildHill } from './surfaces';

// A night inspired by Rio de Janeiro, with photographic textures (credits in public/CREDITS.md).

export interface Scenery {
  animate(timeMs: number): void;
  lights: TrafficLights;
  patrols: ParkingSpot[];
  lampposts: Lamppost[]; parkingSpots: ParkingSpot[];
}

export function createScenery(scene: THREE.Scene, m: Measures): Scenery {
  const half = m.asphaltWidth / 2;
  const line = (race: Measures['races'][0]) => race.line.map((p) => new THREE.Vector2(p.x - m.width / 2, p.y - m.height / 2));
  const wide = m.races.find((race) => race.width > m.asphaltWidth)!; // the expressway is not a city avenue
  const routes = m.races.filter((race) => race !== wide).map(line);
  const way: Way = { points: line(wide), half: wide.width / 2 };
  const beach = Math.max(...routes.flat().map((p) => p.y)) + half; // the lower edge of the shore avenue

  ground(scene, sidewalk(300, 188), 16000, 10000, 0, beach - 4870, -1.2);
  promenade(scene, beach + 70);
  const mouths = m.beach.entrances.map((x) => x - m.width / 2);
  sandAndEntrances(scene, beach, mouths, m.beach.entranceWidth / 2);
  const waves = createWaves(scene);

  for (const points of routes) asphalt(scene, points, half);
  asphalt(scene, way.points, way.half, DECK);
  const streets = new Streets(routes, half, beach, m);
  streets.build(scene);
  curbStones(scene, routes, half, beach, streets, mouths);
  const lampposts = [...createLampposts(scene, routes, half, beach, streets, mouths),
    ...createExpressway(scene, way, m.ramps.map((r) => r.x1 - m.width / 2), m.streetWidth)];
  createCity(scene, routes, half, beach, streets, way);
  palmTrees(scene, beach, mouths);
  trees(scene, routes, half, beach, streets);
  hills(scene, beach, [m.beach.x1 - m.width / 2 - 165, m.beach.x2 - m.width / 2 + 165]);
  boats(scene, beach);
  return { lampposts, parkingSpots: streets.parkingSpots, patrols: streets.patrols, lights: streets.lights,
    animate: waves };
}

function ground(scene: THREE.Scene, mat: THREE.Material, width: number, depth: number,
              x: number, z: number, y: number): void {
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), mat);
  plane.rotation.x = -Math.PI / 2;
  plane.position.set(x, y, z);
  plane.receiveShadow = true;
  scene.add(plane);
  if (mat instanceof THREE.MeshStandardMaterial) groundLight.apply(plane);
}

/** The sand, going down to the water, with a low wall along the promenade and open ways for the cars. */
function sandAndEntrances(scene: THREE.Scene, beach: number, mouths: number[], half: number): void {
  const depth = 330, middle = SAND - 8 + depth / 2;
  const shape = new THREE.PlaneGeometry(16000, depth, 60, 44).rotateX(-Math.PI / 2).translate(0, 0, middle);
  const p = shape.attributes['position'];
  for (let i = 0; i < p.count; i++) p.setY(i, heightAt(p.getZ(i)) - 0.4);
  shape.computeVertexNormals();
  const mat = beachSand(photo('sand', 0xd8c7a2, 150, 3, 1.6));
  mat.envMapIntensity = 0.3;
  const sand = new THREE.Mesh(shape, mat);
  sand.receiveShadow = true;
  scene.add(sand);
  groundLight.apply(sand);

  const concrete = (color: number) => weathered(new THREE.MeshStandardMaterial({ color, roughness: 0.9, envMapIntensity: 0.4 }), 'concrete', { size: 60, stains: 1 });
  const wall: Piece[] = [], posts: Piece[] = [], paint: Piece[] = [];
  const edges = [-8000, ...mouths.flatMap((x) => [x - half, x + half]), 8000];
  for (let i = 0; i < edges.length; i += 2) {
    const length = edges[i + 1] - edges[i];
    wall.push({ x: (edges[i] + edges[i + 1]) / 2, y: 1.5, z: SAND - 2, scale: new THREE.Vector3(length, 7, 5) });
  }
  const sign = new THREE.MeshBasicMaterial({ map: texture(1024, 160, (c) => {
    c.fillStyle = '#0d3f63';
    c.fillRect(0, 0, 1024, 160);
    c.strokeStyle = '#e9eef0';
    c.lineWidth = 8;
    c.strokeRect(10, 10, 1004, 140);
    c.fillStyle = '#ffffff';
    c.font = '700 92px "Encode Sans Expanded", sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('↓  BEACH ACCESS  ↓', 512, 86, 940);
  }) });
  sign.color.setScalar(0.75);
  for (const x of mouths) {
    const way = new THREE.Mesh(new THREE.PlaneGeometry(half * 2, SAND + 6 - beach).rotateX(-Math.PI / 2), concrete(0x8f8a80));
    way.position.set(x, -0.2, (beach + SAND + 6) / 2);
    way.receiveShadow = true;
    scene.add(way);
    groundLight.apply(way);
    groundLight.paint(x, beach + 90, 150, 0xffd9a0, 0.8);
    for (const side of [-1, 1]) {
      wall.push({ x: x + side * (half + 2), y: 0.6, z: (beach + SAND) / 2 + 4, scale: new THREE.Vector3(4, 4, SAND - beach - 8) });
      posts.push({ x: x + side * (half + 2), y: 27, z: beach + 56, scale: new THREE.Vector3(1, 1, 1) });
      for (let k = 0; k < 4; k++) paint.push({ x: x + side * (half - 3), y: -0.1, z: beach + 18 + k * 30, scale: new THREE.Vector3(1.6, 1, 16) });
    }
    const board = new THREE.Mesh(new THREE.BoxGeometry(half * 2 + 8, 18, 2), [0, 1, 2, 3].map(() => new THREE.MeshStandardMaterial({ color: 0x33373b })).concat([sign as never, sign as never]));
    board.position.set(x, 48, beach + 56);
    scene.add(board);
  }
  repeatPieces(scene, new THREE.BoxGeometry(1, 1, 1), concrete(0x9a958a), wall);
  repeatPieces(scene, new THREE.CylinderGeometry(1.4, 1.7, 58, 10), new THREE.MeshStandardMaterial({ color: 0x4b5057, roughness: 0.5, metalness: 0.6 }), posts);
  repeatPieces(scene, new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xd69a1c, roughness: 0.7 }), paint);
}

/** Sidewalk with black and white waves, made of thousands of small stones. */
function promenade(scene: THREE.Scene, z: number): void {
  const waves = texture(512, 512, (c) => {
    c.fillStyle = '#4a463f'; // the sand between the stones
    c.fillRect(0, 0, 512, 512);
    const stones = 64, size = 512 / stones;
    for (let i = 0; i < stones; i++) for (let j = 0; j < stones; j++) {
      const n = i * stones + j, x = (i + 0.5) / stones, y = (j + 0.5) / stones;
      const dark = Math.sin((y * 3 + Math.sin(x * Math.PI * 2) * 0.24) * Math.PI * 2) > 0.25;
      const tone = (dark ? 34 : 158) + seededRandom(n) * (dark ? 22 : 44);
      c.fillStyle = `rgb(${tone},${tone - 3},${tone - 10})`;
      c.fillRect(i * size + seededRandom(n + 0.3) * 1.6, j * size + seededRandom(n + 0.6) * 1.6, size - 1.6, size - 1.6);
    }
  });
  waves.wrapS = waves.wrapT = THREE.RepeatWrapping;
  waves.repeat.set(100, 1);
  waves.anisotropy = 8;
  ground(scene, new THREE.MeshStandardMaterial({ map: waves, roughness: 0.9 }), 12000, 120, 0, z, -1.1);
}

/** Sidewalk of concrete blocks. */
function sidewalk(repeatX: number, repeatY: number): THREE.MeshStandardMaterial {
  const mat = photo('paving', 0xffffff, repeatX, repeatY, 1);
  mat.color.setScalar(0.62);
  mat.roughness = 0.78;
  mat.envMapIntensity = 0.4;
  return mat;
}

/** "deck" is the height of an elevated road, which has concrete below instead of a sidewalk. */
function asphalt(scene: THREE.Scene, points: THREE.Vector2[], half: number, deck = 0): void {
  const n = points.length;
  const ribbon = (inside: number, outside: number, height: number, mat: THREE.Material) => {
    const vertices: number[] = [];
    const uv: number[] = [];
    const indices: number[] = [];
    points.forEach((p, i) => {
      const direction = points[(i + 1) % n].clone().sub(points[(i + n - 1) % n]).normalize();
      for (const d of [inside, outside]) {
        vertices.push(p.x - direction.y * d, height, p.y + direction.x * d);
        uv.push((p.x - direction.y * d) / 160, (p.y + direction.x * d) / 160);
      }
      const a = i * 2, b = ((i + 1) % n) * 2;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    });
    const shape = new THREE.BufferGeometry();
    shape.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    shape.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    shape.setIndex(indices);
    shape.computeVertexNormals();
    mat.side = THREE.DoubleSide;
    const mesh = new THREE.Mesh(shape, mat);
    mesh.receiveShadow = true;
    scene.add(mesh);
    groundLight.apply(mesh);
  };
  const tarmac = photo('asphalt', 0xffffff, 2, 2, 1.7);
  tarmac.color.setScalar(2.4); // the photo shows new asphalt; ours is already worn by the sun
  tarmac.envMapIntensity = 0.3;
  usedRoad(tarmac);
  tarmac.roughness = 0.76; // rough, with only a soft shine under the lamps
  if (deck) ribbon(-half - 4, half + 4, deck - 14, weathered(new THREE.MeshStandardMaterial({ color: 0x55585c, roughness: 0.95 }), 'concrete', { size: 120 }));
  else ribbon(-half - 60, half + 60, -0.7, sidewalk(3, 3));
  ribbon(-half, half, deck, tarmac);
}

function palmTrees(scene: THREE.Scene, beach: number, mouths: number[]): void {
  const trunks: Piece[] = [];
  const sheets: Piece[] = [];
  for (let i = 0; i < 70; i++) {
    const x = -2800 + i * 82 + seededRandom(i) * 30;
    const z = beach + (i % 2 ? 74 : 98) + seededRandom(i + 99) * 20;
    if (mouths.some((m) => Math.abs(m - x) < 80)) continue;
    const height = 70 + seededRandom(i + 7) * 35;
    const bend = seededRandom(i + 21) * Math.PI * 2;
    trunks.push({ x, y: 0, z, spin: bend, scale: new THREE.Vector3(1, height, 1) });
    for (let f = 0; f < 16; f++) {
      const size = 0.8 + seededRandom(i * 16 + f) * 0.35;
      sheets.push({ x: x + Math.cos(bend) * 14, y: height - (f % 2) * 2, z: z - Math.sin(bend) * 14,
        spin: (f / 16) * Math.PI * 2 + seededRandom(f + i) * 0.3,
        scale: new THREE.Vector3(size, f % 2 ? size * 0.6 : size * 1.3, size) });
    }
  }
  repeatPieces(scene, trunk(), photo('palm', 0xffffff, 1, 5, 1), trunks);
  repeatPieces(scene, sheet(), palmLeaf(), sheets);
}

/** Trunk one metre high (stretched later), slightly curved and with rings. */
function trunk(): THREE.BufferGeometry {
  const shape = new THREE.CylinderGeometry(1.5, 2.6, 1, 10, 40);
  shape.translate(0, 0.5, 0);
  const p = shape.attributes['position'];
  for (let i = 0; i < p.count; i++) {
    const t = p.getY(i), ring = 1 + (Math.round(t * 40) % 2) * 0.09;
    p.setX(i, p.getX(i) * ring + 14 * t * t);
    p.setZ(i, p.getZ(i) * ring);
  }
  shape.computeVertexNormals();
  return shape;
}

/** Drawing of a palm leaf: a stem with dozens of thin strips. */
function palmLeaf(): THREE.Material {
  const map = texture(512, 256, (c) => {
    for (let i = 0; i < 74; i++) {
      const t = i / 74, x = 8 + t * 480;
      const strip = 118 * Math.sin(Math.PI * Math.min(1, 0.22 + t * 0.8)) + 8;
      for (const side of [-1, 1]) {
        c.strokeStyle = `hsl(${78 + seededRandom(i + side) * 22}, 42%, ${28 + seededRandom(i + 9) * 20}%)`;
        c.lineWidth = 4.2;
        c.beginPath();
        c.moveTo(x, 128);
        c.quadraticCurveTo(x + strip * 0.25, 128 + side * strip * 0.6, x + strip * 0.5, 128 + side * strip);
        c.stroke();
      }
    }
    c.strokeStyle = '#8a8a4a';
    c.lineWidth = 6;
    c.beginPath();
    c.moveTo(0, 128);
    c.lineTo(495, 128);
    c.stroke();
  });
  map.anisotropy = 8;
  return new THREE.MeshStandardMaterial({ map, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.7 });
}

/** Palm tree leaf: long, tapering and drooping at the tip. */
function sheet(): THREE.BufferGeometry {
  const shape = new THREE.PlaneGeometry(46, 20, 10, 2);
  shape.rotateX(-Math.PI / 2);
  shape.translate(23, 0, 0);
  const p = shape.attributes['position'];
  for (let i = 0; i < p.count; i++) {
    const t = p.getX(i) / 46;
    p.setY(i, 11 * Math.sin(t * Math.PI * 0.8) - 18 * t * t - Math.abs(p.getZ(i)) * 0.45);
  }
  shape.computeVertexNormals();
  return shape;
}

/** Treetop made of many loose branches, lit as if it were a single ball. */
function treetop(): THREE.BufferGeometry {
  const positions: number[] = [], normals: number[] = [], uv: number[] = [], indices: number[] = [];
  const axis = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), v = new THREE.Vector3();
  for (let i = 0; i < 60; i++) {
    const high = 1 - 2 * ((i + 0.5) / 60), around = i * 2.39996;
    const radius = 13 + seededRandom(i + 40) * 6;
    axis.set(Math.cos(around) * Math.sqrt(1 - high * high), high * 0.75, Math.sin(around) * Math.sqrt(1 - high * high));
    a.set(seededRandom(i) - 0.5, seededRandom(i + 1) - 0.5, seededRandom(i + 2) - 0.5).cross(axis).normalize();
    b.crossVectors(axis, a).normalize().addScaledVector(axis, 0.5);
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([p, q]) => {
      v.copy(axis).multiplyScalar(radius).addScaledVector(a, p * 9).addScaledVector(b, q * 9);
      positions.push(v.x, v.y, v.z);
      v.normalize();
      normals.push(v.x, v.y, v.z);
      uv.push((p + 1) / 2, (q + 1) / 2);
    });
    const n = i * 4;
    indices.push(n, n + 1, n + 2, n, n + 2, n + 3);
  }
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  shape.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  shape.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  shape.setIndex(indices);
  return shape;
}

function foliage(): THREE.Material {
  const map = texture(256, 256, (c) => {
    for (let i = 0; i < 420; i++) {
      const distant = Math.sqrt(seededRandom(i + 0.3)) * 108, around = seededRandom(i + 0.7) * Math.PI * 2;
      c.save();
      c.translate(128 + Math.cos(around) * distant, 128 + Math.sin(around) * distant);
      c.rotate(seededRandom(i + 0.9) * Math.PI * 2);
      c.fillStyle = `hsl(${82 + seededRandom(i) * 28}, ${35 + seededRandom(i + 5) * 20}%, ${24 + seededRandom(i + 6) * 24}%)`;
      c.beginPath();
      c.ellipse(0, 0, 11, 4.5, 0, 0, Math.PI * 2);
      c.fill();
      c.restore();
    }
  });
  return withoutDarkFace(new THREE.MeshStandardMaterial({ map, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.9 }));
}

/** A leaf seen from behind also gets light: does not flip the surface direction. */
function withoutDarkFace(mat: THREE.MeshStandardMaterial): THREE.Material {
  mat.onBeforeCompile = (program) => {
    program.fragmentShader = program.fragmentShader.replace('#include <normal_fragment_begin>',
      THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'));
  };
  return mat;
}

/** Smooth random lumps in space, from 0 to 1. */
function lumps(x: number, y: number, z: number): number {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), smooth = (t: number) => t * t * (3 - 2 * t);
  const at = (a: number, b: number, c: number) => {
    let h = Math.imul(a, 374761393) + Math.imul(b, 668265263) + Math.imul(c, 2147483647);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  };
  const u = smooth(x - i), v = smooth(y - j), w = smooth(z - k), mix = (a: number, b: number, t: number) => a + (b - a) * t;
  const flat = (c: number) => mix(mix(at(i, j, c), at(i + 1, j, c), u), mix(at(i, j + 1, c), at(i + 1, j + 1, c), u), v);
  return mix(flat(k), flat(k + 1), w);
}

/** Smooth shading also where the sphere closes on itself. */
function mergedNormals(shape: THREE.BufferGeometry): void {
  shape.computeVertexNormals();
  const n = shape.attributes['normal'], columns = 221;
  for (let j = 0; j * columns < n.count; j++) {
    const a = j * columns, b = a + columns - 1, v = new THREE.Vector3().fromBufferAttribute(n, a).add(new THREE.Vector3().fromBufferAttribute(n, b)).normalize();
    n.setXYZ(a, v.x, v.y, v.z);
    n.setXYZ(b, v.x, v.y, v.z);
  }
}

/** Rounded rock hills, like the ones around the bay. */
function hills(scene: THREE.Scene, beach: number, beachEnds: number[]): void {
  const slope = wildHill(new THREE.MeshStandardMaterial({ roughness: 1, envMapIntensity: 0.25 }));
  const hill = (x: number, z: number, radius: number, height: number) => {
    const shape = new THREE.SphereGeometry(1, 220, 90, 0, Math.PI * 2, 0, Math.PI / 2);
    const p = shape.attributes['position'];
    for (let i = 0; i < p.count; i++) { // shoulders, gullies and boulders: smaller and smaller lumps
      const a = p.getX(i), b = p.getY(i), c = p.getZ(i);
      let f = 1, force = 0.3 * (1 - 0.7 * Math.max(0, b) ** 6), step = 1.7; // the top stays round, to hold a statue
      for (let k = 0; k < 6; k++) {
        f += force * (lumps(a * step + x, b * step * 0.6 + k * 9, c * step + z) - 0.5);
        force *= 0.52;
        step *= 2.1;
      }
      p.setXYZ(i, a * f, b * f, c * f);
    }
    mergedNormals(shape);
    const mesh = new THREE.Mesh(shape, slope);
    mesh.scale.set(radius, height, radius * 0.8);
    mesh.position.set(x, -10, z);
    scene.add(mesh);
    return mesh;
  };
  for (const x of beachEnds) hill(x, beach + 270, 150, 70); // rocks close the beach at both ends
  // in the sea: a low hill next to a tall peak
  hill(2300, beach + 1500, 420, 330);
  hill(2950, beach + 1700, 330, 800);
  hill(-3100, beach + 2100, 600, 420);
  // behind the city
  const lights: number[] = [], colors: number[] = [], houses: Piece[] = [];
  const color = new THREE.Color();
  for (let i = 0; i < 9; i++) {
    const x = -3600 + i * 900, z = -6700 - seededRandom(i) * 300;
    const radius = 600 + seededRandom(i + 1) * 300, height = 700 + seededRandom(i + 2) * 700;
    hillsideHouses(hill(x, z, radius, height), i, 420);
  }

  // the statue's hill, in line with the main straight
  const topY = new THREE.Vector3(4300, 0, 330);
  hillsideHouses(hill(topY.x, topY.z, 1000, 900), 77, 700);
  const peak = hill(topY.x, topY.z, 430, 1180);
  peak.updateMatrixWorld(true);
  const arrived = new THREE.Raycaster(new THREE.Vector3(topY.x, 5000, topY.z), new THREE.Vector3(0, -1, 0)).intersectObject(peak);
  const statue = createStatue(560);
  statue.position.set(topY.x, (arrived[0]?.point.y ?? 1180) + 130, topY.z);
  scene.add(statue);
  const flare = new THREE.Sprite(new THREE.SpriteMaterial({
    map: softSpot(), color: 0x9db8e8, opacity: 0.16, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }));
  flare.position.copy(statue.position).add(new THREE.Vector3(-150, 290, 0));
  flare.scale.setScalar(1500);
  scene.add(flare);

  for (let k = 0; k < 900; k++) { // the city on the other side of the bay
    lights.push(-8000 + seededRandom(k) * 17000, 4 + seededRandom(k + 0.3) ** 3 * 150, beach + 6100);
    color.setHex(seededRandom(k + 0.6) < 0.7 ? 0xffb560 : 0xcfe0ff).multiplyScalar(0.4 + seededRandom(k + 0.8));
    colors.push(color.r, color.g, color.b);
  }

  const walls = new THREE.MeshStandardMaterial({ roughness: 0.95, emissive: 0xffc890, emissiveIntensity: 0.16 });
  walls.onBeforeCompile = (program) => { // the lit streets between the houses
    program.fragmentShader = program.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= diffuseColor.rgb;');
  };
  repeatPieces(scene, new THREE.BoxGeometry(1, 1, 1), walls, houses);

  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.Float32BufferAttribute(lights, 3));
  shape.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  scene.add(new THREE.Points(shape, new THREE.PointsMaterial({ size: 2.6, sizeAttenuation: false, vertexColors: true, fog: false })));

  /** Houses climbing the hillside in groups. Each one stands on a real spot of the ground, and its lit window is on its wall. */
  function hillsideHouses(ground: THREE.Mesh, seed: number, howMany: number): void {
    ground.updateMatrixWorld(true);
    const { position: p, normal } = ground.geometry.attributes, spot = new THREE.Vector3(), up = new THREE.Vector3();
    const turn = new THREE.Matrix3().getNormalMatrix(ground.matrixWorld);
    for (let k = 0, placed = 0; k < howMany * 40 && placed < howMany; k++) {
      const n = seed * 1000 + k * 0.37;
      const i = Math.floor(seededRandom(n) * p.count);
      spot.fromBufferAttribute(p as THREE.BufferAttribute, i);
      if (spot.y > 0.86 * (0.4 + 0.6 * seededRandom(n + 0.1))) continue; // most of them low
      if (up.fromBufferAttribute(normal as THREE.BufferAttribute, i).applyMatrix3(turn).normalize().y < 0.5) continue; // nobody builds on a cliff
      spot.applyMatrix4(ground.matrixWorld);
      if (spot.y < 12 || lumps(spot.x / 170, spot.y / 170, spot.z / 170) < 0.4) continue;
      placed++;
      const out = Math.atan2(spot.z - ground.position.z, spot.x - ground.position.x), c = Math.cos(out), s = Math.sin(out);
      const wide = 15 + seededRandom(n + 0.2) * 12, deep = 14, high = 28;
      houses.push({ x: spot.x, y: spot.y, z: spot.z, spin: -out, scale: new THREE.Vector3(deep, high, wide),
        color: [0x8a5a44, 0x9c6b50, 0xa99a86, 0x8d8f8c, 0x6f7f78, 0xb08a58][Math.floor(seededRandom(n + 0.3) * 6)] });
      if (seededRandom(n + 0.5) > 0.7) continue; // nobody home
      const front = deep / 2 + 1.2, aside = (seededRandom(n + 0.6) - 0.5) * wide * 0.6;
      lights.push(spot.x + c * front - s * aside, spot.y + 8, spot.z + s * front + c * aside);
      color.setHex([0xffb560, 0xffd9a0, 0xfff1d8, 0xcfe0ff][Math.floor(seededRandom(n + 0.7) * 4)]).multiplyScalar(0.4 + seededRandom(n + 0.8) * 0.8);
      colors.push(color.r, color.g, color.b);
    }
  }
}

function boats(scene: THREE.Scene, beach: number): void {
  for (let i = 0; i < 7; i++) {
    const x = -1800 + i * 620;
    const z = beach + 650 + seededRandom(i) * 500;
    const hull = new THREE.Mesh(new THREE.BoxGeometry(60, 12, 20), material(0xffffff));
    hull.position.set(x, SEA_LEVEL + 4, z);
    const sail = new THREE.Mesh(new THREE.ConeGeometry(22, 70, 3), material(i % 2 ? 0xffffff : 0xff7a59));
    sail.position.set(x, SEA_LEVEL + 45, z);
    scene.add(hull, sail);
  }
}

/** Stone curb and bollards: the small posts that keep cars off the sidewalk. */
function curbStones(scene: THREE.Scene, routes: THREE.Vector2[][], half: number, beach: number, streets: Streets, mouths: number[]): void {
  const stones: Piece[] = [], bollards: Piece[] = [];
  for (const points of routes) points.forEach((p, i) => {
    const stretch = points[(i + 1) % points.length].clone().sub(p);
    const length = stretch.length(), angle = Math.atan2(stretch.y, stretch.x);
    const steps = Math.max(1, Math.round(length / 20));
    for (let k = 0; k < steps; k++) {
      const c = p.clone().addScaledVector(stretch, (k + 0.5) / steps);
      for (const side of [-1, 1]) {
        const at = (d: number) => new THREE.Vector2(c.x - Math.sin(angle) * d * side, c.y + Math.cos(angle) * d * side);
        const a = at(half + 1.5), b = at(half + CURB);
        if (b.y > beach && mouths.some((x) => Math.abs(x - b.x) < 68)) continue; // the way to the beach
        if (streets.onSideStreet(b.x, b.y, 2)) continue; // the mouth of a side street is open
        if (distance(a, routes) > half) stones.push({ x: a.x, y: 0.3, z: a.y, spin: -angle, scale: new THREE.Vector3(length / steps * 1.03, 1.2, 3) });
        if (distance(b, routes) > half + CURB - 2 && b.y < beach + 70) bollards.push({ x: b.x, y: 4, z: b.y });
      }
    }
  });
  repeatPieces(scene, new THREE.BoxGeometry(1, 1, 1), weathered(new THREE.MeshStandardMaterial({ color: 0x8e8c86, roughness: 0.85 }), 'concrete'), stones);
  repeatPieces(scene, new THREE.CapsuleGeometry(1.4, 8, 4, 10), weathered(new THREE.MeshStandardMaterial({ color: 0x9a978f, roughness: 0.8 }), 'concrete', { size: 30 }), bollards);
}

/** Trees on the sidewalk, between lampposts. */
function trees(scene: THREE.Scene, routes: THREE.Vector2[][], half: number, beach: number, streets: Streets): void {
  const trunks: Piece[] = [], treetops: Piece[] = [];
  let i = 0;
  for (const points of routes) points.forEach((p, k) => {
    const stretch = points[(k + 1) % points.length].clone().sub(p);
    const steps = Math.floor(stretch.length() / 130) || (k % 6 === 0 ? 1 : 0);
    for (let j = 0; j < steps; j++) {
      for (const side of [-1, 1]) {
        i++;
        const c = p.clone().addScaledVector(stretch, (j + 0.5) / steps), d = half + CURB;
        const outside = new THREE.Vector2(-stretch.y, stretch.x).normalize().multiplyScalar(d * side);
        const q = c.add(outside);
        if (seededRandom(i) < 0.35 || q.y > beach - 20 || distance(q, routes) < d - 4) continue;
        if (streets.onSideStreet(q.x, q.y, 14)) continue;
        const size = 0.75 + seededRandom(i + 2) * 0.35, scale = new THREE.Vector3(size, size * 1.3, size);
        trunks.push({ x: q.x, y: 16 * size, z: q.y, scale });
        treetops.push({ x: q.x, y: 46 * size, z: q.y, scale, spin: seededRandom(i + 4) * 6, color: 0xb9c79a });
      }
    }
  });
  repeatPieces(scene, new THREE.CylinderGeometry(1.8, 2.6, 26, 7), photo('bark', 0xffffff, 1, 2, 1), trunks);
  repeatPieces(scene, treetop(), foliage(), treetops);
}
