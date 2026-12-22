import * as THREE from 'three';

export interface Medidas {
  largura: number; altura: number; larguraAsfalto: number;
  linha: { x: number; y: number }[];
}

export interface Foto {
  numero: number; x: number; y: number; angulo: number; velocidade: number;
  voltas: number; chegada: number;
  desgaste: number; noBox: boolean; boxPedido: boolean;
}

export interface Estado {
  contagem: number; voltasDaProva: number; encerrada: boolean; carros: Foto[];
}

export const CORES = [0x5ae6c8, 0xe85d4a, 0xf2c14e, 0x6c8cff, 0xc77dff, 0xff8fab,
  0x80ed99, 0xff9f1c, 0xe0e0e0, 0x2ec4b6, 0x9d4edd];

/** O mundo em 3D. O plano (x, y) do Java vira o chão (x, z) daqui. */
export class Cena {
  private readonly cena = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(65, 1, 1, 6000);
  private readonly renderizador: THREE.WebGLRenderer;
  private readonly carros = new Map<number, THREE.Group>();

  constructor(canvas: HTMLCanvasElement, private readonly medidas: Medidas) {
    this.renderizador = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.cena.background = new THREE.Color(0x87b8e8);
    this.cena.add(new THREE.HemisphereLight(0xffffff, 0x446644, 2.2));
    const sol = new THREE.DirectionalLight(0xffffff, 1.4);
    sol.position.set(200, 400, 100);
    this.cena.add(sol);
    this.criarPista();
  }

  desenhar(estado: Estado): void {
    for (const foto of estado.carros) {
      let carro = this.carros.get(foto.numero);
      if (!carro) {
        carro = criarCarro(CORES[foto.numero % CORES.length]);
        this.carros.set(foto.numero, carro);
        this.cena.add(carro);
      }
      carro.position.set(foto.x - this.medidas.largura / 2, 0, foto.y - this.medidas.altura / 2);
      carro.rotation.y = -foto.angulo;
    }

    const eu = estado.carros.find((foto) => foto.numero === 0);
    if (!eu) return;
    const x = eu.x - this.medidas.largura / 2;
    const z = eu.y - this.medidas.altura / 2;

    // a câmera segue por trás e um pouco acima
    const frenteX = Math.cos(eu.angulo);
    const frenteZ = Math.sin(eu.angulo);
    this.camera.position.set(x - frenteX * 90, 45, z - frenteZ * 90);
    this.camera.lookAt(x + frenteX * 40, 8, z + frenteZ * 40);
    this.renderizador.render(this.cena, this.camera);
  }

  redimensionar(largura: number, altura: number): void {
    this.renderizador.setSize(largura, altura, false);
    this.camera.aspect = largura / altura;
    this.camera.updateProjectionMatrix();
  }

  destruir(): void {
    this.renderizador.dispose();
  }

  private criarPista(): void {
    const m = this.medidas;
    const meia = m.larguraAsfalto / 2;
    const pontos = m.linha.map((p) => new THREE.Vector2(p.x - m.largura / 2, p.y - m.altura / 2));

    const chao = new THREE.Mesh(new THREE.PlaneGeometry(8000, 8000), material(0x34784a));
    chao.rotation.x = -Math.PI / 2;
    chao.position.y = -0.5;
    this.cena.add(chao);

    // o asfalto é uma fita: para cada ponto da linha, um vértice de cada lado
    const vertices: number[] = [];
    const indices: number[] = [];
    const n = pontos.length;
    pontos.forEach((p, i) => {
      const direcao = pontos[(i + 1) % n].clone().sub(pontos[(i + n - 1) % n]).normalize();
      const lado = new THREE.Vector2(-direcao.y, direcao.x).multiplyScalar(meia);
      vertices.push(p.x + lado.x, 0, p.y + lado.y, p.x - lado.x, 0, p.y - lado.y);
      const a = i * 2, b = ((i + 1) % n) * 2;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    });
    const fita = new THREE.BufferGeometry();
    fita.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    fita.setIndex(indices);
    fita.computeVertexNormals();
    const asfalto = new THREE.Mesh(fita, material(0x464652));
    asfalto.material.side = THREE.DoubleSide;
    this.cena.add(asfalto);

    // zebras nas bordas, a cada 40 unidades de cada trecho
    let cor = 0;
    pontos.forEach((p, i) => {
      const trecho = pontos[(i + 1) % n].clone().sub(p);
      const pedacos = Math.ceil(trecho.length() / 40);
      const angulo = Math.atan2(trecho.y, trecho.x);
      for (let k = 0; k < pedacos && trecho.length() > 1; k++) {
        const centro = p.clone().addScaledVector(trecho, k / pedacos);
        cor++;
        for (const sinal of [-1, 1]) {
          const zebra = caixa(Math.min(20, trecho.length() / pedacos), 2, 6,
            cor % 2 ? 0xd65446 : 0xffffff);
          zebra.position.set(centro.x - Math.sin(angulo) * meia * sinal, 1,
            centro.y + Math.cos(angulo) * meia * sinal);
          zebra.rotation.y = -angulo;
          this.cena.add(zebra);
        }
      }
    });

    this.criarChegada(pontos[0], m.larguraAsfalto);
    this.criarArvores(pontos, meia);
  }

  /** Faixa quadriculada e um pórtico. Na largada a pista segue para +x. */
  private criarChegada(inicio: THREE.Vector2, largura: number): void {
    const lado = largura / 10;
    for (let coluna = 0; coluna < 2; coluna++) {
      for (let linha = 0; linha < 10; linha++) {
        const quadrado = caixa(lado, 0.4, lado, (coluna + linha) % 2 ? 0x111111 : 0xffffff);
        quadrado.position.set(inicio.x + 30 + coluna * lado, 0.2,
          inicio.y - largura / 2 + (linha + 0.5) * lado);
        this.cena.add(quadrado);
      }
    }
    for (const sinal of [-1, 1]) {
      const poste = caixa(8, 80, 8, 0xdddddd);
      poste.position.set(inicio.x + 40, 40, inicio.y + sinal * (largura / 2 + 10));
      this.cena.add(poste);
    }
    const faixa = caixa(8, 18, largura + 28, 0x5ae6c8);
    faixa.position.set(inicio.x + 40, 80, inicio.y);
    this.cena.add(faixa);
  }

  private criarArvores(pontos: THREE.Vector2[], meia: number): void {
    const copa = new THREE.ConeGeometry(18, 55, 8);
    const verde = material(0x1f5c38);
    for (let x = -1500; x <= 1500; x += 130) {
      for (let z = -1100; z <= 1100; z += 130) {
        // um deslocamento fixo, para não parecer uma grade
        const posicao = new THREE.Vector2(x + ((z * 7) % 61), z + ((x * 11) % 53));
        if (pontos.some((p, i) => distanciaDoTrecho(posicao, p, pontos[(i + 1) % pontos.length])
            < meia + 60)) continue;
        const arvore = new THREE.Mesh(copa, verde);
        arvore.position.set(posicao.x, 27, posicao.y);
        this.cena.add(arvore);
      }
    }
  }
}

function distanciaDoTrecho(p: THREE.Vector2, a: THREE.Vector2, b: THREE.Vector2): number {
  const ab = b.clone().sub(a);
  const t = Math.max(0, Math.min(1, p.clone().sub(a).dot(ab) / (ab.lengthSq() || 1)));
  return p.distanceTo(a.clone().addScaledVector(ab, t));
}

function material(cor: number): THREE.MeshLambertMaterial {
  return new THREE.MeshLambertMaterial({ color: cor });
}

function caixa(x: number, y: number, z: number, cor: number): THREE.Mesh {
  return new THREE.Mesh(new THREE.BoxGeometry(x, y, z), material(cor));
}

/** Carro original feito de blocos, com a frente apontada para +x. */
function criarCarro(cor: number): THREE.Group {
  const carro = new THREE.Group();
  const corpo = caixa(32, 6, 14, cor);
  corpo.position.y = 6;
  const cabine = caixa(12, 6, 10, 0x1c1430);
  cabine.position.set(-2, 12, 0);
  const aerofolio = caixa(5, 2, 18, cor);
  aerofolio.position.set(-15, 14, 0);
  const suporte = caixa(2, 5, 8, 0x222222);
  suporte.position.set(-15, 11, 0);
  carro.add(corpo, cabine, aerofolio, suporte);

  const pneu = new THREE.CylinderGeometry(4.5, 4.5, 4, 16);
  for (const [x, z] of [[10, 9], [10, -9], [-10, 9], [-10, -9]]) {
    const roda = new THREE.Mesh(pneu, material(0x111111));
    roda.rotation.x = Math.PI / 2;
    roda.position.set(x, 4.5, z);
    carro.add(roda);
  }
  return carro;
}
