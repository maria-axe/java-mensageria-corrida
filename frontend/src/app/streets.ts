import * as THREE from 'three';
import { softSpot } from './effects';
import { Piece, distance, photo, repeatPieces, seededRandom, texture } from './shapes';
import { groundLight } from './lights';

// The district's streets: a grid of which the race uses a piece.
// Where a side street meets the route there are barricades, a crosswalk and traffic lights.

const WIDTH = 110; // of a side street
export const CURB = 54; // where lampposts and bollards stand, from the asphalt

interface Street { vertical: boolean; at: number; from: number; until: number }
export interface ParkingSpot { x: number; z: number; spin: number; color: number }

export class Streets {
  readonly parkingSpots: ParkingSpot[] = [];
  private readonly streets: Street[];
  private readonly crossings: { x: number; z: number; heading: number }[] = [];

  constructor(private readonly points: THREE.Vector2[], private readonly half: number, private readonly beach: number,
              width: number, height: number) {
    const x = (v: number) => v - width / 2, z = (v: number) => v - height / 2;
    const shore = z(2200);
    this.streets = [
      ...[-1100, -400, 300, 1000, 1700, 2350, 3000, 3800, 4500, 5200].map((v) => ({ vertical: true, at: x(v), from: z(-1500), until: shore })),
      ...[-1125, -650, -175, 300, 775, 1250, 1725, 2200].map((v) => ({ vertical: false, at: z(v), from: x(-1900), until: x(6000) })),
    ];
  }

  /** Does a rectangle aligned with the streets fit here without invading any of them? */
  isFree(x: number, z: number, halfWidth: number, halfDepth: number): boolean {
    return this.streets.every((r) => r.vertical
      ? Math.abs(x - r.at) > WIDTH / 2 + 22 + halfWidth || z - halfDepth > r.until || z + halfDepth < r.from
      : Math.abs(z - r.at) > WIDTH / 2 + 22 + halfDepth);
  }

  onSideStreet(x: number, z: number, slack = 0): boolean {
    return this.streets.some((r) => Math.abs((r.vertical ? x : z) - r.at) < WIDTH / 2 + slack);
  }

  build(scene: THREE.Scene): (timeMs: number) => void {
    const barricades: Piece[] = [], stripes: Piece[] = [], yellowLines: Piece[] = [], patrolCars: Piece[] = [];
    let n = 0;
    for (const r of this.streets) {
      const mat = photo('asphalt', 0xffffff, r.vertical ? 1 : (r.until - r.from) / 160, r.vertical ? (r.until - r.from) / 160 : 1, 1);
      mat.color.setScalar(2.2);
      mat.roughness = 0.55;
      mat.envMapIntensity = 0.3;
      const length = r.until - r.from, middle = (r.from + r.until) / 2;
      const ground = new THREE.Mesh(new THREE.PlaneGeometry(r.vertical ? WIDTH : length, r.vertical ? length : WIDTH,
        r.vertical ? 1 : 40, r.vertical ? 40 : 1).rotateX(-Math.PI / 2), mat);
      ground.position.set(r.vertical ? r.at : middle, -0.35 + (r.vertical ? 0.06 : 0), r.vertical ? middle : r.at);
      ground.receiveShadow = true;
      scene.add(ground);
      groundLight.apply(ground);

      // walks along the street: each time it enters or leaves the route, closes it with barricades
      const at = (s: number) => r.vertical ? new THREE.Vector2(r.at, s) : new THREE.Vector2(s, r.at);
      const spin = r.vertical ? Math.PI / 2 : 0;
      const limit = this.half + CURB;
      let inside = distance(at(r.from), this.points) < limit;
      for (let s = r.from + 6; s <= r.until; s += 6) {
        n++;
        const p = at(s), distant = distance(p, this.points);
        if (distant < limit !== inside) {
          inside = !inside;
          const outward = inside ? -1 : 1;
          this.close(p, r.vertical, spin, outward, barricades, stripes);
          if (seededRandom(n) < 0.35) patrolCars.push({ x: at(s + outward * 26).x, y: 0, z: at(s + outward * 26).y, spin: spin + Math.PI / 2 });
        }
        if (distant > limit + 40 && Math.round((s - r.from) / 6) % 5 === 0) {
          yellowLines.push({ x: p.x, y: -0.15, z: p.y, spin, scale: new THREE.Vector3(16, 1, 1.6) });
          if (distant < 900 && seededRandom(n) < 0.42 && !this.crosses(p, r)) {
            const side = seededRandom(n + 0.5) < 0.5 ? -40 : 40;
            this.parkingSpots.push({ x: p.x + (r.vertical ? side : 0), z: p.y + (r.vertical ? 0 : side),
              spin: spin + (side > 0 ? Math.PI : 0), color: [0x8d9096, 0x1c1e22, 0xb8b2a6, 0x5d1f1f, 0x26384f, 0xc9ccd0][n % 6] });
          }
        }
        if (distant > limit && distant < 1200 && Math.round((s - r.from) / 6) % 26 === 0) groundLight.paint(p.x, p.y, 130, 0xffb060, 0.5);
      }
    }
    this.paintRoute(stripes, yellowLines);

    const coat = new THREE.MeshStandardMaterial({ color: 0xc9c9c4, roughness: 0.7, envMapIntensity: 0.3 });
    const plane = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    repeatPieces(scene, plane, coat, stripes);
    repeatPieces(scene, plane, new THREE.MeshStandardMaterial({ color: 0xd69a1c, roughness: 0.7, envMapIntensity: 0.3 }), yellowLines);
    const barricadeStripes = texture(64, 32, (c) => {
      c.fillStyle = '#e9e6df';
      c.fillRect(0, 0, 64, 32);
      c.fillStyle = '#e2571b';
      for (let x = -32; x < 64; x += 32) {
        c.beginPath();
        c.moveTo(x, 32); c.lineTo(x + 16, 32); c.lineTo(x + 32, 0); c.lineTo(x + 16, 0);
        c.fill();
      }
    });
    repeatPieces(scene, new THREE.BoxGeometry(16, 5, 2), new THREE.MeshStandardMaterial({
      map: barricadeStripes, emissiveMap: barricadeStripes, emissive: 0xffffff, emissiveIntensity: 0.35, roughness: 0.6 }), barricades);
    const indicator = new THREE.MeshBasicMaterial();
    repeatPieces(scene, new THREE.BoxGeometry(1.6, 1.6, 1.6), indicator, barricades.map((c) => ({ ...c, y: 11 })));

    this.trafficLights(scene);
    this.roadSigns(scene);
    const lightBar = this.patrolCars(scene, patrolCars);
    return (timeMs) => {
      indicator.color.setHex(0xff9a1c).multiplyScalar(timeMs % 900 < 450 ? 3.5 : 0.25);
      lightBar(timeMs);
    };
  }

  private crosses(p: THREE.Vector2, thisOne: Street): boolean {
    return this.streets.some((r) => r !== thisOne && r.vertical !== thisOne.vertical
      && Math.abs((r.vertical ? p.x : p.y) - r.at) < WIDTH / 2 + 34);
  }

  /** Barricades across the side street and the crosswalk right before them. */
  private close(p: THREE.Vector2, vertical: boolean, spin: number, outward: number, barricades: Piece[], stripes: Piece[]): void {
    for (let a = -WIDTH / 2 + 10; a <= WIDTH / 2 - 8; a += 18) {
      barricades.push({ x: p.x + (vertical ? a : 0), y: 7, z: p.y + (vertical ? 0 : a), spin: spin + Math.PI / 2 });
    }
    for (let a = -WIDTH / 2 + 8; a < WIDTH / 2; a += 11) {
      const d = -26 * outward;
      stripes.push({ x: p.x + (vertical ? a : d), y: -0.1, z: p.y + (vertical ? d : a), spin, scale: new THREE.Vector3(26, 1, 5.5) });
    }
  }

  /** Route markings: double yellow in the middle, dashed white between lanes. */
  private paintRoute(stripes: Piece[], yellowLines: Piece[]): void {
    this.points.forEach((p, i) => {
      const stretch = this.points[(i + 1) % this.points.length].clone().sub(p);
      const length = stretch.length(), heading = Math.atan2(stretch.y, stretch.x);
      const c = Math.cos(heading), s = Math.sin(heading);
      if (length > 200) { // only the straights have real crossings
        const horizontal = Math.abs(c) > 0.5;
        for (const r of this.streets) {
          if (r.vertical !== horizontal) continue;
          const d = horizontal ? (r.at - p.x) * c : (r.at - p.y) * s;
          if (d > 90 && d < length - 90) this.crossings.push({ x: p.x + c * d, z: p.y + s * d, heading });
        }
      }
      const steps = Math.max(1, Math.round(length / 14));
      for (let k = 0; k < steps; k++) {
        const d = ((k + 0.5) / steps) * length, x = p.x + c * d, z = p.y + s * d;
        if (this.crossings.some((q) => Math.hypot(q.x - x, q.z - z) < WIDTH / 2 + 40)) continue;
        for (const side of [-1.8, 1.8]) {
          yellowLines.push({ x: x - s * side, y: 0.12, z: z + c * side, spin: -heading, scale: new THREE.Vector3(length / steps + 0.4, 1, 1.5) });
        }
        if (length > 200 && k % 4 < 2) {
          for (const side of [-40, 40]) stripes.push({ x: x - s * side, y: 0.12, z: z + c * side, spin: -heading, scale: new THREE.Vector3(14, 1, 1.5) });
        }
      }
    });
    for (const q of this.crossings) {
      const c = Math.cos(q.heading), s = Math.sin(q.heading);
      for (const d of [-(WIDTH / 2 + 22), WIDTH / 2 + 22]) {
        for (let a = -this.half + 8; a < this.half; a += 11) {
          stripes.push({ x: q.x + c * d - s * a, y: 0.13, z: q.z + s * d + c * a, spin: -q.heading, scale: new THREE.Vector3(26, 1, 5.5) });
        }
      }
      const d = -(WIDTH / 2 + 42); // stop line
      stripes.push({ x: q.x + c * d, y: 0.13, z: q.z + s * d, spin: -q.heading, scale: new THREE.Vector3(3, 1, this.half * 2 - 6) });
    }
  }

  private trafficLights(scene: THREE.Scene): void {
    const lampposts: Piece[] = [], arms: Piece[] = [], boxes: Piece[] = [], litLamps: Piece[] = [];
    for (const [i, q] of this.crossings.entries()) {
      const c = Math.cos(q.heading), s = Math.sin(q.heading), d = WIDTH / 2 + 6;
      const at = (side: number) => ({ x: q.x + c * d - s * side, z: q.z + s * d + c * side });
      const side = this.half + CURB - 4;
      if (at(side).z > this.beach) continue;
      lampposts.push({ ...at(side), y: 29 });
      arms.push({ ...at(side - 45), y: 57, spin: -q.heading - Math.PI / 2, scale: new THREE.Vector3(90, 1, 1) });
      const isOpen = i % 3 !== 0;
      for (const l of [side - 86, side - 50]) {
        boxes.push({ ...at(l), y: 52, spin: -q.heading });
        const p = at(l);
        litLamps.push({ x: p.x - c * 2.2, y: isOpen ? 47.5 : 56.5, z: p.z - s * 2.2, color: isOpen ? 0x18ff7a : 0xff2414 });
      }
    }
    const iron = new THREE.MeshStandardMaterial({ color: 0x3a3e44, roughness: 0.5, metalness: 0.6 });
    repeatPieces(scene, new THREE.CylinderGeometry(1, 1.4, 58, 8), iron, lampposts);
    repeatPieces(scene, new THREE.BoxGeometry(1, 1.3, 1.3), iron, arms);
    repeatPieces(scene, new THREE.BoxGeometry(3, 15, 6), new THREE.MeshStandardMaterial({ color: 0x0c0d0f, roughness: 0.6 }), boxes);
    const lamp = new THREE.MeshBasicMaterial();
    lamp.color.setScalar(4);
    repeatPieces(scene, new THREE.SphereGeometry(1.9, 12, 10), lamp, litLamps);
  }

  /** Hanging green signs, in the middle of the blocks. */
  private roadSigns(scene: THREE.Scene): void {
    const texts = [['Centro', 'Lagoa'], ['Beach', 'Lookout'], ['Tunnel', 'Centro'], ['Shore', 'Port'], ['Lookout', 'Lagoa'], ['Beach', 'Centro']];
    let which = 0;
    this.points.forEach((p, i) => {
      const stretch = this.points[(i + 1) % this.points.length].clone().sub(p);
      if (stretch.length() < 480 || which >= texts.length) return;
      const heading = Math.atan2(stretch.y, stretch.x), c = Math.cos(heading), s = Math.sin(heading);
      const d = stretch.length() * 0.5 + 175, x = p.x + c * d, z = p.y + s * d;
      const [front, side] = texts[which++];
      const map = texture(1024, 200, (k) => {
        k.fillStyle = '#0c5a34';
        k.fillRect(0, 0, 1024, 200);
        k.strokeStyle = k.fillStyle = '#f2f5f0';
        k.lineWidth = 7;
        k.strokeRect(12, 12, 488, 176);
        k.strokeRect(524, 12, 488, 176);
        k.font = 'bold 82px sans-serif';
        k.textBaseline = 'middle';
        k.fillText('↑ ' + front, 40, 104);
        k.fillText(side + ' →', 556, 104);
      });
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(136, 26.5), new THREE.MeshStandardMaterial({
        map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: 0.5, roughness: 0.6 }));
      const group = new THREE.Group();
      sign.position.set(0, 88, 1);
      const iron = new THREE.MeshStandardMaterial({ color: 0x5a6067, roughness: 0.5, metalness: 0.6 });
      const width = (this.half + CURB) * 2;
      const beam = new THREE.Mesh(new THREE.BoxGeometry(width, 4, 3), iron);
      beam.position.set(0, 88, -2);
      group.add(sign, beam);
      for (const l of [-1, 1]) {
        const lamppost = new THREE.Mesh(new THREE.CylinderGeometry(2, 2.6, 92, 10), iron);
        lamppost.position.set((l * width) / 2, 45, -2);
        group.add(lamppost);
      }
      group.position.set(x, 0, z);
      group.rotation.y = Math.atan2(-c, -s); // facing oncoming traffic
      scene.add(group);
    });
  }

  /** Cars parked across, behind some barricades, with blue and red lights flashing. */
  private patrolCars(scene: THREE.Scene, patrolCars: Piece[]): (timeMs: number) => void {
    const blot = softSpot();
    const lights = [0xff1a10, 0x1a4bff].map((color, i) => {
      const material = new THREE.SpriteMaterial({ map: blot, color: color, blending: THREE.AdditiveBlending, depthWrite: false });
      for (const v of patrolCars) {
        const s = new THREE.Sprite(material);
        const side = i ? 4 : -4;
        s.position.set(v.x + Math.sin(v.spin!) * side, 12.5, v.z + Math.cos(v.spin!) * side);
        s.scale.setScalar(26);
        scene.add(s);
      }
      return material;
    });
    for (const v of patrolCars) this.parkingSpots.push({ x: v.x, z: v.z, spin: v.spin!, color: 0x20242c });
    return (timeMs) => {
      const beat = Math.floor(timeMs / 90) % 8;
      lights[0].opacity = beat === 0 || beat === 2 ? 1 : 0.04;
      lights[1].opacity = beat === 4 || beat === 6 ? 1 : 0.04;
    };
  }
}
