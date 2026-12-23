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

  ground(scene, sidewalk(62, 38.75), 16000, 10000, 0, beach - 4870, -1.2);
  promenade(scene, beach + 70);
  ground(scene, photo('sand', 0xfff0d0, 90, 1.5, 1), 16000, 260, 0, beach + 260, -2); // sand
  const waves = sea(scene, beach);

  for (const points of routes) asphalt(scene, points, half);
  asphalt(scene, way.points, way.half);
  const streets = new Streets(routes, half, beach, m);
  streets.build(scene);
  curbStones(scene, routes, half, beach, streets);
  const lampposts = [...createLampposts(scene, routes, half, beach, streets),
    ...createExpressway(scene, way, m.ramps.map((r) => r.x1 - m.width / 2), m.streetWidth)];
  createCity(scene, routes, half, beach, streets, way);
  palmTrees(scene, beach);
  trees(scene, routes, half, beach, streets);
  hills(scene, beach);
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

/** Water that reflects the sky, with moving ripples. */
function sea(scene: THREE.Scene, beach: number): (timeMs: number) => void {
  const ripples = texture(256, 256, (c) => {
    const picture = c.createImageData(256, 256);
    for (let y = 0; y < 256; y++) {
      for (let x = 0; x < 256; x++) {
        const u = (x / 256) * Math.PI * 2, v = (y / 256) * Math.PI * 2;
        const i = (y * 256 + x) * 4;
        picture.data[i] = 128 + 26 * Math.sin(3 * u + 2 * v + Math.sin(2 * v)) + 20 * Math.sin(7 * v - 5 * u) + 14 * Math.sin(13 * u + 11 * v);
        picture.data[i + 1] = 128 + 26 * Math.cos(2 * u - 4 * v + Math.sin(3 * u)) + 20 * Math.sin(6 * u + 9 * v) + 14 * Math.cos(12 * u - 15 * v);
        picture.data[i + 2] = 255;
        picture.data[i + 3] = 255;
      }
    }
    c.putImageData(picture, 0, 0);
  });
  ripples.colorSpace = THREE.NoColorSpace;
  ripples.wrapS = ripples.wrapT = THREE.RepeatWrapping;
  ripples.repeat.set(70, 25);
  ground(scene, new THREE.MeshStandardMaterial({
    color: 0x041a26, roughness: 0.2, normalMap: ripples, envMapIntensity: 0.05,
    normalScale: new THREE.Vector2(0.55, 0.55),
  }), 16000, 6000, 0, beach + 3390, -1.8);
  const foam = new THREE.MeshStandardMaterial({ color: 0x8fa3b0, roughness: 0.8 });
  for (let i = 0; i < 3; i++) ground(scene, foam, 16000, 9 - i * 2, 0, beach + 398 + i * 42, -0.6);
  return (timeMs) => ripples.offset.set(timeMs / 60000, timeMs / 25000);
}

/** Sidewalk with black and white waves. */
function promenade(scene: THREE.Scene, z: number): void {
  const waves = texture(128, 128, (c) => {
    c.fillStyle = '#a9a69c';
    c.fillRect(0, 0, 128, 128);
    c.strokeStyle = '#2b2b2b';
    c.lineWidth = 16;
    for (let y = 16; y < 128; y += 42) {
      c.beginPath();
      for (let x = 0; x <= 128; x += 4) c.lineTo(x, y + Math.sin((x / 128) * Math.PI * 2) * 10);
      c.stroke();
    }
  });
  waves.wrapS = waves.wrapT = THREE.RepeatWrapping;
  waves.repeat.set(100, 1);
  waves.anisotropy = 8;
  ground(scene, new THREE.MeshStandardMaterial({ map: waves, roughness: 0.9 }), 12000, 120, 0, z, -1.1);
}

/** Sidewalk of concrete slabs. */
function sidewalk(repeatX = 1, repeatY = 1): THREE.MeshStandardMaterial {
  const map = texture(256, 256, (c) => {
    for (let x = 0; x < 256; x += 32) {
      for (let y = 0; y < 256; y += 32) {
        const tone = 118 + seededRandom(x * 3 + y) * 34;
        c.fillStyle = `rgb(${tone},${tone - 3},${tone - 9})`;
        c.fillRect(x, y, 31, 31);
      }
    }
  });
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(repeatX, repeatY);
  map.anisotropy = 8;
  return new THREE.MeshStandardMaterial({ map, roughness: 0.75, envMapIntensity: 0.4 });
}

function asphalt(scene: THREE.Scene, points: THREE.Vector2[], half: number): void {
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
  const tarmac = photo('asphalt', 0xffffff, 2, 2, 1);
  tarmac.color.setScalar(2.4); // the photo shows new asphalt; ours is already worn by the sun
  tarmac.envMapIntensity = 0.35;
  tarmac.roughness = 0.42; // smooth enough to reflect the lights
  ribbon(-half - 60, half + 60, -0.7, sidewalk());
  ribbon(-half, half, 0, tarmac);
}

function palmTrees(scene: THREE.Scene, beach: number): void {
  const trunks: Piece[] = [];
  const sheets: Piece[] = [];
  for (let i = 0; i < 70; i++) {
    const x = -2800 + i * 82 + seededRandom(i) * 30;
    const z = beach + (i % 2 ? 78 : 150) + seededRandom(i + 99) * 20;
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
  repeatPieces(scene, trunk(), new THREE.MeshStandardMaterial({ color: 0xa08b72, roughness: 1 }), trunks);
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

/** Rounded rock hills, like the ones around the bay. */
function hills(scene: THREE.Scene, beach: number): void {
  const hill = (x: number, z: number, radius: number, height: number, color: number) => {
    const shape = new THREE.SphereGeometry(1, 160, 70, 0, Math.PI * 2, 0, Math.PI / 2);
    const p = shape.attributes['position'];
    for (let i = 0; i < p.count; i++) { // ridges and grooves in the rock
      const a = p.getX(i), b = p.getY(i), c = p.getZ(i);
      let f = 1, force = 0.1, step = 3;
      for (let k = 0; k < 6; k++) { // a large relief added to smaller and smaller ones
        f += force * Math.sin(a * step + x + k * 1.7 + Math.sin(c * step * 0.7)) * Math.cos(c * step * 0.9 + b * step + k);
        force *= 0.5;
        step *= 1.95;
      }
      p.setXYZ(i, a * f, b * f, c * f);
    }
    shape.computeVertexNormals();
    const mesh = new THREE.Mesh(shape, photo('hill', color, 14, 6, 1.5));
    mesh.scale.set(radius, height, radius * 0.8);
    mesh.position.set(x, -10, z);
    scene.add(mesh);
    return mesh;
  };
  // in the sea: a low hill next to a tall peak
  hill(2300, beach + 1500, 420, 330, 0x5f7a58);
  hill(2950, beach + 1700, 330, 800, 0x8d867c);
  hill(-3100, beach + 2100, 600, 420, 0x5f7a58);
  // behind the city
  const lights: number[] = [], colors: number[] = [];
  const color = new THREE.Color();
  for (let i = 0; i < 9; i++) {
    const x = -3600 + i * 900, z = -6700 - seededRandom(i) * 300;
    const radius = 600 + seededRandom(i + 1) * 300, height = 700 + seededRandom(i + 2) * 700;
    hill(x, z, radius, height, i % 3 ? 0x5a7050 : 0x857d73);
    hillsideHouses(x, z, radius, height, i, 420);
  }

  // the statue's hill, in line with the main straight
  const topY = new THREE.Vector3(4300, 0, 330);
  hill(topY.x, topY.z, 1000, 900, 0x4c6646);
  const peak = hill(topY.x, topY.z, 430, 1180, 0x5d6b55);
  hillsideHouses(topY.x, topY.z, 1000, 900, 77, 700);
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

  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.Float32BufferAttribute(lights, 3));
  shape.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  scene.add(new THREE.Points(shape, new THREE.PointsMaterial({ size: 2.6, sizeAttenuation: false, vertexColors: true, fog: false })));

  /** Points of light climbing the hillside. */
  function hillsideHouses(x: number, z: number, radius: number, height: number, seed: number, howMany: number): void {
    for (let k = 0; k < howMany; k++) {
      const n = seed * 1000 + k;
      const climb = Math.pow(seededRandom(n), 1.8) * 0.62, around = seededRandom(n + 0.4) * Math.PI * 2;
      const r = Math.sqrt(1 - climb * climb) * 1.1;
      lights.push(x + Math.cos(around) * r * radius, climb * height * 1.08, z + Math.sin(around) * r * radius * 0.8);
      color.setHex([0xffb560, 0xffd9a0, 0xfff1d8, 0xcfe0ff][Math.floor(seededRandom(n + 0.7) * 4)]).multiplyScalar(0.5 + seededRandom(n + 0.2) * 1.3);
      colors.push(color.r, color.g, color.b);
    }
  }
}

function boats(scene: THREE.Scene, beach: number): void {
  for (let i = 0; i < 7; i++) {
    const x = -1800 + i * 620;
    const z = beach + 650 + seededRandom(i) * 500;
    const hull = new THREE.Mesh(new THREE.BoxGeometry(60, 12, 20), material(0xffffff));
    hull.position.set(x, 5, z);
    const sail = new THREE.Mesh(new THREE.ConeGeometry(22, 70, 3), material(i % 2 ? 0xffffff : 0xff7a59));
    sail.position.set(x, 48, z);
    scene.add(hull, sail);
  }
}

/** Stone curb and bollards: the small posts that keep cars off the sidewalk. */
function curbStones(scene: THREE.Scene, routes: THREE.Vector2[][], half: number, beach: number, streets: Streets): void {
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
        if (streets.onSideStreet(b.x, b.y, 2)) continue; // the mouth of a side street is open
        if (distance(a, routes) > half) stones.push({ x: a.x, y: 0.3, z: a.y, spin: -angle, scale: new THREE.Vector3(length / steps * 1.03, 1.2, 3) });
        if (distance(b, routes) > half + CURB - 2 && b.y < beach + 70) bollards.push({ x: b.x, y: 4, z: b.y });
      }
    }
  });
  repeatPieces(scene, new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0x8e8c86, roughness: 0.85 }), stones);
  repeatPieces(scene, new THREE.CapsuleGeometry(1.4, 8, 4, 10), new THREE.MeshStandardMaterial({ color: 0x9a978f, roughness: 0.8 }), bollards);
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
  repeatPieces(scene, new THREE.CylinderGeometry(1.8, 2.6, 26, 7), new THREE.MeshStandardMaterial({ color: 0x4a3b2d, roughness: 1 }), trunks);
  repeatPieces(scene, treetop(), foliage(), treetops);
}
