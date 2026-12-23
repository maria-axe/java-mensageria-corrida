import * as THREE from 'three';
import type { Prop } from './scene';
import { Lamppost, groundLight } from './lights';

// Lampposts on the edge of the sidewalks. The server says where they stand and which ones were hit.

const TALL = 76, FALL = 0.75; // height of the post and seconds to reach the ground

export class Lampposts {
  readonly lamps: Lamppost[];
  /** The ones on the ground: they give no light. */
  readonly down = new Set<number>();
  private readonly parts: { mesh: THREE.InstancedMesh; places: THREE.Matrix4[] }[] = [];
  private readonly falling = new Map<number, { index: number; angle: number; time: number }>();
  private readonly index = new Map<number, number>();
  private readonly tint = new THREE.Color();

  constructor(scene: THREE.Scene, private readonly posts: (Prop & { z: number })[]) {
    const iron = new THREE.MeshStandardMaterial({ color: 0x4b5057, roughness: 0.5, metalness: 0.6 });
    const bulb = new THREE.MeshBasicMaterial();
    // each part is placed from the foot of its post, so the whole post can turn around it
    const make = (shape: THREE.BufferGeometry, mat: THREE.Material, place: (p: Prop) => THREE.Matrix4) => {
      const mesh = new THREE.InstancedMesh(shape, mat, posts.length);
      const places = posts.map(place);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.frustumCulled = false; // they are all over the city
      scene.add(mesh);
      this.parts.push({ mesh, places });
    };
    const at = (x: number, y: number, z: number) => new THREE.Matrix4().makeTranslation(x, y, z);
    const turned = (p: Prop) => new THREE.Matrix4().makeRotationY(p.spin);
    make(new THREE.CylinderGeometry(0.9, 1.5, TALL, 8).translate(0, TALL / 2, 0), iron, () => new THREE.Matrix4());
    make(new THREE.BoxGeometry(1, 1.2, 1.2).translate(0.5, 0, 0), iron, (p) => turned(p).multiply(at(0, TALL, 0)).scale(new THREE.Vector3(p.size, 1, 1)));
    make(new THREE.BoxGeometry(9, 1.2, 3.4), bulb, (p) => turned(p).multiply(at(p.size, TALL - 1.5, 0)));
    this.lamps = posts.map((p, i) => {
      this.index.set(p.id, i);
      this.stand(i);
      const lamp = { id: p.id, x: p.x + Math.cos(p.spin) * p.size, z: p.z - Math.sin(p.spin) * p.size, color: p.color };
      groundLight.paint(lamp.x, lamp.z, 215, lamp.color, 0.75);
      return lamp;
    });
  }

  /** "fallen" is the whole list, so a message that gets lost changes nothing. */
  show(fallen: { id: number; angle: number }[], seconds: number): void {
    for (const { id, angle } of fallen) {
      if (this.down.has(id)) continue;
      this.down.add(id);
      this.falling.set(id, { index: this.index.get(id)!, angle, time: 0 });
    }
    if (this.down.size > fallen.length) {
      for (const id of this.down) {
        if (fallen.some((f) => f.id === id)) continue;
        this.down.delete(id);
        this.falling.delete(id);
        this.stand(this.index.get(id)!);
      }
    }
    for (const [id, f] of this.falling) {
      f.time += seconds;
      const t = f.time / FALL, bounce = t > 1 ? 0.06 * Math.abs(Math.sin((t - 1) * 7)) * Math.exp(-(t - 1) * 4) : 0;
      this.lean(f.index, f.angle, (Math.PI / 2 - 0.02) * (Math.min(1, t) ** 2 - bounce));
      if (t > 2.2) this.falling.delete(id);
    }
  }

  private stand(i: number): void {
    this.lean(i, 0, 0);
  }

  /** Turns a post around its foot, towards "angle". */
  private lean(i: number, angle: number, howMuch: number): void {
    const { x, z, color } = this.posts[i];
    const turn = new THREE.Matrix4().makeRotationAxis(new THREE.Vector3(Math.sin(angle), 0, -Math.cos(angle)), howMuch).setPosition(x, 0, z);
    for (const { mesh, places } of this.parts) {
      mesh.setMatrixAt(i, turn.clone().multiply(places[i]));
      mesh.instanceMatrix.needsUpdate = true;
    }
    const { mesh } = this.parts[2];
    mesh.setColorAt(i, this.tint.setHex(color).multiplyScalar(howMuch ? 0.02 : 7));
    mesh.instanceColor!.needsUpdate = true;
  }
}
