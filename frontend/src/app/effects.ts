import * as THREE from 'three';

interface Particle {
  sprite: THREE.Sprite; life: number; duration: number;
  vx: number; vy: number; vz: number; growth: number; force: number;
}

/** Tyre smoke, sparks and marks on the asphalt. Everything is reused, nothing is created during the race. */
export class Effects {
  private readonly smoke: Particle[];
  private readonly sparks: Particle[];
  private readonly marks: THREE.InstancedMesh;
  private readonly template = new THREE.Object3D();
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
      new THREE.MeshBasicMaterial({ color: 0x080808, transparent: true, opacity: 0.45, depthWrite: false }), 1200);
    this.marks.count = 0;
    this.marks.frustumCulled = false;
    scene.add(this.marks);
  }

  emitSmoke(x: number, z: number): void {
    const p = this.smoke[this.nextSmoke++ % this.smoke.length];
    this.release(p, x, 2, z, 0.9, 5, 26, 0.32);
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
    this.latest.set(wheel, { x, z });
    const distant = before ? Math.hypot(x - before.x, z - before.z) : Infinity;
    if (!before || distant > 45) return; // another drift started
    this.template.position.set((x + before.x) / 2, 0.28, (z + before.z) / 2);
    this.template.rotation.y = -Math.atan2(z - before.z, x - before.x);
    this.template.scale.set(distant + 0.3, 1, 2.2);
    this.template.updateMatrix();
    this.marks.setMatrixAt(this.nextMark++ % 1200, this.template.matrix);
    this.marks.count = Math.min(this.nextMark, 1200);
    this.marks.instanceMatrix.needsUpdate = true;
  }

  /** Erases everything, so the next race starts with a clean street. */
  clear(): void {
    for (const p of [...this.smoke, ...this.sparks]) {
      p.life = 0;
      p.sprite.visible = false;
    }
    this.marks.count = this.nextMark = 0;
    this.latest.clear();
  }

  animate(seconds: number): void {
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
    p.sprite.position.set(x, y, z);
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
