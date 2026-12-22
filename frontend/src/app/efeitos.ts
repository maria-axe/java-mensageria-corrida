import * as THREE from 'three';

interface Particula {
  sprite: THREE.Sprite; vida: number; duracao: number;
  vx: number; vy: number; vz: number; cresce: number; forca: number;
}

/** Fumaça de pneu, faíscas e marcas no asfalto. Tudo reaproveitado, nada é criado durante a corrida. */
export class Efeitos {
  private readonly fumaca: Particula[];
  private readonly faiscas: Particula[];
  private readonly marcas: THREE.InstancedMesh;
  private readonly molde = new THREE.Object3D();
  private proximaFumaca = 0;
  private proximaFaisca = 0;
  private proximaMarca = 0;
  private readonly ultimas = new Map<string, { x: number; z: number }>();

  constructor(cena: THREE.Scene) {
    const mancha = borrao();
    const criar = (quantas: number, opcoes: THREE.SpriteMaterialParameters) =>
      Array.from({ length: quantas }, (): Particula => {
        const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: mancha, depthWrite: false, ...opcoes }));
        sprite.visible = false;
        cena.add(sprite);
        return { sprite, vida: 0, duracao: 1, vx: 0, vy: 0, vz: 0, cresce: 0, forca: 1 };
      });
    this.fumaca = criar(140, { color: 0x8f8c92 });
    this.faiscas = criar(60, { color: 0xffb45a, blending: THREE.AdditiveBlending, toneMapped: false });

    this.marcas = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x080808, transparent: true, opacity: 0.45, depthWrite: false }), 1200);
    this.marcas.count = 0;
    this.marcas.frustumCulled = false;
    cena.add(this.marcas);
  }

  soltarFumaca(x: number, z: number): void {
    const p = this.fumaca[this.proximaFumaca++ % this.fumaca.length];
    this.soltar(p, x, 2, z, 0.9, 5, 26, 0.32);
    p.vx = (Math.random() - 0.5) * 14;
    p.vy = 6 + Math.random() * 8;
    p.vz = (Math.random() - 0.5) * 14;
  }

  soltarFaisca(x: number, z: number): void {
    const p = this.faiscas[this.proximaFaisca++ % this.faiscas.length];
    this.soltar(p, x, 4, z, 0.35, 1.4, 0, 1);
    p.vx = (Math.random() - 0.5) * 160;
    p.vy = 20 + Math.random() * 60;
    p.vz = (Math.random() - 0.5) * 160;
  }

  /** Liga o ponto de agora ao anterior da mesma roda, formando uma linha contínua. */
  marcar(roda: string, x: number, z: number): void {
    const antes = this.ultimas.get(roda);
    this.ultimas.set(roda, { x, z });
    const longe = antes ? Math.hypot(x - antes.x, z - antes.z) : Infinity;
    if (!antes || longe > 45) return; // começou outra derrapagem
    this.molde.position.set((x + antes.x) / 2, 0.28, (z + antes.z) / 2);
    this.molde.rotation.y = -Math.atan2(z - antes.z, x - antes.x);
    this.molde.scale.set(longe + 0.3, 1, 2.2);
    this.molde.updateMatrix();
    this.marcas.setMatrixAt(this.proximaMarca++ % 1200, this.molde.matrix);
    this.marcas.count = Math.min(this.proximaMarca, 1200);
    this.marcas.instanceMatrix.needsUpdate = true;
  }

  /** Apaga tudo, para a próxima corrida começar com a rua limpa. */
  limpar(): void {
    for (const p of [...this.fumaca, ...this.faiscas]) {
      p.vida = 0;
      p.sprite.visible = false;
    }
    this.marcas.count = this.proximaMarca = 0;
    this.ultimas.clear();
  }

  animar(segundos: number): void {
    for (const p of [...this.fumaca, ...this.faiscas]) {
      if (p.vida <= 0) continue;
      p.vida -= segundos;
      p.sprite.visible = p.vida > 0;
      p.sprite.position.x += p.vx * segundos;
      p.sprite.position.y += p.vy * segundos;
      p.sprite.position.z += p.vz * segundos;
      p.sprite.scale.addScalar(p.cresce * segundos);
      p.sprite.material.opacity = Math.max(0, p.vida / p.duracao) * p.forca;
    }
  }

  private soltar(p: Particula, x: number, y: number, z: number, duracao: number,
                 tamanho: number, cresce: number, forca: number): void {
    p.sprite.position.set(x, y, z);
    p.sprite.scale.setScalar(tamanho);
    p.sprite.visible = true;
    Object.assign(p, { vida: duracao, duracao, cresce, forca });
  }
}

/** Mancha redonda e macia, usada em toda fumaça, faísca e chama. */
export function borrao(): THREE.Texture {
  const tela = document.createElement('canvas');
  tela.width = tela.height = 64;
  const c = tela.getContext('2d')!;
  const degrade = c.createRadialGradient(32, 32, 0, 32, 32, 32);
  degrade.addColorStop(0, 'rgba(255,255,255,1)');
  degrade.addColorStop(0.4, 'rgba(255,255,255,0.45)');
  degrade.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = degrade;
  c.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(tela);
}
