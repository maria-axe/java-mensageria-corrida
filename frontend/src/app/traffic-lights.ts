import * as THREE from 'three';
import { Piece, repeatPieces } from './shapes';

/** A street arriving at a crossing, heading (dx, dz). "across" = the street it meets is an avenue. */
export interface Corner { crossing: number; x: number; z: number; dx: number; dz: number; avenue: boolean; across: boolean }

const RED = 0xff0602, YELLOW = 0xffa012, GREEN = 0x18ff7a;

/** The traffic lights. The server decides the colors: the same ones its vehicles obey. */
export class TrafficLights {
  private readonly lamps: THREE.InstancedMesh;
  private readonly owners: { corner: Corner; color: number; position: 0 | 1 | 2 }[] = [];
  private shown = '';

  constructor(scene: THREE.Scene, corners: Corner[], beach: number) {
    const poles: Piece[] = [], arms: Piece[] = [], boxes: Piece[] = [];
    const places: THREE.Matrix4[] = [];
    for (const corner of corners) {
      const { x, z, dx, dz, avenue, across } = corner;
      const ahead = across ? 130 : 98; // on the far side of the crossing
      let side = avenue ? 160 : 100;
      const at = (lateral: number, forward = ahead) => ({ x: x + dx * forward - dz * lateral, z: z + dz * forward + dx * lateral });
      if (at(side).z > beach) side = -side; // on the shore, the posts stand on the city side
      const inwards = -Math.sign(side), heading = Math.atan2(dz, dx), reach = avenue ? 126 : 62;
      poles.push({ ...at(side), y: 29 });
      arms.push({ ...at(side + inwards * reach / 2), y: 57, spin: -heading - Math.PI / 2, scale: new THREE.Vector3(reach, 1, 1) });
      for (const l of avenue ? [76, 122] : [60]) {
        boxes.push({ ...at(side + inwards * l), y: 52, spin: -heading });
        ([RED, YELLOW, GREEN] as const).forEach((color, k) => {
          const p = at(side + inwards * l, ahead - 1.7);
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
