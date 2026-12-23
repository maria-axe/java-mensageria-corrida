import * as THREE from 'three';
import { heightAt } from './elevation';
import { Models, SIZE, simpleCar } from './car';
import { Damage, bendEach } from './damage';
import { softSpot } from './effects';
import { BUS_COLORS, Decal, EVERYDAY, bus, policeDecals, policeGear, taxiDecals } from './fleet';
import { Design, GARAGE } from './garage';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { ParkingSpot } from './streets';

/** A vehicle of the traffic, as the server sends it. "blink": -1 left, 1 right, 2 both. */
export interface Passing {
  number: number; kind: 'CAR' | 'TAXI' | 'POLICE' | 'BUS';
  x: number; y: number; angle: number; speed: number; braking: boolean; blink: number; honking: boolean;
}

const METRES = new THREE.Vector3(SIZE, SIZE, SIZE); // models are in metres, the world is not
const MOST = 90;      // of each model, at the same time
const SIGHT = 1700;
const CIVIL = [EVERYDAY.sedan, EVERYDAY.hatch, GARAGE[3], GARAGE[5]];
const PAINTS = [0xb9bcc2, 0x15171b, 0xe4e5e7, 0x5a5f68, 0x8c1a1a, 0x1d3a6b, 0x9b8f7c, 0xd8d9dc, 0x2a4a3c, 0x33363c];

/** Draws every vehicle of the same model in one go. Only what is in front of the camera is sent. */
class Model {
  private readonly meshes: THREE.InstancedMesh[] = [];
  private count = 0;
  private readonly where = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4);
  private readonly depth = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4);

  constructor(private readonly scene: THREE.Scene) {}

  /** The same as "add", but this part can be dented. */
  body(shape: THREE.BufferGeometry, material: THREE.Material | THREE.Material[], painted = false, lamp = false): this {
    const own = shape.clone().setAttribute('dentWhere', this.where).setAttribute('dentDepth', this.depth);
    return this.add(own, Array.isArray(material) ? material.map((m) => bendEach(m)) : bendEach(material, lamp), painted);
  }

  add(shape: THREE.BufferGeometry, material: THREE.Material | THREE.Material[], painted = false): this {
    const mesh = new THREE.InstancedMesh(shape, material, MOST);
    mesh.frustumCulled = false;
    if (painted) mesh.setColorAt(0, new THREE.Color());
    this.scene.add(mesh);
    this.meshes.push(mesh);
    return this;
  }

  decals(list: Decal[]): this {
    for (const { shape, map, glow } of list) {
      this.add(shape, new THREE.MeshStandardMaterial({ map, roughness: 0.4, metalness: 0.1,
        emissiveMap: glow ? map : null, emissive: glow ? 0xffffff : 0, emissiveIntensity: glow ?? 0 }));
    }
    return this;
  }

  begin(): void { this.count = 0; }

  put(where: THREE.Matrix4, color: THREE.Color, damage?: Damage): void {
    if (this.count >= MOST) return;
    const at = damage?.where[0], push = damage?.push[0];
    this.where.setXYZW(this.count, at?.x ?? 0, at?.y ?? 0, at?.z ?? 0, at?.w ?? 1);
    this.depth.setXYZW(this.count, push?.x ?? 0, push?.y ?? 0, push?.z ?? 0, push?.w ?? 0);
    for (const mesh of this.meshes) {
      mesh.setMatrixAt(this.count, where);
      if (mesh.instanceColor) mesh.setColorAt(this.count, color);
    }
    this.count++;
  }

  end(): void {
    this.where.needsUpdate = this.depth.needsUpdate = true;
    for (const mesh of this.meshes) {
      mesh.count = this.count;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }
}

interface Spot { x: number; z: number; angle: number }

/** The traffic and the police of the open city. */
export class Traffic {
  private readonly models: Model[] = [];
  private readonly civil: Model[];
  private readonly taxi: Model;
  private readonly police: Model;
  private readonly bus: Model;
  private readonly shadow: Model;
  private readonly beam: Model;     // headlights on the ground
  private readonly tail: Model;     // red light behind
  private readonly lamp: Model;     // indicators and the police light bar
  private readonly halo: Model;     // the glare around the light bar
  private readonly spill: Model;    // blue and red on the ground
  private readonly flash = new THREE.PointLight(0x2050ff, 0, 520, 1.2); // the closest police car lights the walls
  private readonly place = new THREE.Matrix4();
  private readonly color = new THREE.Color();
  private readonly offset = new THREE.Matrix4();
  private readonly size = new THREE.Vector3();
  private readonly damages = new Map<number, Damage>();

  constructor(private readonly scene: THREE.Scene, private readonly parts: Models, private readonly patrols: ParkingSpot[]) {
    const make = () => { const m = new Model(scene); this.models.push(m); return m; };
    const car = (design: Design, gear: { material: string; shape: THREE.BufferGeometry }[] = []) => {
      const model = make(), { parts: list, skin } = simpleCar(parts, design, true);
      const paint = new THREE.MeshStandardMaterial({ roughness: 0.4, metalness: 0.4 });
      for (const { material, shape } of list) {
        if (material === 'skin' || material === 'paintwork') model.body(shape, material === 'skin' ? skin : paint, true);
        else model.body(shape, parts.materials[material], false, material === 'headlight' || material === 'brakeLight');
      }
      for (const { material, shape } of gear) model.add(shape, parts.materials[material]);
      return model;
    };
    this.civil = CIVIL.map((design) => car(design));
    this.taxi = car(EVERYDAY.taxi).decals(taxiDecals());
    const gear = new Map<string, THREE.BufferGeometry[]>();
    for (const { material, shape } of policeGear()) gear.set(material, [...(gear.get(material) ?? []), shape]);
    this.police = car(EVERYDAY.police, [...gear].map(([material, shapes]) => ({ material, shape: mergeGeometries(shapes) }))).decals(policeDecals());

    const big = bus();
    this.bus = make().body(big.shape, big.materials, true);
    for (const { material, shape } of big.wheels) {
      const four = [[3.1, 1], [-2.6, 1], [3.1, -1], [-2.6, -1]].map(([x, side]) =>
        shape.clone().rotateY(side > 0 ? 0 : Math.PI).translate(x, 0.48, side * 1.17));
      this.bus.add(mergeGeometries(four), parts.materials[material]);
    }

    const map = softSpot();
    const flat = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const glow = { map, transparent: true, depthWrite: false };
    const additive = { ...glow, blending: THREE.AdditiveBlending };
    this.shadow = make().add(flat, new THREE.MeshBasicMaterial({ ...glow, color: 0x000000, opacity: 0.85 }));
    this.beam = make().add(flat, new THREE.MeshBasicMaterial({ ...additive, color: 0xe8f0ff, opacity: 0.4 }));
    this.tail = make().add(flat, new THREE.MeshBasicMaterial({ ...additive, opacity: 1 }), true);
    this.spill = make().add(flat, new THREE.MeshBasicMaterial({ ...additive, opacity: 1 }), true);
    this.lamp = make().add(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial(), true);
    this.halo = make().add(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ ...additive, fog: false }), true);
    scene.add(this.flash);
    this.draw([], 0, 0, 0, 0, 0);
  }

  /** You crashed at (x, z): if there was a vehicle there, it is dented too. */
  hit(list: (Passing & { z: number })[], x: number, z: number, force: number): void {
    let nearest: (Passing & { z: number }) | undefined, best = 1;
    for (const v of list) {
      const c = Math.cos(v.angle), s = Math.sin(v.angle), dx = x - v.x, dz = z - v.z;
      const far = Math.hypot((dx * c + dz * s) / (v.kind === 'BUS' ? 58 : 34), (dz * c - dx * s) / 26);
      if (far < best) [nearest, best] = [v, far];
    }
    if (!nearest) return;
    const { number, kind, angle } = nearest, bus = kind === 'BUS';
    if (!this.damages.has(number)) this.damages.set(number, new Damage(bus ? 10 : 4.6, bus ? 2.6 : 1.85, 1));
    this.damages.get(number)!.hit(Math.atan2(z - nearest.z, x - nearest.x) - angle, force);
  }

  repair(): void { this.damages.clear(); }

  /** (x, z) is where the camera looks from and "heading" where it looks to. */
  draw(list: (Passing & { z: number })[], x: number, z: number, fx: number, fz: number, timeMs: number): void {
    for (const m of this.models) m.begin();
    const seen = (px: number, pz: number) => {
      const ahead = (px - x) * fx + (pz - z) * fz, distant = Math.hypot(px - x, pz - z);
      return distant < SIGHT && (ahead > -60 || distant < 120);
    };
    const facing = Math.atan2(-fx, -fz);
    let closest = SIGHT, patrol: { x: number; z: number; number: number } | undefined;
    const guard = (px: number, pz: number, angle: number, number: number) => {
      const distant = Math.hypot(px - x, pz - z);
      if (distant < closest) { closest = distant; patrol = { x: px, z: pz, number }; }
      if (seen(px, pz)) this.lightBar(px, pz, angle, facing, timeMs, number);
    };

    for (const v of list) {
      if (v.kind === 'POLICE') guard(v.x, v.z, v.angle, v.number);
      if (!seen(v.x, v.z)) continue;
      const which = [0, 1, 0, 1, 0, 1, 2, 0, 1, 3][v.number % 10];
      const model = v.kind === 'POLICE' ? this.police : v.kind === 'TAXI' ? this.taxi : v.kind === 'BUS' ? this.bus : this.civil[which];
      this.color.setHex(v.kind === 'POLICE' ? EVERYDAY.police.color : v.kind === 'TAXI' ? EVERYDAY.taxi.color
        : v.kind === 'BUS' ? BUS_COLORS[v.number % BUS_COLORS.length] : PAINTS[(v.number * 7) % PAINTS.length]);
      this.place.makeRotationY(-v.angle).scale(METRES).setPosition(v.x, heightAt(v.z), v.z);
      model.put(this.place, this.color, this.damages.get(v.number));
      const half = v.kind === 'BUS' ? 40 : v.kind === 'CAR' ? CIVIL[which].shape!.length * SIZE / 2 : 18.4, wide = v.kind === 'BUS' ? 11 : 7.6;
      this.pool(this.shadow, v, 0, 0, half * 3.1, wide * 4.2);
      this.pool(this.beam, v, half + 48, 0, 112, 50);
      this.pool(this.tail, v, -half - 12, 0, v.braking ? 62 : 38, 40, v.braking ? 0x9a1408 : 0x2c0603);
      if (v.braking) for (const side of [-1, 1]) this.bulb(v, -half + 0.9, 6.7, side * (wide - 1.9), 0.8, 0.8, 1.9, 0xff1505, 3);
      if (v.blink && timeMs % 700 < 380) {
        for (const side of v.blink === 2 ? [-1, 1] : [v.blink]) {
          for (const end of [half - 3, -half + 1.4]) this.bulb(v, end, 5.6, side * (wide - 1.5), 0.9, 0.7, 0.9, 0xff7a08, 3);
        }
      }
    }
    for (const p of this.patrols) {
      const angle = -p.spin;
      guard(p.x, p.z, angle, Math.round(p.x));
      if (!seen(p.x, p.z)) continue;
      this.police.put(this.place.makeRotationY(p.spin).scale(METRES).setPosition(p.x, 0, p.z), this.color.setHex(EVERYDAY.police.color));
      this.pool(this.shadow, { ...p, angle }, 0, 0, 56, 32);
    }
    if (patrol) {
      const beat = this.beat(timeMs, patrol.number);
      this.flash.position.set(patrol.x, 22, patrol.z);
      this.flash.color.setHex(beat.red ? 0xff2010 : 0x2050ff);
      this.flash.intensity = beat.red || beat.blue ? 200 * Math.max(0, 1 - closest / 900) : 0;
    } else this.flash.intensity = 0;
    for (const m of this.models) m.end();
  }

  /** Two quick red flashes, then two blue ones. Each car has its own moment. */
  private beat(timeMs: number, number: number): { red: boolean; blue: boolean } {
    const t = Math.floor(timeMs / 85 + number * 3) % 10;
    return { red: t === 0 || t === 2, blue: t === 5 || t === 7 };
  }

  private lightBar(x: number, z: number, angle: number, facing: number, timeMs: number, number: number): void {
    const v = { x, z, angle }, { red, blue } = this.beat(timeMs, number);
    for (const [side, on, color] of [[-1, red, 0xff1a10], [1, blue, 0x1a4bff]] as const) {
      this.bulb(v, -0.8, 12.4, side * 2.8, 2, 0.9, 3.6, color, on ? 7 : 0.25);
      if (!on) continue;
      this.pool(this.spill, v, 0, side * 26, 150, 120, color, 0.32);
      this.offset.makeRotationY(facing).scale(new THREE.Vector3(34, 26, 1))
        .setPosition(x - Math.sin(angle) * side * 2.8, 13, z + Math.cos(angle) * side * 2.8);
      this.halo.put(this.offset, this.color.setHex(color));
    }
  }

  /** A stain of light (or shadow) on the ground, "ahead" and "side" from the vehicle's centre. */
  private pool(model: Model, v: Spot, ahead: number, side: number, long: number, wide: number, color = 0, strength = 1): void {
    this.attach(model, v, ahead, 0.45, side, this.size.set(long, 1, wide), color, strength);
  }

  /** A small lit box on the bodywork. */
  private bulb(v: Spot, ahead: number, y: number, side: number, long: number, high: number, wide: number, color: number, strength: number): void {
    this.attach(this.lamp, v, ahead, y, side, this.size.set(long, high, wide), color, strength);
  }

  private attach(model: Model, v: Spot, ahead: number, y: number, side: number, size: THREE.Vector3, color: number, strength: number): void {
    const c = Math.cos(v.angle), s = Math.sin(v.angle);
    this.place.makeRotationY(-v.angle).scale(size).setPosition(v.x + c * ahead - s * side, y + heightAt(v.z), v.z + s * ahead + c * side);
    model.put(this.place, this.color.setHex(color).multiplyScalar(strength));
  }
}
