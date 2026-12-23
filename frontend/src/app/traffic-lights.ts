import * as THREE from 'three';
import { Piece, repeatPieces } from './shapes';
import type { Prop } from './scene';

/** A street arriving at a crossing, heading (dx, dz). */
export interface Corner { crossing: number; x: number; z: number; dx: number; dz: number; avenue: boolean }

const RED = 0xff0602, YELLOW = 0xffa012, GREEN = 0x18ff7a;

/** The traffic lights. The server decides the colors: the same ones its vehicles obey. */
export class TrafficLights {
  private readonly lamps: THREE.InstancedMesh;
  private readonly owners: { corner: Corner; color: number; position: 0 | 1 | 2 }[] = [];
  private shown = '';

  constructor(scene: THREE.Scene, corners: Corner[], posts: (Prop & { z: number })[]) {
    const poles: Piece[] = [], arms: Piece[] = [], boxes: Piece[] = [];
    const places: THREE.Matrix4[] = [];
    for (const corner of corners) {
      const { x, z, dx, dz, avenue } = corner, heading = Math.atan2(dz, dx);
      const post = posts.find((p) => p.size === corner.crossing && Math.cos(p.spin - heading) > 0.9);
      if (!post) continue;
      // from the middle of the crossing to the post: how far ahead and how far to the side
      const ahead = (post.x - x) * dx + (post.z - z) * dz, side = (post.z - z) * dx - (post.x - x) * dz;
      const at = (lateral: number, forward = ahead) => ({ x: x + dx * forward - dz * lateral, z: z + dz * forward + dx * lateral });
      const hand = Math.sign(side), tip = avenue ? 34 : 38; // the arm goes from the post to here
      poles.push({ x: post.x, z: post.z, y: 29 });
      arms.push({ ...at((side + hand * tip) / 2), y: 57, spin: -heading - Math.PI / 2, scale: new THREE.Vector3(Math.abs(side) - tip, 1, 1) });
      for (const l of avenue ? [84, 38] : [40]) {
        boxes.push({ ...at(hand * l), y: 52, spin: -heading });
        ([RED, YELLOW, GREEN] as const).forEach((color, k) => {
          const p = at(hand * l, ahead - 1.7);
          places.push(new THREE.Matrix4().makeRotationY(Math.atan2(-dx, -dz)).setPosition(p.x, 56.5 - k * 4.5, p.z));
          this.owners.push({ corner, color, position: k as 0 | 1 | 2 });
        });
      }
    }
    const iron = new THREE.MeshStandardMaterial({ color: 0x3a3e44, roughness: 0.5, metalness: 0.6 });
    repeatPieces(scene, new THREE.CylinderGeometry(1, 1.4, 58, 8), iron, poles);
    repeatPieces(scene, new THREE.BoxGeometry(1, 1.3, 1.3), iron, arms);
    repeatPieces(scene, new THREE.BoxGeometry(3, 15, 6), new THREE.MeshStandardMaterial({ color: 0x0c0d0f, roughness: 0.6 }), boxes);
    this.lamps = new THREE.InstancedMesh(new THREE.CircleGeometry(1.9, 14), new THREE.MeshBasicMaterial(), places.length);
    places.forEach((m, i) => this.lamps.setMatrixAt(i, m));
    this.show('', 0);
    scene.add(this.lamps);
  }

  /** One digit for each crossing (see Traffic.java). On the route of a race they flash yellow. */
  show(lights: string, timeMs: number): void {
    const flash = timeMs % 1000 < 500, now = lights + flash;
    if (now === this.shown) return;
    this.shown = now;
    const color = new THREE.Color();
    this.owners.forEach(({ corner, color: tone, position }, i) => {
      const digit = lights[corner.crossing] ?? '5', state = Number(digit) - (corner.dx ? 0 : 3); // 0 open, 1 closing
      const lit = digit !== '5' ? position === (state === 0 ? 2 : state === 1 ? 1 : 0) : position === 1 && flash;
      this.lamps.setColorAt(i, color.setHex(tone).multiplyScalar(!lit ? 0.05 : tone === RED ? 2 : 4));
    });
    this.lamps.instanceColor!.needsUpdate = true;
  }
}
