import * as THREE from 'three';

// Constrói a carroceria de um carro a partir de medidas, sem arquivo 3D.
// A ideia é a de um modelista: cortes ao longo do comprimento, ligados por uma pele.
// Faróis, vidros, grades e vincos são desenhados em uma folha e projetados na lataria.
// Tudo em metros: frente em +x, altura em y, lados em z.

export type Linha = [number, number][];
type Dupla = [number, number]; // [frente, trás]

export interface Forma {
  comprimento: number;
  largura: number;
  raio: number;           // da roda
  eixos: Dupla;           // posição x das rodas
  vao: number;            // altura do chão
  capo: Linha;            // altura do capô, da cintura e da tampa, ao longo de x
  planta: Linha;          // meia largura ao longo de x (1 = largura toda)
  quina: number;          // 2 = redondo, 8 = quadrado
  coroa: number;          // quanto o capô cai do meio para os lados
  ombro?: Linha;          // altura da lateral ao longo de x; sem ela, acompanha o capô
  paralamas: Dupla;       // quanto o para-lama sobe acima do capô
  alarga: Dupla;          // quanto a caixa de roda salta para fora
  frente: Linha;          // recuo da frente conforme a altura
  tras: Linha;
  curva: Dupla;           // quanto a frente e a traseira são curvas vistas de cima
  teto: Linha;            // contorno da cabine, de trás para a frente
  cabine: number;         // meia largura na base dos vidros
  inclina: number;        // quanto os vidros laterais caem para dentro
}

const ESCALA = 409.6, FOLHA = [2048, 1536] as const;
const suave = (t: number) => { const u = Math.max(0, Math.min(1, t)); return u * u * (3 - 2 * u); };

/** Valor da linha em um ponto, passando liso pelos pontos dados e sem ondular. */
export function valor(linha: Linha, x: number): number {
  const fim = linha.length - 1;
  if (x <= linha[0][0]) return linha[0][1];
  if (x >= linha[fim][0]) return linha[fim][1];
  const i = linha.findIndex((p) => p[0] > x) - 1;
  const rampa = (k: number) => (linha[k + 1][1] - linha[k][1]) / (linha[k + 1][0] - linha[k][0]);
  const tangente = (k: number) => {
    if (k === 0) return rampa(0);
    if (k === fim) return rampa(fim - 1);
    const a = rampa(k - 1), b = rampa(k);
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  };
  const [x0, y0] = linha[i], [x1, y1] = linha[i + 1], d = x1 - x0, t = (x - x0) / d, t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * y0 + (t3 - 2 * t2 + t) * d * tangente(i) + (3 * t2 - 2 * t3) * y1 + (t3 - t2) * d * tangente(i + 1);
}

/** Liga os cortes em uma pele. Cada corte vai de um lado ao outro do carro. */
function pele(cortes: THREE.Vector3[][]): THREE.BufferGeometry {
  const n = cortes[0].length, indices: number[] = [];
  for (let i = 0; i + 1 < cortes.length; i++) {
    for (let k = 0; k + 1 < n; k++) {
      const a = i * n + k, b = a + 1, c = a + n, d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }
  const forma = new THREE.BufferGeometry().setFromPoints(cortes.flat()).setIndex(indices);
  forma.computeVertexNormals();
  return forma;
}

const espelhar = (meio: THREE.Vector3[]) => [
  ...meio.map((p) => new THREE.Vector3(p.x, p.y, -p.z)), ...meio.slice(0, -1).reverse()];

/** Quantos cortes e pontos a lataria tem. De longe, poucos bastam. */
export type Detalhe = 'alto' | 'medio' | 'baixo';
const MALHA = {
  alto: { passos: 170, tampa: 30, lados: 16, volta: 34, cabine: [110, 40] },
  medio: { passos: 64, tampa: 10, lados: 7, volta: 15, cabine: [44, 16] },
  baixo: { passos: 34, tampa: 5, lados: 4, volta: 9, cabine: [22, 9] },
};

function parteDeBaixo(f: Forma, detalhe: Detalhe): THREE.BufferGeometry {
  const ponta = f.comprimento / 2, raio = 0.09;
  const { passos, tampa, lados, volta } = MALHA[detalhe];
  const corte = (inicio: number, encolhe: number, miolo: number): THREE.Vector3[] => {
    const pontos: THREE.Vector3[] = [];
    // altura: 0 = soleira, 1 = meio da porta, 2 = capô; largo: 1 = lateral, 0 = meio do carro
    const por = (altura: number, largo: number) => {
      let x = inicio, y = 0, z = 0;
      // o recuo da frente depende da altura, que depende de onde o ponto caiu: repete até assentar
      for (let vez = 0; vez < 6; vez++) {
        const w = (f.largura / 2) * valor(f.planta, x) - encolhe;
        const centro = valor(f.capo, x), lateral = f.ombro ? valor(f.ombro, x) : centro;
        const topo = centro + (lateral - centro) * suave((largo - 0.3) / 0.55) - encolhe;
        const base = f.vao + encolhe * 0.6, meio = base + (topo - base) * 0.5;
        y = altura < 1 ? base + (meio - base) * altura : meio + (topo - meio) * (altura - 1);
        z = w * largo;
        const alto = suave((y - meio) / (topo - meio));
        const sobre = [0, 1].reduce((t, e) => t + f.paralamas[e] * Math.exp(-(((x - f.eixos[e]) / 0.42) ** 2)), 0);
        y += alto * (sobre * Math.exp(-(((largo - 0.8) / 0.2) ** 2)) - f.coroa * largo * largo);
        for (const e of [0, 1]) { // a caixa de roda salta em volta do pneu
          const d = Math.hypot(x - f.eixos[e], y - f.raio);
          z += f.alarga[e] * Math.exp(-(((d - f.raio * 1.1) / 0.17) ** 2)) * suave((largo - 0.6) / 0.3);
        }
        const noMeio = suave((f.eixos[0] - x) / 0.5) * suave((x - f.eixos[1]) / 0.5);
        z -= 0.012 * noMeio * Math.exp(-(((y - meio - 0.02) / 0.05) ** 2)) * suave((largo - 0.8) / 0.2); // vinco da porta
        y = base + (y - base) * miolo; // a tampa fecha até a borda de baixo
        z *= miolo;
        // o recuo se espalha por um trecho maior que ele mesmo; senão a lataria dobra sobre si
        const zz = Math.pow(Math.abs(z) / (f.largura / 2), 2.4);
        const naFrente = valor(f.frente, y) + f.curva[0] * zz, atras = valor(f.tras, y) + f.curva[1] * zz;
        const dF = Math.max(0.8, naFrente * 2.4), dT = Math.max(0.6, atras * 2.4);
        x = inicio - naFrente * suave((inicio - (ponta - dF)) / dF) + atras * suave((-inicio - (ponta - dT)) / dT);
      }
      pontos.push(new THREE.Vector3(x, y, z));
    };
    for (let k = 0; k < lados; k++) por(k / lados, 1 - 0.055 * (1 - k / lados) ** 2);
    for (let k = 0; k <= volta; k++) {
      const a = (k / volta) * Math.PI / 2;
      por(1 + Math.pow(Math.sin(a), 2 / f.quina), k === volta ? 0 : Math.pow(Math.cos(a), 2 / f.quina));
    }
    return espelhar(pontos);
  };
  const cortes: THREE.Vector3[][] = [];
  for (let k = 0; k < tampa; k++) cortes.push(corte(-ponta, raio, k / tampa));
  for (let k = 0; k <= 6; k++) { const a = (k / 6) * Math.PI / 2; cortes.push(corte(-ponta + raio * (1 - Math.cos(a)), raio * (1 - Math.sin(a)), 1)); }
  for (let k = 1; k < passos; k++) cortes.push(corte(-ponta + raio + (k / passos) * (f.comprimento - raio * 2), 0, 1));
  for (let k = 6; k >= 0; k--) { const a = (k / 6) * Math.PI / 2; cortes.push(corte(ponta - raio * (1 - Math.cos(a)), raio * (1 - Math.sin(a)), 1)); }
  for (let k = tampa - 1; k >= 0; k--) cortes.push(corte(ponta, raio, k / tampa));
  return pele(cortes);
}

function cabine(f: Forma, detalhe: Detalhe): THREE.BufferGeometry {
  const de = f.teto[0][0], ate = f.teto[f.teto.length - 1][0], [passos, volta] = MALHA[detalhe].cabine;
  const maior = Math.max(...f.teto.map((p) => p[1]));
  const cortes: THREE.Vector3[][] = [];
  for (let i = 0; i <= passos; i++) {
    const x = de + (i / passos) * (ate - de);
    const cintura = valor(f.capo, x) - 0.05, alto = Math.max(valor(f.teto, x) - cintura, 0.002);
    const pontos: THREE.Vector3[] = [];
    // a base estreita um pouco nas pontas, como um para-brisa curvo
    const borda = 1 - 0.1 * Math.max(0, 1 - (ate - x) / 0.5) ** 2 - 0.14 * Math.max(0, 1 - (x - de) / 0.6) ** 2;
    for (let k = 0; k <= volta; k++) {
      const a = (k / volta) * Math.PI / 2, y = alto * Math.pow(Math.sin(a), 2 / 5.5);
      const w = f.cabine * borda * (1 - (f.inclina * y) / (maior - 0.8));
      const z = k === volta ? 0 : w * Math.pow(Math.cos(a), 2 / 5.5);
      const curvo = 0.09 * (z / f.cabine) ** 2; // vidros da frente e de trás curvos
      const meio = (de + ate) / 2;
      pontos.push(new THREE.Vector3(x - curvo * Math.max(-1, Math.min(1, (x - meio) / 0.8)), cintura + y - 0.025 * (z / f.cabine) ** 2 * suave(alto / 0.3), z));
    }
    cortes.push(espelhar(pontos));
  }
  return pele(cortes);
}

/** Folha onde se desenham vidros, faróis e vincos. Como o carro é simétrico, só metade é desenhada. */
export class Folha {
  // Cada canal guarda uma coisa: vermelho = tom, verde = "não é lataria", azul = luz de freio.
  static readonly VIDRO = 'rgb(4,255,0)';
  static readonly FUME = 'rgb(48,255,20)';   // vidro claro, para carro escuro
  static readonly AMBAR = 'rgb(160,255,170)';
  static readonly RISCO = 'rgba(58,255,0,0.9)'; // vinco para carro escuro
  static readonly PRETO = 'rgb(16,255,0)';
  static readonly GRADE = 'rgb(28,255,0)';
  static readonly CROMO = 'rgb(150,255,0)';
  static readonly LENTE = 'rgb(122,255,0)';
  static readonly BRANCO = 'rgb(200,255,0)';
  static readonly FAROL = 'rgb(255,255,0)';
  static readonly LANTERNA = 'rgb(20,255,110)';
  static readonly FREIO = 'rgb(60,255,255)';
  static readonly VINCO = 'rgba(10,255,0,0.85)';

  readonly tela = document.createElement('canvas');
  private readonly c: CanvasRenderingContext2D;

  constructor() {
    [this.tela.width, this.tela.height] = FOLHA;
    this.c = this.tela.getContext('2d')!;
    this.c.fillStyle = 'rgb(0,0,0)';
    this.c.fillRect(0, 0, ...FOLHA);
    this.c.lineJoin = this.c.lineCap = 'round';
  }

  /** Escolhe a vista. Depois disso, as coordenadas são em metros. */
  private vista(x: number, y: number, largura: number, altura: number, origemX: number, desenhar: (c: CanvasRenderingContext2D) => void): void {
    this.c.save();
    this.c.beginPath();
    this.c.rect(x, y, largura, altura);
    this.c.clip();
    this.c.setTransform(ESCALA, 0, 0, -ESCALA, x + origemX * ESCALA, y + altura);
    desenhar(this.c);
    this.c.restore();
  }
  lado(d: (l: Lapis) => void): void { this.vista(0, 0, 2048, 560, 2.5, (c) => d(new Lapis(c))); }
  cima(d: (l: Lapis) => void): void { this.vista(0, 560, 2048, 436, 2.5, (c) => d(new Lapis(c))); } // y = distância do meio
  frente(d: (l: Lapis) => void): void { this.vista(0, 1000, 436, 536, 0, (c) => d(new Lapis(c))); }  // x = distância do meio
  tras(d: (l: Lapis) => void): void { this.vista(440, 1000, 436, 536, 0, (c) => d(new Lapis(c))); }
}

export class Lapis {
  constructor(private readonly c: CanvasRenderingContext2D) {}

  /** Polígono com cantos arredondados. */
  forma(cor: string, pontos: number[], canto = 0.02): this {
    const c = this.c, n = pontos.length / 2, p = (i: number): [number, number] => [pontos[(i % n) * 2], pontos[(i % n) * 2 + 1]];
    const meio = (i: number): [number, number] => [(p(i)[0] + p(i + 1)[0]) / 2, (p(i)[1] + p(i + 1)[1]) / 2];
    c.beginPath();
    c.moveTo(...meio(0));
    for (let i = 1; i <= n; i++) c.arcTo(...p(i), ...meio(i), canto);
    c.closePath();
    c.fillStyle = cor;
    c.fill();
    return this;
  }
  caixa(cor: string, x: number, y: number, largura: number, altura: number, canto = 0.012): this {
    return this.forma(cor, [x, y, x + largura, y, x + largura, y + altura, x, y + altura], canto);
  }
  linha(cor: string, espessura: number, pontos: number[]): this {
    const c = this.c;
    c.beginPath();
    c.moveTo(pontos[0], pontos[1]);
    for (let i = 2; i < pontos.length; i += 2) c.lineTo(pontos[i], pontos[i + 1]);
    c.strokeStyle = cor;
    c.lineWidth = espessura;
    c.stroke();
    return this;
  }
  circulo(cor: string, x: number, y: number, raio: number): this {
    this.c.beginPath();
    this.c.arc(x, y, raio, 0, Math.PI * 2);
    this.c.fillStyle = cor;
    this.c.fill();
    return this;
  }
  /** Lanterna redonda: aro aceso com miolo escuro. */
  lanterna(x: number, y: number, raio: number): this {
    return this.circulo(Folha.PRETO, x, y, raio * 1.18).circulo(Folha.FREIO, x, y, raio).circulo(Folha.LANTERNA, x, y, raio * 0.62).circulo(Folha.FREIO, x, y, raio * 0.25);
  }
}

/** Tinta do carro: lê a folha pela frente, pelo lado ou por cima, conforme a direção da superfície. */
export function pintura(folha: THREE.Texture, f: Forma, cor: number, aceso: boolean): THREE.MeshPhysicalMaterial {
  const mat = new THREE.MeshPhysicalMaterial({ color: cor, metalness: 0.5, roughness: 0.36, clearcoat: 1, clearcoatRoughness: 0.26 });
  mat.onBeforeCompile = (p) => {
    p.uniforms['folha'] = { value: folha };
    p.uniforms['rodas'] = { value: new THREE.Vector4(f.eixos[0], f.eixos[1], f.raio, f.raio * 1.09) };
    p.uniforms['aceso'] = { value: aceso ? 1 : 0.03 };
    p.vertexShader = p.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vLugar;\nvarying vec3 vRumo;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLugar = position;\nvRumo = normal;');
    p.fragmentShader = p.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vLugar; varying vec3 vRumo;
      uniform sampler2D folha; uniform vec4 rodas; uniform float aceso;
      vec4 desenho;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      if (abs(vLugar.z) > 0.5 && min(distance(vLugar.xy, vec2(rodas.x, rodas.z)), distance(vLugar.xy, vec2(rodas.y, rodas.z))) < rodas.w) discard;
      vec3 rumo = abs(vRumo); float dz = max(abs(vLugar.z), 0.012); vec2 onde;
      if (rumo.x > rumo.y && rumo.x > rumo.z) onde = vec2((vLugar.x > 0.0 ? 0.0 : 440.0) + min(dz, 1.05) * ${ESCALA}, 1536.0 - vLugar.y * ${ESCALA});
      else if (rumo.z > rumo.y) onde = vec2((vLugar.x + 2.5) * ${ESCALA}, 560.0 - vLugar.y * ${ESCALA});
      else onde = vec2((vLugar.x + 2.5) * ${ESCALA}, 996.0 - min(dz, 1.05) * ${ESCALA});
      desenho = textureGrad(folha, onde / vec2(2048.0, 1536.0), dFdx(vLugar.xy) * 0.2, dFdy(vLugar.xy) * 0.2);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(desenho.r * desenho.r), desenho.g);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      roughnessFactor = mix(roughnessFactor, desenho.r < 0.035 || (desenho.b > 0.05 && desenho.b < 0.1) ? 0.04 : 0.45, desenho.g);`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
      metalnessFactor = mix(metalnessFactor, desenho.r > 0.45 && desenho.r < 0.7 ? 1.0 : 0.0, desenho.g);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      totalEmissiveRadiance += aceso * desenho.g * (vec3(0.95, 0.97, 1.0) * 1.7 * smoothstep(0.88, 0.98, desenho.r) + vec3(2.6, 0.05 + 0.6 * smoothstep(0.5, 0.6, desenho.r), 0.02) * desenho.b * desenho.b);`);
  };
  return mat;
}

export function construirForma(f: Forma, detalhe: Detalhe): THREE.BufferGeometry[] {
  return [parteDeBaixo(f, detalhe), cabine(f, detalhe)];
}

/** O escuro por dentro: caixas de roda e assoalho. */
export function porDentro(f: Forma): THREE.BufferGeometry[] {
  const formas: THREE.BufferGeometry[] = [];
  f.eixos.forEach((x, e) => {
    const w = f.largura / 2 + f.alarga[e] * 0.9;
    for (const z of [-1, 1]) {
      formas.push(new THREE.CylinderGeometry(f.raio * 1.14, f.raio * 1.14, 0.34, 28, 1, true).rotateX(Math.PI / 2).translate(x, f.raio, z * (w - 0.21)));
      formas.push(new THREE.CircleGeometry(f.raio * 1.14, 28).rotateY(z > 0 ? 0 : Math.PI).translate(x, f.raio, z * (w - 0.38)));
    }
  });
  for (const forma of formas) { // nada da caixa de roda aparece abaixo da soleira
    const p = forma.attributes['position'];
    for (let i = 0; i < p.count; i++) p.setY(i, Math.max(p.getY(i), f.vao));
  }
  formas.push(new THREE.BoxGeometry(f.comprimento - 1, 0.1, f.largura - 0.75).translate(0, f.vao + 0.06, 0));
  formas.push(new THREE.BoxGeometry(f.eixos[0] - f.eixos[1] - f.raio * 2.4, 0.07, f.largura - 0.08).translate((f.eixos[0] + f.eixos[1]) / 2, f.vao + 0.015, 0));
  return formas;
}

/** Roda para ver de longe: pneu e calota, com umas cem vezes menos triângulos. */
export function rodaSimples(raio: number): { material: string; forma: THREE.BufferGeometry }[] {
  const torno = (pontos: number[][], lados: number) =>
    new THREE.LatheGeometry(pontos.map(([r, z]) => new THREE.Vector2(r * raio, z)), lados).rotateX(Math.PI / 2);
  return [
    { material: 'preto', forma: torno([[0.7, -0.1], [0.95, -0.1], [1, -0.07], [1, 0.07], [0.95, 0.1], [0.7, 0.1], [0.66, 0.05]], 18) },
    { material: 'metal', forma: torno([[0.68, 0.06], [0.6, 0.04], [0.2, 0.05], [0, 0.06]], 10) },
  ];
}

/** Roda de borda funda: cinco raios escuros e borda polida. Gira em torno de z, com a face para +z. */
export function rodaFunda(raio: number): { material: string; forma: THREE.BufferGeometry }[] {
  const torno = (pontos: number[][]) =>
    new THREE.LatheGeometry(pontos.map(([r, z]) => new THREE.Vector2(r * raio, z)), 48).rotateX(Math.PI / 2);
  const partes: { material: string; forma: THREE.BufferGeometry }[] = [
    { material: 'preto', forma: torno([[0.74, -0.1], [0.88, -0.108], [0.97, -0.1], [1, -0.082], [1, 0.082], [0.97, 0.1], [0.88, 0.108], [0.74, 0.1]]) },
    { material: 'metal', forma: torno([[0.77, 0.1], [0.765, 0.109], [0.735, 0.109], [0.72, 0.1], [0.7, 0.04], [0.64, 0.032]]) },
    { material: 'preto', forma: torno([[0.7, 0.03], [0.7, -0.1]]) },
    { material: 'metal', forma: torno([[0.1, -0.02], [0.52, -0.02], [0.52, -0.04]]) }, // disco de freio
    { material: 'aro', forma: torno([[0.21, 0], [0.19, 0.036], [0.12, 0.04], [0.1, 0.05], [0, 0.05]]) },
  ];
  for (let i = 0; i < 5; i++) {
    const raioDaRoda = new THREE.Shape();
    raioDaRoda.moveTo(0.1 * raio, -0.13 * raio).lineTo(0.68 * raio, -0.085 * raio).lineTo(0.68 * raio, 0.085 * raio).lineTo(0.1 * raio, 0.13 * raio);
    const forma = new THREE.ExtrudeGeometry(raioDaRoda, { depth: 0.018, bevelSize: 0.005, bevelThickness: 0.006, bevelSegments: 2 });
    partes.push({ material: 'aro', forma: forma.translate(0, 0, 0.012).rotateZ((i / 5) * Math.PI * 2) });
  }
  for (let i = 0; i < 25; i++) { // parafusos da borda
    const a = (i / 25) * Math.PI * 2;
    partes.push({ material: 'metal', forma: new THREE.CylinderGeometry(0.004, 0.004, 0.008, 6).rotateX(Math.PI / 2).translate(Math.cos(a) * 0.675 * raio, Math.sin(a) * 0.675 * raio, 0.04) });
  }
  return partes;
}
