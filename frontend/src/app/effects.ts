import * as THREE from 'three';
import { SEA_LEVEL, heightAt } from './elevation';

interface Particle {
  sprite: THREE.Sprite; life: number; duration: number;
  vx: number; vy: number; vz: number; growth: number; force: number;
}

const PIECES = 220, HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0), TUMBLE = new THREE.Vector3(9, 5, 7);

/** Tyre smoke, sparks, broken pieces and marks on the asphalt. Everything is reused, nothing is created during the race. */
export class Effects {
  private readonly smoke: Particle[];
  private readonly sparks: Particle[];
  private readonly marks: THREE.InstancedMesh;
  private readonly template = new THREE.Object3D();
  private readonly debris: { x: number; y: number; z: number; vx: number; vy: number; vz: number; spin: THREE.Vector3; size: THREE.Vector3; life: number }[] = [];
  private readonly pieces: THREE.InstancedMesh;
  private nextPiece = 0;
  private nextSmoke = 0;
  private nextSpark = 0;
  private nextMark = 0;
  private readonly latest = new Map<string, { x: number; z: number }>();

  constructor(scene: THREE.Scene) {
    const blot = softSpot();
    const create = (howMany: number, options: THREE.SpriteMaterialParameters) =>
      Array.from({ length: howMany }, (): Particle => {
        const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: blot, depthWrite: false, ...options }));
        sprite.visible = false;
        scene.add(sprite);
        return { sprite, life: 0, duration: 1, vx: 0, vy: 0, vz: 0, growth: 0, force: 1 };
      });
    this.smoke = create(140, { color: 0x8f8c92 });
    this.sparks = create(60, { color: 0xffb45a, blending: THREE.AdditiveBlending, toneMapped: false });

    this.marks = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x080808, transparent: true, opacity: 0.45, depthWrite: false }), 2400);
    this.marks.count = 0;
    this.marks.frustumCulled = false;
    scene.add(this.marks);

    this.pieces = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(1), new THREE.MeshStandardMaterial({ roughness: 0.35, metalness: 0.2 }), PIECES);
    this.pieces.frustumCulled = false;
    this.pieces.castShadow = true;
    for (let i = 0; i < PIECES; i++) {
      this.debris.push({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, spin: new THREE.Vector3(), size: new THREE.Vector3(), life: 0 });
      this.pieces.setMatrixAt(i, HIDDEN);
      this.pieces.setColorAt(i, new THREE.Color());
    }
    scene.add(this.pieces);
  }

  /** Something broke: glass, plastic and flakes of paint fly away and stay on the ground for a while. */
  shatter(x: number, z: number, outX: number, outZ: number, force: number, paint: number): void {
    const color = new THREE.Color();
    for (let k = 0; k < 6 + 26 * force; k++) {
      const i = this.nextPiece++ % PIECES, p = this.debris[i], kind = Math.random(), fast = 25 + 70 * force;
      const glass = kind < 0.45, size = (glass ? 0.35 : 0.7) + Math.random() * (glass ? 0.4 : 1.3 * force + 0.3);
      Object.assign(p, { x, y: 3 + Math.random() * 3, z, life: 7 + Math.random() * 3,
        vx: (outX * Math.random() + (Math.random() - 0.5) * 1.3) * fast, vy: 14 + Math.random() * 42 * (0.5 + force),
        vz: (outZ * Math.random() + (Math.random() - 0.5) * 1.3) * fast });
      p.spin.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      p.size.set(size, size * 0.18, size * (0.5 + Math.random() * 0.6));
      this.pieces.setColorAt(i, color.setHex(glass ? 0x9fb4bd : kind < 0.7 ? 0x111214 : kind < 0.78 ? 0xa01208 : paint));
    }
    this.pieces.instanceColor!.needsUpdate = true;
  }

  private dropPieces(seconds: number): void {
    let moved = false;
    this.debris.forEach((p, i) => {
      if (p.life <= 0) return;
      moved = true;
      p.life -= seconds;
      const ground = heightAt(p.z) + 0.25;
      p.vy -= 78 * seconds; // gravity, in units of 1/8 metre
      p.x += p.vx * seconds;
      p.y += p.vy * seconds;
      p.z += p.vz * seconds;
      const rolling = Math.min(1, Math.hypot(p.vx, p.vz) / 20);
      if (p.y < ground) { // bounces less and less, and lies flat
        p.y = ground;
        p.vy = Math.abs(p.vy) > 9 ? Math.abs(p.vy) * 0.32 : 0;
        const drag = Math.pow(0.02, seconds);
        p.vx *= drag;
        p.vz *= drag;
        if (!p.vy) p.spin.x = p.spin.z = 0;
      } else p.spin.addScaledVector(TUMBLE, seconds * (0.3 + rolling));
      if (p.life <= 0) return void this.pieces.setMatrixAt(i, HIDDEN);
      this.template.position.set(p.x, p.y, p.z);
      this.template.rotation.set(p.spin.x, p.spin.y, p.spin.z);
      this.template.scale.copy(p.size);
      this.template.updateMatrix();
      this.pieces.setMatrixAt(i, this.template.matrix);
    });
    this.template.rotation.set(0, 0, 0);
    if (moved) this.pieces.instanceMatrix.needsUpdate = true;
  }

  emitSmoke(x: number, z: number, color = 0x8f8c92, high = 2): void {
    const p = this.smoke[this.nextSmoke++ % this.smoke.length];
    this.release(p, x, high, z, 0.9, 5, 26, 0.32);
    p.sprite.material.color.setHex(color);
    p.vx = (Math.random() - 0.5) * 14;
    p.vy = 6 + Math.random() * 8;
    p.vz = (Math.random() - 0.5) * 14;
  }

  emitSpark(x: number, z: number): void {
    const p = this.sparks[this.nextSpark++ % this.sparks.length];
    this.release(p, x, 4, z, 0.35, 1.4, 0, 1);
    p.vx = (Math.random() - 0.5) * 160;
    p.vy = 20 + Math.random() * 60;
    p.vz = (Math.random() - 0.5) * 160;
  }

  /** Connects the current point to the previous one of the same wheel, forming a continuous line. */
  markSkid(wheel: string, x: number, z: number): void {
    const before = this.latest.get(wheel);
    const distant = before ? Math.hypot(x - before.x, z - before.z) : Infinity;
    if (distant < 5) return; // short pieces would use up the marks too soon
    this.latest.set(wheel, { x, z });
    if (!before || distant > 45) return; // another drift started
    this.template.position.set((x + before.x) / 2, heightAt(z) + 0.28, (z + before.z) / 2);
    this.template.rotation.y = -Math.atan2(z - before.z, x - before.x);
    this.template.scale.set(distant + 0.3, 1, 2.2);
    this.template.updateMatrix();
    this.marks.setMatrixAt(this.nextMark++ % 2400, this.template.matrix);
    this.marks.count = Math.min(this.nextMark, 2400);
    this.marks.instanceMatrix.needsUpdate = true;
  }

  /** Erases everything, so the next race starts with a clean street. */
  clear(): void {
    for (const p of [...this.smoke, ...this.sparks]) {
      p.life = 0;
      p.sprite.visible = false;
    }
    this.marks.count = this.nextMark = 0;
    this.debris.forEach((p, i) => {
      p.life = 0;
      this.pieces.setMatrixAt(i, HIDDEN);
    });
    this.pieces.instanceMatrix.needsUpdate = true;
    this.latest.clear();
  }

  animate(seconds: number): void {
    this.dropPieces(seconds);
    for (const p of [...this.smoke, ...this.sparks]) {
      if (p.life <= 0) continue;
      p.life -= seconds;
      p.sprite.visible = p.life > 0;
      p.sprite.position.x += p.vx * seconds;
      p.sprite.position.y += p.vy * seconds;
      p.sprite.position.z += p.vz * seconds;
      p.sprite.scale.addScalar(p.growth * seconds);
      p.sprite.material.opacity = Math.max(0, p.life / p.duration) * p.force;
    }
  }

  private release(p: Particle, x: number, y: number, z: number, duration: number,
                 size: number, growth: number, force: number): void {
    p.sprite.position.set(x, y + Math.max(heightAt(z), SEA_LEVEL + 3), z);
    p.sprite.scale.setScalar(size);
    p.sprite.visible = true;
    Object.assign(p, { life: duration, duration, growth, force });
  }
}

/** Round and soft spot, used in all smoke, sparks and flames. */
export function softSpot(): THREE.Texture {
  const screen = document.createElement('canvas');
  screen.width = screen.height = 64;
  const c = screen.getContext('2d')!;
  const gradient = c.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.4, 'rgba(255,255,255,0.45)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = gradient;
  c.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(screen);
}
