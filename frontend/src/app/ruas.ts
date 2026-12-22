import * as THREE from 'three';
import { borrao } from './efeitos';
import { Peca, distancia, foto, repetir, sorteio, textura } from './formas';
import { luzNoChao } from './luzes';

// As ruas do bairro: um quadriculado do qual a corrida usa um pedaço.
// Onde uma transversal encontra o percurso há cavaletes, faixa de pedestre e semáforo.

const LARGURA = 110; // de uma transversal
export const BEIRA = 54; // onde ficam postes e fradinhos, a partir do asfalto

interface Rua { vertical: boolean; em: number; de: number; ate: number }
export interface Vaga { x: number; z: number; giro: number; cor: number }

export class Ruas {
  readonly vagas: Vaga[] = [];
  private readonly ruas: Rua[];
  private readonly cruzamentos: { x: number; z: number; rumo: number }[] = [];

  constructor(private readonly pontos: THREE.Vector2[], private readonly meia: number, private readonly praia: number,
              largura: number, altura: number) {
    const x = (v: number) => v - largura / 2, z = (v: number) => v - altura / 2;
    const orla = z(2200);
    this.ruas = [
      ...[-1100, -400, 300, 1000, 1700, 2350, 3000, 3800, 4500, 5200].map((v) => ({ vertical: true, em: x(v), de: z(-1500), ate: orla })),
      ...[-1125, -650, -175, 300, 775, 1250, 1725, 2200].map((v) => ({ vertical: false, em: z(v), de: x(-1900), ate: x(6000) })),
    ];
  }

  /** Um retângulo alinhado às ruas cabe aqui sem invadir nenhuma? */
  livre(x: number, z: number, meiaLargura: number, meioFundo: number): boolean {
    return this.ruas.every((r) => r.vertical
      ? Math.abs(x - r.em) > LARGURA / 2 + 22 + meiaLargura || z - meioFundo > r.ate || z + meioFundo < r.de
      : Math.abs(z - r.em) > LARGURA / 2 + 22 + meioFundo);
  }

  naTransversal(x: number, z: number, folga = 0): boolean {
    return this.ruas.some((r) => Math.abs((r.vertical ? x : z) - r.em) < LARGURA / 2 + folga);
  }

  construir(cena: THREE.Scene): (tempoMs: number) => void {
    const cavaletes: Peca[] = [], faixas: Peca[] = [], amarelas: Peca[] = [], viaturas: Peca[] = [];
    let n = 0;
    for (const r of this.ruas) {
      const mat = foto('asfalto', 0xffffff, r.vertical ? 1 : (r.ate - r.de) / 160, r.vertical ? (r.ate - r.de) / 160 : 1, 1);
      mat.color.setScalar(2.2);
      mat.roughness = 0.55;
      mat.envMapIntensity = 0.3;
      const comprimento = r.ate - r.de, meio = (r.de + r.ate) / 2;
      const chao = new THREE.Mesh(new THREE.PlaneGeometry(r.vertical ? LARGURA : comprimento, r.vertical ? comprimento : LARGURA,
        r.vertical ? 1 : 40, r.vertical ? 40 : 1).rotateX(-Math.PI / 2), mat);
      chao.position.set(r.vertical ? r.em : meio, -0.35 + (r.vertical ? 0.06 : 0), r.vertical ? meio : r.em);
      chao.receiveShadow = true;
      cena.add(chao);
      luzNoChao.aplicar(chao);

      // caminha pela rua: cada vez que entra ou sai do percurso, fecha com cavaletes
      const em = (s: number) => r.vertical ? new THREE.Vector2(r.em, s) : new THREE.Vector2(s, r.em);
      const giro = r.vertical ? Math.PI / 2 : 0;
      const limite = this.meia + BEIRA;
      let dentro = distancia(em(r.de), this.pontos) < limite;
      for (let s = r.de + 6; s <= r.ate; s += 6) {
        n++;
        const p = em(s), longe = distancia(p, this.pontos);
        if (longe < limite !== dentro) {
          dentro = !dentro;
          const paraFora = dentro ? -1 : 1;
          this.fechar(p, r.vertical, giro, paraFora, cavaletes, faixas);
          if (sorteio(n) < 0.35) viaturas.push({ x: em(s + paraFora * 26).x, y: 0, z: em(s + paraFora * 26).y, giro: giro + Math.PI / 2 });
        }
        if (longe > limite + 40 && Math.round((s - r.de) / 6) % 5 === 0) {
          amarelas.push({ x: p.x, y: -0.15, z: p.y, giro, escala: new THREE.Vector3(16, 1, 1.6) });
          if (longe < 900 && sorteio(n) < 0.42 && !this.cruza(p, r)) {
            const lado = sorteio(n + 0.5) < 0.5 ? -40 : 40;
            this.vagas.push({ x: p.x + (r.vertical ? lado : 0), z: p.y + (r.vertical ? 0 : lado),
              giro: giro + (lado > 0 ? Math.PI : 0), cor: [0x8d9096, 0x1c1e22, 0xb8b2a6, 0x5d1f1f, 0x26384f, 0xc9ccd0][n % 6] });
          }
        }
        if (longe > limite && longe < 1200 && Math.round((s - r.de) / 6) % 26 === 0) luzNoChao.pintar(p.x, p.y, 130, 0xffb060, 0.5);
      }
    }
    this.pintarPercurso(faixas, amarelas);

    const tinta = new THREE.MeshStandardMaterial({ color: 0xc9c9c4, roughness: 0.7, envMapIntensity: 0.3 });
    const plano = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    repetir(cena, plano, tinta, faixas);
    repetir(cena, plano, new THREE.MeshStandardMaterial({ color: 0xd69a1c, roughness: 0.7, envMapIntensity: 0.3 }), amarelas);
    const listras = textura(64, 32, (c) => {
      c.fillStyle = '#e9e6df';
      c.fillRect(0, 0, 64, 32);
      c.fillStyle = '#e2571b';
      for (let x = -32; x < 64; x += 32) {
        c.beginPath();
        c.moveTo(x, 32); c.lineTo(x + 16, 32); c.lineTo(x + 32, 0); c.lineTo(x + 16, 0);
        c.fill();
      }
    });
    repetir(cena, new THREE.BoxGeometry(16, 5, 2), new THREE.MeshStandardMaterial({
      map: listras, emissiveMap: listras, emissive: 0xffffff, emissiveIntensity: 0.35, roughness: 0.6 }), cavaletes);
    const pisca = new THREE.MeshBasicMaterial();
    repetir(cena, new THREE.BoxGeometry(1.6, 1.6, 1.6), pisca, cavaletes.map((c) => ({ ...c, y: 11 })));

    this.semaforos(cena);
    this.placas(cena);
    const giroflex = this.viaturas(cena, viaturas);
    return (tempoMs) => {
      pisca.color.setHex(0xff9a1c).multiplyScalar(tempoMs % 900 < 450 ? 3.5 : 0.25);
      giroflex(tempoMs);
    };
  }

  private cruza(p: THREE.Vector2, desta: Rua): boolean {
    return this.ruas.some((r) => r !== desta && r.vertical !== desta.vertical
      && Math.abs((r.vertical ? p.x : p.y) - r.em) < LARGURA / 2 + 34);
  }

  /** Cavaletes atravessados na transversal e a faixa de pedestre logo antes deles. */
  private fechar(p: THREE.Vector2, vertical: boolean, giro: number, paraFora: number, cavaletes: Peca[], faixas: Peca[]): void {
    for (let a = -LARGURA / 2 + 10; a <= LARGURA / 2 - 8; a += 18) {
      cavaletes.push({ x: p.x + (vertical ? a : 0), y: 7, z: p.y + (vertical ? 0 : a), giro: giro + Math.PI / 2 });
    }
    for (let a = -LARGURA / 2 + 8; a < LARGURA / 2; a += 11) {
      const d = -26 * paraFora;
      faixas.push({ x: p.x + (vertical ? a : d), y: -0.1, z: p.y + (vertical ? d : a), giro, escala: new THREE.Vector3(26, 1, 5.5) });
    }
  }

  /** Faixas do percurso: amarela dupla no meio, tracejada branca entre as pistas. */
  private pintarPercurso(faixas: Peca[], amarelas: Peca[]): void {
    this.pontos.forEach((p, i) => {
      const trecho = this.pontos[(i + 1) % this.pontos.length].clone().sub(p);
      const comprimento = trecho.length(), rumo = Math.atan2(trecho.y, trecho.x);
      const c = Math.cos(rumo), s = Math.sin(rumo);
      if (comprimento > 200) { // só nas retas há cruzamento de verdade
        const horizontal = Math.abs(c) > 0.5;
        for (const r of this.ruas) {
          if (r.vertical !== horizontal) continue;
          const d = horizontal ? (r.em - p.x) * c : (r.em - p.y) * s;
          if (d > 90 && d < comprimento - 90) this.cruzamentos.push({ x: p.x + c * d, z: p.y + s * d, rumo });
        }
      }
      const passos = Math.max(1, Math.round(comprimento / 14));
      for (let k = 0; k < passos; k++) {
        const d = ((k + 0.5) / passos) * comprimento, x = p.x + c * d, z = p.y + s * d;
        if (this.cruzamentos.some((q) => Math.hypot(q.x - x, q.z - z) < LARGURA / 2 + 40)) continue;
        for (const lado of [-1.8, 1.8]) {
          amarelas.push({ x: x - s * lado, y: 0.12, z: z + c * lado, giro: -rumo, escala: new THREE.Vector3(comprimento / passos + 0.4, 1, 1.5) });
        }
        if (comprimento > 200 && k % 4 < 2) {
          for (const lado of [-40, 40]) faixas.push({ x: x - s * lado, y: 0.12, z: z + c * lado, giro: -rumo, escala: new THREE.Vector3(14, 1, 1.5) });
        }
      }
    });
    for (const q of this.cruzamentos) {
      const c = Math.cos(q.rumo), s = Math.sin(q.rumo);
      for (const d of [-(LARGURA / 2 + 22), LARGURA / 2 + 22]) {
        for (let a = -this.meia + 8; a < this.meia; a += 11) {
          faixas.push({ x: q.x + c * d - s * a, y: 0.13, z: q.z + s * d + c * a, giro: -q.rumo, escala: new THREE.Vector3(26, 1, 5.5) });
        }
      }
      const d = -(LARGURA / 2 + 42); // linha de retenção
      faixas.push({ x: q.x + c * d, y: 0.13, z: q.z + s * d, giro: -q.rumo, escala: new THREE.Vector3(3, 1, this.meia * 2 - 6) });
    }
  }

  private semaforos(cena: THREE.Scene): void {
    const postes: Peca[] = [], bracos: Peca[] = [], caixas: Peca[] = [], acesas: Peca[] = [];
    for (const [i, q] of this.cruzamentos.entries()) {
      const c = Math.cos(q.rumo), s = Math.sin(q.rumo), d = LARGURA / 2 + 6;
      const em = (lado: number) => ({ x: q.x + c * d - s * lado, z: q.z + s * d + c * lado });
      const lado = this.meia + BEIRA - 4;
      if (em(lado).z > this.praia) continue;
      postes.push({ ...em(lado), y: 29 });
      bracos.push({ ...em(lado - 45), y: 57, giro: -q.rumo - Math.PI / 2, escala: new THREE.Vector3(90, 1, 1) });
      const aberto = i % 3 !== 0;
      for (const l of [lado - 86, lado - 50]) {
        caixas.push({ ...em(l), y: 52, giro: -q.rumo });
        const p = em(l);
        acesas.push({ x: p.x - c * 2.2, y: aberto ? 47.5 : 56.5, z: p.z - s * 2.2, cor: aberto ? 0x18ff7a : 0xff2414 });
      }
    }
    const ferro = new THREE.MeshStandardMaterial({ color: 0x3a3e44, roughness: 0.5, metalness: 0.6 });
    repetir(cena, new THREE.CylinderGeometry(1, 1.4, 58, 8), ferro, postes);
    repetir(cena, new THREE.BoxGeometry(1, 1.3, 1.3), ferro, bracos);
    repetir(cena, new THREE.BoxGeometry(3, 15, 6), new THREE.MeshStandardMaterial({ color: 0x0c0d0f, roughness: 0.6 }), caixas);
    const luz = new THREE.MeshBasicMaterial();
    luz.color.setScalar(4);
    repetir(cena, new THREE.SphereGeometry(1.9, 12, 10), luz, acesas);
  }

  /** Placas verdes suspensas, no meio das quadras. */
  private placas(cena: THREE.Scene): void {
    const textos = [['Centro', 'Lagoa'], ['Praia', 'Mirante'], ['Túnel', 'Centro'], ['Orla', 'Porto'], ['Mirante', 'Lagoa'], ['Praia', 'Centro']];
    let qual = 0;
    this.pontos.forEach((p, i) => {
      const trecho = this.pontos[(i + 1) % this.pontos.length].clone().sub(p);
      if (trecho.length() < 480 || qual >= textos.length) return;
      const rumo = Math.atan2(trecho.y, trecho.x), c = Math.cos(rumo), s = Math.sin(rumo);
      const d = trecho.length() * 0.5 + 175, x = p.x + c * d, z = p.y + s * d;
      const [frente, lado] = textos[qual++];
      const map = textura(1024, 200, (k) => {
        k.fillStyle = '#0c5a34';
        k.fillRect(0, 0, 1024, 200);
        k.strokeStyle = k.fillStyle = '#f2f5f0';
        k.lineWidth = 7;
        k.strokeRect(12, 12, 488, 176);
        k.strokeRect(524, 12, 488, 176);
        k.font = 'bold 82px sans-serif';
        k.textBaseline = 'middle';
        k.fillText('↑ ' + frente, 40, 104);
        k.fillText(lado + ' →', 556, 104);
      });
      const placa = new THREE.Mesh(new THREE.PlaneGeometry(136, 26.5), new THREE.MeshStandardMaterial({
        map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: 0.5, roughness: 0.6 }));
      const grupo = new THREE.Group();
      placa.position.set(0, 88, 1);
      const ferro = new THREE.MeshStandardMaterial({ color: 0x5a6067, roughness: 0.5, metalness: 0.6 });
      const largura = (this.meia + BEIRA) * 2;
      const viga = new THREE.Mesh(new THREE.BoxGeometry(largura, 4, 3), ferro);
      viga.position.set(0, 88, -2);
      grupo.add(placa, viga);
      for (const l of [-1, 1]) {
        const poste = new THREE.Mesh(new THREE.CylinderGeometry(2, 2.6, 92, 10), ferro);
        poste.position.set((l * largura) / 2, 45, -2);
        grupo.add(poste);
      }
      grupo.position.set(x, 0, z);
      grupo.rotation.y = Math.atan2(-c, -s); // de frente para quem vem
      cena.add(grupo);
    });
  }

  /** Carros atravessados atrás de alguns cavaletes, com luzes azul e vermelha piscando. */
  private viaturas(cena: THREE.Scene, viaturas: Peca[]): (tempoMs: number) => void {
    const mancha = borrao();
    const luzes = [0xff1a10, 0x1a4bff].map((cor, i) => {
      const material = new THREE.SpriteMaterial({ map: mancha, color: cor, blending: THREE.AdditiveBlending, depthWrite: false });
      for (const v of viaturas) {
        const s = new THREE.Sprite(material);
        const lado = i ? 4 : -4;
        s.position.set(v.x + Math.sin(v.giro!) * lado, 12.5, v.z + Math.cos(v.giro!) * lado);
        s.scale.setScalar(26);
        cena.add(s);
      }
      return material;
    });
    for (const v of viaturas) this.vagas.push({ x: v.x, z: v.z, giro: v.giro!, cor: 0x20242c });
    return (tempoMs) => {
      const fase = Math.floor(tempoMs / 90) % 8;
      luzes[0].opacity = fase === 0 || fase === 2 ? 1 : 0.04;
      luzes[1].opacity = fase === 4 || fase === 6 ? 1 : 0.04;
    };
  }
}
