import * as THREE from 'three';
import { carbon, carFinish, rubber } from './surfaces';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { Snapshot } from './scene';
import { SEA_LEVEL, heightAt, slopeAt } from './elevation';
import { softSpot } from './effects';
import { Detail, Sheet, BodyShape, buildShape, paintwork as paint, interior, deepWheel, simpleWheel } from './car-body';
import { Damage } from './damage';
import { GARAGE, Design } from './garage';
import type { ParkingSpot } from './streets';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

// "Car Concept" model (Khronos, CC BY 4.0), modified. Credits in public/CREDITS.md.

export const SIZE = 8; // the model is in metres; here one metre is 8

export interface Vehicle {
  group: THREE.Group;
  move(x: number, z: number, snapshot: Snapshot, steps: number): void;
  damage: Damage;
}

const glow = softSpot();

export interface Models { detailed: THREE.Group; lite: THREE.Group; materials: Materials }
type Materials = Record<string, THREE.Material>;

export async function loadModels(): Promise<Models> {
  const reader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const [detailed, lite, materials] = await Promise.all([
    reader.loadAsync('car/car.glb'), reader.loadAsync('car/car-light.glb'), createMaterials(),
  ]);
  return { detailed: detailed.scene, lite: lite.scene, materials };
}

async function createMaterials(): Promise<Materials> {
  const pictures = new THREE.TextureLoader();
  const [flank, tread] = await Promise.all([
    pictures.loadAsync('textures/tyre-relief.webp'), pictures.loadAsync('textures/tread-relief.webp')]);
  for (const t of [flank, tread]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.flipY = false; // glTF format convention
  }
  tread.repeat.set(1, 4);
  const plain = (color: number, roughness: number, metalness = 0) =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness });
  const lamp = (color: number, emissiveIntensity: number) =>
    new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity });
  return {
    glass: new THREE.MeshPhysicalMaterial({ color: 0x05080b, roughness: 0.03, clearcoat: 1 }),
    detail: carbon(new THREE.MeshPhysicalMaterial({ color: 0x0c0d0f, roughness: 0.45, clearcoat: 0.9, clearcoatRoughness: 0.15 })),
    black: new THREE.MeshStandardMaterial({ color: 0x08080a, roughness: 0.6, side: THREE.DoubleSide }),
    metal: new THREE.MeshStandardMaterial({ color: 0x9a9da3, roughness: 0.3, metalness: 1, side: THREE.DoubleSide }),
    rim: plain(0xb9bcc2, 0.22, 1),
    tyre: rubber(new THREE.MeshStandardMaterial({ color: 0x1d1d1e, roughness: 0.8, normalMap: flank })),
    tread: new THREE.MeshStandardMaterial({ color: 0x181819, roughness: 0.88, normalMap: tread }),
    headlight: lamp(0xf4f8ff, 3),
    brakeLight: lamp(0xff1505, 2.5),
    indicatorLight: plain(0x8a3a05, 0.3),
  };
}

interface Part { shape: THREE.BufferGeometry; material: string }
interface Disassembled { body: Part[]; wheels: { center: THREE.Vector3; parts: Part[] }[] }

const WHEELS = ['WheelFrontL', 'WheelFrontR', 'WheelRearL', 'WheelRearR'];

/** Separates body and wheels, all in metres. Each wheel is centred on its own axis. */
function disassemble(model: THREE.Group): Disassembled {
  model.updateMatrixWorld(true);
  const parts = (root: THREE.Object3D): Part[] => {
    const list: Part[] = [];
    root.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const shape = new THREE.BufferGeometry().setIndex(o.geometry.index);
      for (const name of ['position', 'normal', 'uv']) { // the file stores packed numbers
        const from = o.geometry.getAttribute(name);
        const values = new Float32Array(from.count * from.itemSize);
        for (let i = 0; i < from.count; i++) for (let k = 0; k < from.itemSize; k++) values[i * from.itemSize + k] = from.getComponent(i, k);
        shape.setAttribute(name, new THREE.BufferAttribute(values, from.itemSize));
      }
      list.push({ shape: shape.applyMatrix4(o.matrixWorld), material: (o.material as THREE.Material).name });
    });
    return list;
  };
  return {
    body: parts(model.getObjectByName('body')!),
    wheels: WHEELS.map((name) => {
      const wheel = model.getObjectByName(name)!;
      const center = new THREE.Box3().setFromObject(wheel).getCenter(new THREE.Vector3());
      const list = parts(wheel);
      list.forEach((p) => p.shape.translate(-center.x, -center.y, -center.z));
      return { center, parts: list };
    }),
  };
}

const disassembledModels = new Map<THREE.Group, Disassembled>();
const doneOnes = new Map<string, CarBody>(); // each car is built only once

interface CarBody extends Disassembled { scale: number; coat(color: number, lit: boolean): THREE.MeshPhysicalMaterial }

function carBody(models: Models, detail: Detail, design: Design): CarBody {
  const model = detail === 'high' ? models.detailed : models.lite;
  const key = detail + design.name;
  if (doneOnes.has(key)) return doneOnes.get(key)!;
  if (!disassembledModels.has(model)) disassembledModels.set(model, disassemble(model));
  const base = disassembledModels.get(model)!;
  const resolve = design.shape ? build(design, design.shape, base, detail) : {
    ...base, scale: 1, coat: (color: number) => carFinish(new THREE.MeshPhysicalMaterial({ color: color, metalness: 0.6, roughness: 0.34, clearcoat: 1, clearcoatRoughness: 0.18 })) };
  doneOnes.set(key, resolve);
  return resolve;
}

/** Letters and numbers of an invented plate, always the same for each model. */
function licencePlate(name: string): THREE.Texture {
  const screen = document.createElement('canvas'), c = screen.getContext('2d')!;
  [screen.width, screen.height] = [512, 160];
  const n = [...name].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) % 99991, 7);
  const letter = (k: number) => String.fromCharCode(65 + (Math.floor(n / k) % 26));
  c.fillStyle = '#d9dad6';
  c.fillRect(0, 0, 512, 160);
  c.fillStyle = '#1c3f8f';
  c.fillRect(0, 0, 512, 34);
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillStyle = '#e8eaf0';
  c.font = 'bold 26px sans-serif';
  c.fillText('HORIZON', 256, 18);
  c.fillStyle = '#15161a';
  c.font = 'bold 112px sans-serif';
  c.fillText(`${letter(1)}${letter(26)}${letter(71)} ${1000 + (n % 9000)}`, 256, 101, 470);
  c.lineWidth = 8;
  c.strokeStyle = '#33353a';
  c.strokeRect(4, 4, 504, 152);
  const texture = new THREE.CanvasTexture(screen);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

const sheets = new Map<string, THREE.Texture>();
function sheetFor(design: Design): THREE.Texture {
  if (!sheets.has(design.name)) {
    const sheet = new Sheet();
    design.draw?.(sheet);
    const texture = new THREE.CanvasTexture(sheet.screen);
    texture.flipY = false;
    texture.anisotropy = 8;
    texture.userData = { plates: sheet.plates, plate: licencePlate(design.name) };
    sheets.set(design.name, texture);
  }
  return sheets.get(design.name)!;
}

/** Merges parts with the same material: fewer parts, faster drawing. */
function mergeParts(parts: Part[], clear: (g: THREE.BufferGeometry) => THREE.BufferGeometry): Part[] {
  const groups = new Map<string, THREE.BufferGeometry[]>();
  for (const p of parts) groups.set(p.material, [...(groups.get(p.material) ?? []), clear(p.shape)]);
  return [...groups].map(([material, shapes]) => ({ material, shape: mergeGeometries(shapes) }));
}

/** Assembles the body designed in garage.ts and fits the model's wheels in it. */
function build(design: Design, f: BodyShape, base: Disassembled, detail: Detail): CarBody {
  const groups = new Map<string, THREE.BufferGeometry[]>([['skin', buildShape(f, detail)], ['black', interior(f)]]);
  for (const { material, shape } of design.extras?.(f) ?? []) groups.set(material, [...(groups.get(material) ?? []), shape]);
  const clear = (g: THREE.BufferGeometry) => { // to be merged, they all need the same data
    const created = g.index ? g.toNonIndexed() : g;
    for (const name of Object.keys(created.attributes)) if (name !== 'position' && name !== 'normal') created.deleteAttribute(name);
    return created;
  };
  const body = mergeParts([...groups].flatMap(([material, shapes]) => shapes.map((shape) => ({ material, shape }))), clear);
  if (design.deepWheel || detail === 'low') {
    const face = mergeParts(detail === 'low' ? simpleWheel(f.radius) : deepWheel(f.radius), clear);
    const otherSide = face.map((p) => ({ material: p.material, shape: p.shape.clone().rotateY(Math.PI) }));
    base = { ...base, wheels: base.wheels.map(({ center }) => ({ center: center.clone().setY(f.radius), parts: center.z > 0 ? face : otherSide })) };
  }
  const scale = f.radius / base.wheels[0].center.y;
  const box = new THREE.Box3();
  base.wheels[0].parts.forEach((p) => { p.shape.computeBoundingBox(); box.union(p.shape.boundingBox!); });
  const z = f.width / 2 - 0.015 - (box.max.z - box.min.z) / 2 * scale;
  return {
    body, scale, coat: (color, lit) => paint(sheetFor(design), f, color, lit),
    wheels: base.wheels.map((r, i) => ({ parts: r.parts,
      center: new THREE.Vector3(f.axles[i < 2 ? 0 : 1], f.radius, Math.sign(r.center.z) * (z + f.widening[i < 2 ? 0 : 1] * 0.8)) })),
  };
}

export function createCar(models: Models, color: number, detailed: boolean, design: Design): Vehicle {
  const group = new THREE.Group();
  const body = new THREE.Group();
  const { body: parts, wheels: wheelParts, scale, coat } = carBody(models, detailed ? 'high' : 'medium', design);
  const damage = new Damage(design.shape?.length ?? 4.5, design.shape?.width ?? 1.95);
  const skin = damage.bend(coat(color, true));
  const paintwork = damage.bend(carFinish(new THREE.MeshPhysicalMaterial({ color: color, metalness: 0.5, roughness: 0.34, clearcoat: 1, clearcoatRoughness: 0.18 })));
  const rim = new THREE.MeshStandardMaterial({ color: design.rim, roughness: 0.25, metalness: 0.95 });
  const bent = new Map<string, THREE.Material>(); // the other materials belong to every car: this one gets its own
  const bend = (name: string) => {
    if (!bent.has(name)) bent.set(name, damage.bend(models.materials[name], name === 'headlight' || name === 'brakeLight'));
    return bent.get(name)!;
  };
  const assemble = (list: Part[], where: THREE.Object3D) => {
    for (const { shape, material } of list) {
      const mesh = new THREE.Mesh(shape, material === 'skin' ? skin : material === 'paintwork' ? (design.shape ? paintwork : skin)
        : material === 'rim' ? rim : where === body ? bend(material) : models.materials[material]);
      mesh.receiveShadow = true;
      mesh.castShadow = detailed || ['skin', 'paintwork', 'tyre'].includes(material); // bot: only what makes a difference
      where.add(mesh);
    }
  };
  assemble(parts, body);
  body.scale.setScalar(SIZE);
  group.add(body);

  // each wheel has two groups: "direction" steers, "spin" rolls
  const wheels = wheelParts.map(({ center, parts: list }) => {
    const direction = new THREE.Group(), spin = new THREE.Group();
    direction.position.copy(center).multiplyScalar(SIZE);
    spin.scale.setScalar(SIZE * scale);
    // light rim: the spokes, black in the model, become silver too
    assemble(design.rim > 0x909090 && !design.deepWheel ? list.map((p) => p.material === 'black' ? { ...p, material: 'rim' } : p) : list, spin);
    direction.add(spin);
    group.add(direction);
    return { direction, spin };
  });

  // ground shadow, headlight beam and tail light glow
  const ground = new THREE.Group();
  group.add(ground);
  const onGround = (color: number, x: number, l: number, f: number, opacity: number, additive: boolean) => {
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(l, f).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({
      map: glow, color: color, transparent: true, opacity, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending }));
    plane.position.set(x, 0.45, 0);
    ground.add(plane);
  };
  onGround(0x000000, 0, 56, 32, 0.85, false);
  onGround(0xff2a18, -28, 40, 30, 0.16, true);
  onGround(color, 0, 62, 40, detailed ? 0.5 : 0.28, true); // neon under the car
  if (!detailed) onGround(0xe8f0ff, 62, 110, 46, 0.4, true); // your headlight is a real light

  // nitro flame, one at each exhaust
  const flames = [-3.2, 3.2].map((z) => {
    const flame = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glow, color: 0x3f8fe0, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    flame.position.set(-16.5, 3.4, z);
    flame.visible = false;
    group.add(flame);
    return flame;
  });

  let previous = 0, steering = 0, speedBefore = 0, pitch = 0;
  return {
    group, damage,
    move(x, z, snapshot, steps) {
      group.position.set(x, heightAt(z), z);
      // the ground only climbs from north to south: tilting along that line is right for any direction
      group.rotation.set(-slopeAt(z, Math.PI / 2), -snapshot.angle, 0);
      ground.position.y = Math.max(0, SEA_LEVEL + 0.2 - heightAt(z)); // in the sea, the light falls on the water
      const smooth = 1 - Math.pow(0.82, steps);
      const curve = Math.atan2(Math.sin(snapshot.angle - previous), Math.cos(snapshot.angle - previous)) / Math.max(steps, 0.2);
      previous = snapshot.angle;
      // while drifting, the front wheels point where the car is going
      const bend = snapshot.drifting ? snapshot.slip : curve * 9;
      steering += (THREE.MathUtils.clamp(-bend, -0.6, 0.6) - steering) * smooth;
      const pull = THREE.MathUtils.clamp((snapshot.speed - speedBefore) / Math.max(steps, 0.2), -0.25, 0.25);
      speedBefore = snapshot.speed;
      pitch += (pull - pitch) * smooth * 0.5;
      body.rotation.x = -THREE.MathUtils.clamp(curve * snapshot.speed, -0.4, 0.4) * 0.16; // leans in the bends
      body.rotation.z = pitch * 0.16; // lifts the nose when accelerating, lowers it when braking
      wheels.forEach((r, i) => {
        r.spin.rotation.z -= (snapshot.speed * steps) / (wheelParts[0].center.y * SIZE);
        if (i < 2) r.direction.rotation.y = steering;
      });
      for (const flame of flames) {
        flame.visible = snapshot.nitroOn;
        flame.scale.setScalar(7 + Math.random() * 5);
      }
    },
  };
}

/**
 * A whole car as one part per material, to be drawn many times over. It stays in metres, because
 * the paint finds windows and lights by position: whoever places it multiplies by SIZE.
 */
export function simpleCar(models: Models, design: Design, lit: boolean): { parts: Part[]; skin: THREE.Material } {
  const { body, wheels, scale, coat } = carBody(models, 'low', design);
  const parts = body.map((p) => ({ material: p.material, shape: p.shape.clone() }));
  for (const { center, parts: ofWheel } of wheels) {
    for (const p of ofWheel) parts.push({ material: p.material, shape: p.shape.clone().scale(scale, scale, scale).translate(center.x, center.y, center.z) });
  }
  const merged = mergeParts(parts, (g) => {
    const created = g.index ? g.toNonIndexed() : g;
    if (!created.attributes['uv']) created.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(created.attributes['position'].count * 2), 2));
    return created;
  });
  return { parts: merged, skin: coat(0xffffff, lit) };
}

const NEAR = 1700, PER_MODEL = 16;

/**
 * Parked cars. There are hundreds of spots, but only the closest ones are drawn:
 * the returned function picks which, according to where the camera is.
 */
export function parkCars(scene: THREE.Scene, models: Models, parkingSpots: ParkingSpot[]): (x: number, z: number) => void {
  const bodywork = new THREE.MeshStandardMaterial({ roughness: 0.4, metalness: 0.5 });
  const unlit = new THREE.MeshStandardMaterial({ color: 0x3a1210, roughness: 0.3 });
  const groups = [3, 6, 8].map((which, phase) => {
    const { parts, skin } = simpleCar(models, GARAGE[which], false);
    const meshes = parts.map(({ material, shape }) => {
      const mat = material === 'skin' ? skin : material === 'paintwork' ? bodywork
        : material === 'headlight' || material === 'brakeLight' ? unlit : models.materials[material];
      const mesh = new THREE.InstancedMesh(shape, mat, PER_MODEL);
      mesh.frustumCulled = false; // these are already just the closest ones
      if (mat === skin || mat === bodywork) mesh.setColorAt(0, new THREE.Color());
      scene.add(mesh);
      return mesh;
    });
    return { meshes, own: parkingSpots.filter((_, i) => i % 3 === phase) };
  });

  const spot = new THREE.Matrix4(), color = new THREE.Color(), metres = new THREE.Vector3(SIZE, SIZE, SIZE);
  let lastX = Infinity, lastZ = Infinity;
  return (x, z) => {
    if (Math.hypot(x - lastX, z - lastZ) < 80) return;
    lastX = x;
    lastZ = z;
    for (const { meshes, own } of groups) {
      const near = own.map((v) => ({ v, d: Math.hypot(v.x - x, v.z - z) })).filter((p) => p.d < NEAR)
        .sort((a, b) => a.d - b.d).slice(0, PER_MODEL);
      for (const mesh of meshes) {
        mesh.count = near.length;
        near.forEach(({ v }, i) => {
          mesh.setMatrixAt(i, spot.makeRotationY(v.spin).scale(metres).setPosition(v.x, 0, v.z));
          if (mesh.instanceColor) mesh.setColorAt(i, color.setHex(v.color));
        });
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      }
    }
  };
}
