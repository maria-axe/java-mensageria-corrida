import * as THREE from 'three';

const AREA = { largura: 5600, altura: 3800 }; // o pedaço do mundo que recebe luz pintada

/**
 * Uma cidade tem centenas de lâmpadas, e a placa de vídeo só aguenta poucas de verdade.
 * Então a luz que cai no chão é pintada uma vez em uma imagem. As luzes de verdade
 * ficam só nos postes mais próximos do carro.
 */
class LuzNoChao {
  private readonly tela = document.createElement('canvas');
  private readonly pincel: CanvasRenderingContext2D;
  private readonly imagem: THREE.CanvasTexture;

  constructor() {
    this.tela.width = 2048;
    this.tela.height = Math.round((2048 * AREA.altura) / AREA.largura);
    this.pincel = this.tela.getContext('2d')!;
    this.pincel.fillStyle = '#05070c';
    this.pincel.fillRect(0, 0, this.tela.width, this.tela.height);
    this.pincel.globalCompositeOperation = 'lighter'; // luzes se somam
    this.imagem = new THREE.CanvasTexture(this.tela);
    this.imagem.colorSpace = THREE.SRGBColorSpace;
    this.imagem.channel = 1;
  }

  pintar(x: number, z: number, raio: number, cor: number, forca: number): void {
    const escala = this.tela.width / AREA.largura;
    const px = (x + AREA.largura / 2) * escala, pz = (z + AREA.altura / 2) * escala, r = raio * escala;
    const { r: vermelho, g, b } = new THREE.Color(cor).convertLinearToSRGB();
    const tinta = (a: number) => `rgba(${vermelho * 255},${g * 255},${b * 255},${a * forca})`;
    const degrade = this.pincel.createRadialGradient(px, pz, 0, px, pz, r);
    degrade.addColorStop(0, tinta(0.9));
    degrade.addColorStop(0.35, tinta(0.5));
    degrade.addColorStop(0.7, tinta(0.14));
    degrade.addColorStop(1, tinta(0));
    this.pincel.fillStyle = degrade;
    this.pincel.fillRect(px - r, pz - r, r * 2, r * 2);
  }

  /** Liga a imagem a um chão. Fora da área, vale a borda: escuro. */
  aplicar(malha: THREE.Mesh, intensidade = 4): void {
    malha.updateMatrixWorld(true);
    const p = malha.geometry.attributes['position'];
    const uv = new Float32Array(p.count * 2);
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(malha.matrixWorld);
      uv[i * 2] = v.x / AREA.largura + 0.5;
      uv[i * 2 + 1] = 0.5 - v.z / AREA.altura;
    }
    malha.geometry.setAttribute('uv1', new THREE.BufferAttribute(uv, 2));
    const mat = malha.material as THREE.MeshStandardMaterial;
    mat.lightMap = this.imagem;
    mat.lightMapIntensity = intensidade;
  }
}

export const luzNoChao = new LuzNoChao();

export interface Poste { x: number; z: number; cor: number }

/** Algumas luzes de verdade que acompanham o carro, sempre nos postes mais próximos. */
export class LuzesProximas {
  private readonly luzes = Array.from({ length: 5 }, () => new THREE.PointLight(0xffffff, 0, 420, 1.3));

  constructor(cena: THREE.Scene, private readonly postes: Poste[]) {
    cena.add(...this.luzes);
  }

  /** Na vitrine a luz é branca, para a cor do carro aparecer como ela é. */
  iluminarVitrine(x: number, z: number, camera: THREE.Vector3): void {
    this.seguir(x, z, true);
    const estudio = this.luzes[this.luzes.length - 1]; // a mais distante vira a luz do fotógrafo
    estudio.position.set(x + (camera.x - x) * 0.8, 40, z + (camera.z - z) * 0.8);
    estudio.color.setHex(0xffffff);
    estudio.intensity = 480;
  }

  seguir(x: number, z: number, branca = false): void {
    const perto = this.postes
      .map((poste) => ({ poste, longe: Math.hypot(poste.x - x, poste.z - z) }))
      .sort((a, b) => a.longe - b.longe);
    this.luzes.forEach((luz, i) => {
      const { poste, longe } = perto[i];
      luz.position.set(poste.x, 66, poste.z);
      luz.color.setHex(branca ? 0xfff4e6 : poste.cor);
      luz.intensity = 520 * Math.max(0, 1 - longe / 420) * (branca ? 0.7 : 1); // some aos poucos, sem piscar
    });
  }
}
