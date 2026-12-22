import * as THREE from 'three';
import type { Measures } from './scene';
import { TrafficLights } from './traffic-lights';
import type { Corner } from './traffic-lights';
import { Piece, distance, photo, repeatPieces, seededRandom, texture } from './shapes';
import { groundLight } from './lights';

// The streets of the open city, as the server sends them. The races use the wider avenues.
// During a race, barricades close every side street that meets the route.

const PARKED = 69; // from the middle of the street to a parked car: half on the sidewalk, out of the way
export const CURB = 54; // where lampposts and bollards stand, from the asphalt

/** "start" and "end" are the part where one can drive; the rest is only seen from afar. */
interface Street { vertical: boolean; at: number; from: number; until: number; start: number; end: number }
export interface ParkingSpot { x: number; z: number; spin: number; color: number }

export class Streets {
  readonly parkingSpots: ParkingSpot[] = [];
  /** Police cars watching a corner. */
  readonly patrols: ParkingSpot[] = [];
  lights!: TrafficLights;
  private readonly streets: Street[];
  private readonly crossings: { x: number; z: number; heading: number }[] = [];

  private readonly width: number;
  private readonly barricades: THREE.Group[] = [];

  constructor(private readonly routes: THREE.Vector2[][], private readonly half: number, private readonly beach: number, m: Measures) {
    this.width = m.streetWidth;
    const x = (v: number) => v - m.width / 2, z = (v: number) => v - m.height / 2;
    const top = z(-1350), left = x(-1900), right = x(6000);
    this.streets = m.streets.map((s) => s.x1 === s.x2
      ? { vertical: true, at: x(s.x1), from: top, until: z(s.y2), start: z(s.y1), end: z(s.y2) }
      : { vertical: false, at: z(s.y1), from: left, until: right, start: x(s.x1), end: x(s.x2) });
    const shore = this.streets[0].until;
    for (const v of [-1100, 5200]) this.streets.push({ vertical: true, at: x(v), from: top, until: shore, start: 0, end: 0 });
  }

  /** Shows only the barricades of one race. */
  close(race: number): void {
    this.barricades.forEach((group, i) => (group.visible = i === race));
  }

  /** Both sides of each side street, away from the avenues and from the corners. */
  lamppostSpots(): { x: number; z: number; spin: number }[] {
    const spots: { x: number; z: number; spin: number }[] = [];
    for (const r of this.streets) {
      let side = 1;
      for (let s = r.start + 120; s < r.end - 60; s += 170) {
        side = -side;
        const d = (this.width / 2 + 13) * side;
        const p = r.vertical ? new THREE.Vector2(r.at + d, s) : new THREE.Vector2(s, r.at + d);
        if (distance(p, this.routes) < this.half + CURB + 20 || this.crosses(p, r)) continue;
        spots.push({ x: p.x, z: p.y, spin: r.vertical ? (side > 0 ? Math.PI : 0) : (side > 0 ? Math.PI / 2 : -Math.PI / 2) });
      }
    }
    return spots;
  }

  /** Does a rectangle aligned with the streets fit here without invading any of them? */
  isFree(x: number, z: number, halfWidth: number, halfDepth: number): boolean {
    return this.streets.every((r) => r.vertical
      ? Math.abs(x - r.at) > this.width / 2 + 22 + halfWidth || z - halfDepth > r.until || z + halfDepth < r.from
      : Math.abs(z - r.at) > this.width / 2 + 22 + halfDepth);
  }

  onSideStreet(x: number, z: number, slack = 0): boolean {
    return this.streets.some((r) => {
      const along = r.vertical ? z : x;
      return Math.abs((r.vertical ? x : z) - r.at) < this.width / 2 + slack && along > r.from - slack && along < r.until + slack;
    });
  }

  build(scene: THREE.Scene): (timeMs: number) => void {
    const barricades: Piece[][] = this.routes.map(() => []), always: Piece[] = [];
    const stripes: Piece[] = [], yellowLines: Piece[] = [], curbs: Piece[] = [];
    let n = 0;
    for (const r of this.streets) {
      const mat = photo('asphalt', 0xffffff, r.vertical ? 1 : (r.until - r.from) / 160, r.vertical ? (r.until - r.from) / 160 : 1, 1);
      mat.color.setScalar(2.2);
      mat.roughness = 0.55;
      mat.envMapIntensity = 0.3;
      const length = r.until - r.from, middle = (r.from + r.until) / 2;
      const ground = new THREE.Mesh(new THREE.PlaneGeometry(r.vertical ? this.width : length, r.vertical ? length : this.width,
        r.vertical ? 1 : 40, r.vertical ? 40 : 1).rotateX(-Math.PI / 2), mat);
      ground.position.set(r.vertical ? r.at : middle, -0.35 + (r.vertical ? 0.06 : 0), r.vertical ? middle : r.at);
      ground.receiveShadow = true;
      scene.add(ground);
      groundLight.apply(ground);

      const at = (s: number) => r.vertical ? new THREE.Vector2(r.at, s) : new THREE.Vector2(s, r.at);
      const spin = r.vertical ? Math.PI / 2 : 0;
      const beside = (s: number, d: number) => ({ x: at(s).x + (r.vertical ? d : 0), z: at(s).y + (r.vertical ? 0 : d) });
      const limit = this.half + CURB;
      // walks along the street: each time it enters or leaves a route, there is a place to close
      this.routes.forEach((route, race) => {
        let inside = distance(at(r.from), [route]) < limit;
        for (let s = r.from + 6; s <= r.until; s += 6) {
          const p = at(s);
          if (distance(p, [route]) < limit === inside) continue;
          inside = !inside;
          const outward = inside ? -1 : 1;
          this.barricade(p, r.vertical, barricades[race]);
          this.crosswalk(p, r.vertical, spin, outward, stripes);
          if (seededRandom(++n) < 0.16) this.patrols.push({ ...beside(s + outward * 45, PARKED), spin, color: 0xffffff });
        }
      });
      if (r.end > r.start) { // the end of the open world
        this.barricade(at(r.start - 150), r.vertical, always);
        if (!r.vertical) this.barricade(at(r.end + 150), r.vertical, always);
      }
      for (let s = r.from; s <= r.until; s += 30) {
        n++;
        const p = at(s), distant = distance(p, this.routes);
        if (distant < limit + 40) continue;
        yellowLines.push({ x: p.x, y: -0.15, z: p.y, spin, scale: new THREE.Vector3(16, 1, 1.6) });
        if (this.crosses(p, r)) continue;
        for (const side of [-1, 1]) curbs.push({ ...beside(s, side * (this.width / 2 + 1.5)), y: 0, spin: -spin, scale: new THREE.Vector3(30.5, 1.2, 3) });
        if (s < r.start - 300 || s > r.end + 300 || seededRandom(n) > 0.3) continue;
        const side = seededRandom(n + 0.5) < 0.5 ? -PARKED : PARKED;
        this.parkingSpots.push({ ...beside(s, side), spin: spin + (side > 0 ? Math.PI : 0),
          color: [0x8d9096, 0x1c1e22, 0xb8b2a6, 0x5d1f1f, 0x26384f, 0xc9ccd0][n % 6] });
      }
    }
    this.paintRoute(stripes, yellowLines);
    this.quietCorners(stripes);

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
    const striped = new THREE.MeshStandardMaterial({
      map: barricadeStripes, emissiveMap: barricadeStripes, emissive: 0xffffff, emissiveIntensity: 0.35, roughness: 0.6 });
    const indicator = new THREE.MeshBasicMaterial();
    const place = (group: THREE.Object3D, pieces: Piece[]) => {
      repeatPieces(group, new THREE.BoxGeometry(16, 5, 2), striped, pieces);
      repeatPieces(group, new THREE.BoxGeometry(1.6, 1.6, 1.6), indicator, pieces.map((c) => ({ ...c, y: 11 })));
    };
    place(scene, always);
    for (const pieces of barricades) {
      const group = new THREE.Group();
      group.visible = false;
      place(group, pieces);
      scene.add(group);
      this.barricades.push(group);
    }
    repeatPieces(scene, new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0x8e8c86, roughness: 0.85 }), curbs);

    this.lights = new TrafficLights(scene, this.corners(), this.beach);
    this.roadSigns(scene);
    return (timeMs) => {
      indicator.color.setHex(0xff9a1c).multiplyScalar(timeMs % 900 < 450 ? 3.5 : 0.25);
    };
  }

  private crosses(p: THREE.Vector2, thisOne: Street): boolean {
    return this.streets.some((r) => r !== thisOne && r.vertical !== thisOne.vertical
      && Math.abs((r.vertical ? p.x : p.y) - r.at) < this.width / 2 + 34);
  }

  private barricade(p: THREE.Vector2, vertical: boolean, pieces: Piece[]): void {
    for (let a = -this.width / 2 + 10; a <= this.width / 2 - 8; a += 18) {
      pieces.push({ x: p.x + (vertical ? a : 0), y: 7, z: p.y + (vertical ? 0 : a), spin: vertical ? 0 : Math.PI / 2 });
    }
  }

  private crosswalk(p: THREE.Vector2, vertical: boolean, spin: number, outward: number, stripes: Piece[]): void {
    for (let a = -this.width / 2 + 8; a < this.width / 2; a += 11) {
      const d = -26 * outward;
      stripes.push({ x: p.x + (vertical ? a : d), y: -0.1, z: p.y + (vertical ? d : a), spin, scale: new THREE.Vector3(26, 1, 5.5) });
    }
  }

  /** Route markings: double yellow in the middle, dashed white between lanes. */
  private paintRoute(stripes: Piece[], yellowLines: Piece[]): void {
    for (const points of this.routes) points.forEach((p, i) => {
      const stretch = points[(i + 1) % points.length].clone().sub(p);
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
        if (this.crossings.some((q) => Math.hypot(q.x - x, q.z - z) < this.width / 2 + 40)) continue;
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
      for (const d of [-(this.width / 2 + 22), this.width / 2 + 22]) {
        for (let a = -this.half + 8; a < this.half; a += 11) {
          stripes.push({ x: q.x + c * d - s * a, y: 0.13, z: q.z + s * d + c * a, spin: -q.heading, scale: new THREE.Vector3(26, 1, 5.5) });
        }
      }
      const d = -(this.width / 2 + 42); // stop line
      stripes.push({ x: q.x + c * d, y: 0.13, z: q.z + s * d, spin: -q.heading, scale: new THREE.Vector3(3, 1, this.half * 2 - 6) });
    }
  }

  /** Every place where a street arrives at a crossing of the open city. */
  private corners(): Corner[] {
    const open = this.streets.filter((r) => r.end > r.start);
    const vertical = open.filter((r) => r.vertical), horizontal = open.filter((r) => !r.vertical);
    const corners: Corner[] = [];
    horizontal.forEach((h, row) => vertical.forEach((v, column) => {
      for (const [dx, dz] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
        const x = v.at - dx * 200, z = h.at - dz * 200; // where the vehicles come from
        if (dx ? x < h.start || x > h.end : z < v.start || z > v.end) continue;
        corners.push({ crossing: row * vertical.length + column, x: v.at, z: h.at, dx, dz,
          avenue: distance({ x, y: z }, this.routes) < 60, across: this.onAvenue(v.at + dz * 200, h.at + dx * 200) || this.onAvenue(v.at - dz * 200, h.at - dx * 200) });
      }
    }));
    return corners;
  }

  private onAvenue(x: number, z: number): boolean {
    return distance({ x, y: z }, this.routes) < 60;
  }

  /** Crosswalks and stop lines where two side streets meet, far from the avenues. */
  private quietCorners(stripes: Piece[]): void {
    for (const c of this.corners()) {
      if (distance({ x: c.x, y: c.z }, this.routes) < this.half + CURB + 130) continue;
      const spin = c.dx ? 0 : Math.PI / 2;
      const put = (back: number, side: number, long: number, wide: number) => stripes.push({
        x: c.x - c.dx * back - c.dz * side, y: -0.1, z: c.z - c.dz * back + c.dx * side, spin, scale: new THREE.Vector3(long, 1, wide) });
      for (let a = -this.width / 2 + 8; a < this.width / 2; a += 11) put(this.width / 2 + 22, a, 26, 5.5);
      put(this.width / 2 + 42, this.width / 4, 3, this.width / 2 - 6);
    }
  }

  /** Hanging green signs, in the middle of the blocks. */
  private roadSigns(scene: THREE.Scene): void {
    const texts = [['Centro', 'Lagoa'], ['Beach', 'Lookout'], ['Tunnel', 'Centro'], ['Shore', 'Port'], ['Lookout', 'Lagoa'], ['Beach', 'Centro']];
    let which = 0;
    for (const points of this.routes) points.forEach((p, i) => {
      const stretch = points[(i + 1) % points.length].clone().sub(p);
      if (stretch.length() < 480) return;
      const heading = Math.atan2(stretch.y, stretch.x), c = Math.cos(heading), s = Math.sin(heading);
      const d = stretch.length() * 0.5 + 175, x = p.x + c * d, z = p.y + s * d;
      const [front, side] = texts[which++ % texts.length];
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
}
