import * as THREE from 'three';
import { Peca, distancia, repetir, sorteio, textura } from './formas';
import { Poste, luzNoChao } from './luzes';
import { BEIRA, Ruas } from './ruas';

// Prédios, lojas, letreiros e postes. Um metro vale 8 unidades.

const JANELA = 28, ANDAR = 24, LADRILHO = 16; // cada imagem de fachada tem 16 por 16 janelas
const FRENTE = 64; // distância mínima entre o asfalto e um prédio

/** Junta muitas caixas em uma malha só, com janelas sempre do mesmo tamanho. */
class Blocos {
  private readonly p: number[] = [];
  private readonly n: number[] = [];
  private readonly uv: number[] = [];
  private readonly cor: number[] = [];

  constructor(private readonly u: number, private readonly v: number) { }

  caixa(x: number, z: number, giro: number, largura: number, fundo: number,
        de: number, ate: number, tom: THREE.Color, semente: number, teto = false): void {
    const c = Math.cos(giro), s = Math.sin(giro);
    const canto = (a: number, b: number) => [x + a * c + b * s, z - a * s + b * c];
    const l = largura / 2, f = fundo / 2;
    const cantos = [canto(-l, f), canto(l, f), canto(l, -f), canto(-l, -f)];
    const pulo = Math.floor(semente * LADRILHO) / LADRILHO;
    for (let i = 0; i < 4 && !teto; i++) {
      const [ax, az] = cantos[i], [bx, bz] = cantos[(i + 1) % 4];
      const comprimento = i % 2 ? fundo : largura;
      const u0 = pulo + i * 0.25, u1 = u0 + Math.round((comprimento / this.u) * LADRILHO) / LADRILHO;
      const v0 = this.v < 50 ? 0 : pulo, v1 = v0 + (ate - de) / this.v;
      const nx = (bz - az) / -comprimento, nz = (bx - ax) / comprimento;
      this.quadro([ax, de, az, bx, de, bz, bx, ate, bz, ax, ate, az], [-nx, 0, nz], [u0, v0, u1, v0, u1, v1, u0, v1], tom);
    }
    if (teto) {
      const [a, b, d, e] = cantos;
      this.quadro([a[0], ate, a[1], b[0], ate, b[1], d[0], ate, d[1], e[0], ate, e[1]], [0, 1, 0], [0, 0, 1, 0, 1, 1, 0, 1], tom);
    }
  }

  private quadro(p: number[], n: number[], uv: number[], tom: THREE.Color): void {
    for (const i of [0, 1, 2, 0, 2, 3]) {
      this.p.push(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]);
      this.n.push(...n);
      this.uv.push(uv[i * 2], uv[i * 2 + 1]);
      this.cor.push(tom.r, tom.g, tom.b);
    }
  }

  montar(cena: THREE.Scene, mat: THREE.MeshStandardMaterial): void {
    const forma = new THREE.BufferGeometry();
    forma.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    forma.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    forma.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    forma.setAttribute('color', new THREE.Float32BufferAttribute(this.cor, 3));
    mat.vertexColors = true;
    cena.add(new THREE.Mesh(forma, mat));
  }
}

const LUZ_DE_CASA = ['#ffd79a', '#ffc274', '#ffe9c8', '#fff4e0', '#cfe2ff', '#ffb45e'];

/** Desenha a fachada duas vezes: como ela é, e só o que está aceso. */
function fachada(tipo: number): THREE.MeshStandardMaterial {
  const px = 64, lado = px * LADRILHO;
  const desenhar = (aceso: boolean) => (c: CanvasRenderingContext2D) => {
    c.fillStyle = aceso ? '#000' : ['#b9b2a6', '#4a5058', '#a89c8c'][tipo];
    c.fillRect(0, 0, lado, lado);
    for (let a = 0; a < LADRILHO; a++) {
      const andarAceso = sorteio(a * 7.3 + tipo) < 0.3; // escritório acende o andar todo
      for (let j = 0; j < LADRILHO; j++) {
        const x = j * px, y = a * px, sorte = sorteio(a * 31.7 + j * 5.1 + tipo * 91);
        const ligada = tipo === 1 ? andarAceso ? sorte < 0.8 : sorte < 0.1 : sorte < 0.38;
        const [mx, my, w, h] = [[7, 16, 50, 34], [2, 10, 60, 44], [15, 14, 34, 34]][tipo];
        if (!aceso) {
          c.fillStyle = tipo === 1 ? '#1a222c' : '#20262d';
          c.fillRect(x + mx, y + my, w, h);
          c.fillStyle = 'rgba(0,0,0,.35)';
          c.fillRect(x, y + 60, px, 4); // sombra da laje
          if (tipo === 1) { c.fillStyle = '#6d747d'; c.fillRect(x, y + 56, px, 5); c.fillRect(x, y, 3, px); c.fillRect(x + 32, y, 2, px); }
          if (tipo === 0) { c.fillStyle = '#d8d2c6'; c.fillRect(x + 2, y + 44, 60, 12); } // varanda
          if (tipo === 2 && sorte > 0.6) { c.fillStyle = '#d5d5d2'; c.fillRect(x + 22, y + 49, 20, 10); } // ar-condicionado
          continue;
        }
        if (!ligada) continue;
        const cor = LUZ_DE_CASA[Math.floor(sorteio(a * 3.3 + j * 11.9 + tipo) * (tipo === 1 ? 5 : 6))];
        c.globalAlpha = 0.35 + sorteio(a + j * 17.3) * 0.65;
        c.fillStyle = cor;
        c.fillRect(x + mx, y + my, w, h);
        c.globalAlpha = 0.55; // cortina, móveis e caixilho
        c.fillStyle = '#1a0f06';
        if (sorteio(a * 2.1 + j) < 0.5) c.fillRect(x + mx, y + my, w * (0.2 + sorteio(j * 9 + a) * 0.35), h);
        c.fillRect(x + mx, y + my + h * 0.72, w * 0.9, h * 0.28 * sorteio(a * 13 + j));
        c.fillRect(x + mx + w / 2 - 1, y + my, 2, h);
        if (tipo === 0) { c.globalAlpha = 1; c.fillStyle = '#000'; c.fillRect(x + 2, y + 44, 60, 12); }
        c.globalAlpha = 1;
      }
    }
  };
  const [map, emissiveMap] = [false, true].map((aceso) => {
    const t = textura(lado, lado, desenhar(aceso));
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    return t;
  });
  return new THREE.MeshStandardMaterial({
    map, emissiveMap, emissive: 0xffffff, emissiveIntensity: 1.15, roughness: tipo === 1 ? 0.4 : 0.85, envMapIntensity: 0.3 });
}

// nomes inventados, com piada interna sobre as ferramentas do projeto
const LOJAS = ['PADARIA FAÍSCA', 'CAFÉ DO KAFKA', 'BAR DO COELHO', 'FARMÁCIA', 'SUCOS TROPICAL', 'BANCA DO LOG', 'PIZZARIA THREAD', 'MERCADINHO'];
const LETREIROS = ['HOTEL', 'KAFKA', 'BAR', 'COELHO', 'CINE', 'JAVA', 'SAMBA', 'FAÍSCA'];
const NEON = ['#ff4d6d', '#5ae6ff', '#ffc13d', '#8dff7a', '#ff7ae0', '#ff8a3d', '#7aa2ff', '#5ae6c8'];

function terreo(): THREE.MeshStandardMaterial {
  const desenhar = (aceso: boolean) => (c: CanvasRenderingContext2D) => {
    LOJAS.forEach((nome, i) => {
      const x = i * 256;
      c.fillStyle = aceso ? '#000' : '#3a3632';
      c.fillRect(x, 0, 256, 192);
      const vitrine = c.createLinearGradient(0, 60, 0, 180);
      vitrine.addColorStop(0, i % 3 === 1 ? '#dfeaff' : '#ffe2ae');
      vitrine.addColorStop(1, i % 3 === 1 ? '#5d6f90' : '#a5702f');
      c.fillStyle = i === 5 && aceso ? '#000' : aceso ? vitrine : '#22262b';
      c.fillRect(x + 12, 62, 232, 122);
      c.fillStyle = aceso ? 'rgba(10,6,2,.75)' : '#17181a'; // prateleiras, porta e gente lá dentro
      for (let k = 0; k < 9; k++) c.fillRect(x + 18 + k * 25, 184 - 25 - sorteio(i * 9 + k) * 45, 13, 70);
      for (let k = 0; k < 4; k++) c.fillRect(x + 12 + k * 77, 62, 3, 122);
      c.fillStyle = aceso ? '#0a0a0c' : '#1b1b20';
      c.fillRect(x + 6, 12, 244, 42);
      c.fillStyle = NEON[i];
      c.font = 'bold 25px sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(nome, x + 128, 34);
    });
  };
  const [map, emissiveMap] = [false, true].map((aceso) => {
    const t = textura(2048, 192, desenhar(aceso));
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    return t;
  });
  return new THREE.MeshStandardMaterial({ map, emissiveMap, emissive: 0xffffff, emissiveIntensity: 1.1, roughness: 0.6, envMapIntensity: 0.3 });
}

export function criarCidade(cena: THREE.Scene, pontos: THREE.Vector2[], meia: number, praia: number, ruas: Ruas): void {
  const fachadas = [0, 1, 2].map(() => new Blocos(JANELA * LADRILHO, ANDAR * LADRILHO));
  const lojas = new Blocos(112 * LOJAS.length, 39);
  const lajes = new Blocos(1, 1);
  const ocupados: { x: number; z: number; ex: number; ez: number }[] = [];
  const neons: { x: number; z: number; giro: number; y: number; qual: number }[] = [];
  const tons = [0xffffff, 0xf0dcc4, 0xd9e2ea, 0xe8c9b0, 0xcfd6c8].map((c) => new THREE.Color(c));

  const construir = (x: number, z: number, giro: number, colunas: number, fileiras: number,
                     andares: number, semente: number, naRua: boolean): boolean => {
    const l = colunas * JANELA, f = fileiras * JANELA, r = Math.hypot(l, f) / 2;
    if (z + f / 2 > praia - 150) return false;
    const deLado = Math.abs(Math.sin(giro)) > 0.5; // largura e fundo trocam de eixo
    if (!ruas.livre(x, z, (deLado ? f : l) / 2, (deLado ? l : f) / 2)) return false;
    const centro = new THREE.Vector2(x, z);
    const longe = distancia(centro, pontos);
    if (longe < meia + FRENTE) return false;
    if (longe < meia + FRENTE + r) {
      const c = Math.cos(giro), s = Math.sin(giro);
      for (const a of [-l / 2, 0, l / 2]) for (const b of [-f / 2, f / 2]) {
        if (distancia(new THREE.Vector2(x + a * c + b * s, z - a * s + b * c), pontos) < meia + FRENTE - 4) return false;
      }
    }
    const ex = (deLado ? f : l) / 2, ez = (deLado ? l : f) / 2;
    if (ocupados.some((o) => Math.abs(o.x - x) < o.ex + ex + 1 && Math.abs(o.z - z) < o.ez + ez + 1)) return false;
    // no fim da reta tudo é baixo, para o morro com a estátua aparecer
    if (x > 1250 && z > 0) andares = Math.min(andares, 3);
    ocupados.push({ x, z, ex, ez });
    const tom = tons[Math.floor(semente * tons.length)], base = naRua ? 36 : 0, topo = base + andares * ANDAR;
    fachadas[Math.floor(semente * 97) % 3].caixa(x, z, giro, l, f, base, topo, tom, sorteio(semente * 50));
    if (naRua) lojas.caixa(x, z, giro, l + 3, f + 3, -3, 36, tons[0], Math.floor(semente * 8) / 8);
    lajes.caixa(x, z, giro, l, f, 0, topo, tons[0], 0, true);
    if (andares > 5) { // casa de máquinas no terraço
      lajes.caixa(x, z, giro, l * 0.4, f * 0.4, topo, topo + 22, tons[0], 0);
      lajes.caixa(x, z, giro, l * 0.4, f * 0.4, topo, topo + 22, tons[0], 0, true);
    }
    return true;
  };

  // primeira fileira: de frente para a rua, com lojas embaixo
  let n = 0;
  pontos.forEach((p, i) => {
    const trecho = pontos[(i + 1) % pontos.length].clone().sub(p);
    const comprimento = trecho.length();
    const angulo = Math.atan2(trecho.y, trecho.x);
    if (comprimento < 200) return; // nas esquinas os prédios vêm do preenchimento abaixo
    for (let s = -300; s < comprimento + 300; s += 8) {
      for (const lado of [-1, 1]) {
        n++;
        const colunas = sorteio(n) < 0.45 ? 4 : 8, fileiras = 4; // múltiplos de uma loja
        const d = meia + FRENTE + (fileiras * JANELA) / 2 + 2;
        const x = p.x + Math.cos(angulo) * s - Math.sin(angulo) * d * lado;
        const z = p.y + Math.sin(angulo) * s + Math.cos(angulo) * d * lado;
        const andares = 4 + Math.floor(Math.pow(sorteio(n + 0.2), 1.5) * 10);
        if (!construir(x, z, -angulo, colunas, fileiras, andares, sorteio(n + 0.8), true)) continue;
        const beira = d - (fileiras * JANELA) / 2;
        luzNoChao.pintar(x + Math.sin(angulo) * (d - beira + 25) * lado, z - Math.cos(angulo) * (d - beira + 25) * lado,
          110, sorteio(n) < 0.6 ? 0xffc070 : 0x9fc4ff, 0.28);
        if (sorteio(n + 0.6) < 0.5) {
          neons.push({ x: x + Math.sin(angulo) * (d - beira + 12) * lado, z: z - Math.cos(angulo) * (d - beira + 14) * lado,
            giro: Math.atan2(-Math.cos(angulo), -Math.sin(angulo)), y: 88 + sorteio(n + 0.4) * 30, qual: n % LETREIROS.length });
        }
      }
    }
  });

  // o resto do bairro: primeiro prédios grandes, depois menores nas sobras
  for (const [colunas, fileiras, passo, loja] of [[8, 4, 60, 1], [4, 4, 40, 1], [4, 4, 90, 0]] as const) {
    for (let x = -3700; x <= 3700; x += passo) {
      for (let z = -2500; z < praia; z += passo) {
        n++;
        const perto = Math.abs(x) < 2500 && z > -1700;
        if (!loja === perto) continue;
        const andares = 4 + Math.floor(Math.pow(sorteio(n + 0.2), 2) * 13) + (z < -1300 ? 4 : 0);
        construir(x, z, sorteio(n) < 0.5 ? 0 : Math.PI / 2, colunas, fileiras, andares, sorteio(n + 0.8), !!loja);
      }
    }
  }

  fachadas.forEach((b, i) => b.montar(cena, fachada(i)));
  lojas.montar(cena, terreo());
  lajes.montar(cena, new THREE.MeshStandardMaterial({ color: 0x3a3d42, roughness: 1, side: THREE.DoubleSide }));
  letreiros(cena, neons);
}

/** Letreiros verticais, virados para quem vem dirigindo. */
function letreiros(cena: THREE.Scene, neons: { x: number; z: number; giro: number; y: number; qual: number }[]): void {
  LETREIROS.forEach((texto, qual) => {
    const altura = texto.length * 56 + 40;
    const map = textura(96, altura, (c) => {
      c.fillStyle = '#0b0a10';
      c.fillRect(0, 0, 96, altura);
      c.strokeStyle = c.fillStyle = NEON[qual];
      c.lineWidth = 5;
      c.strokeRect(7, 7, 82, altura - 14);
      c.font = 'bold 52px sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      [...texto].forEach((letra, i) => c.fillText(letra, 48, 50 + i * 56));
    });
    const mat = new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide });
    mat.color.setScalar(1.7); // acima de 1: o brilho vaza em volta
    const h = altura / 5;
    repetir(cena, new THREE.BoxGeometry(96 / 5, h, 3), mat,
      neons.filter((l) => l.qual === qual).map((l) => ({ x: l.x, y: l.y + h / 2 - 30, z: l.z, giro: l.giro })));
  });
}

/** Postes na beira da calçada, com o braço sobre a rua. Devolve onde está cada lâmpada. */
export function criarPostes(cena: THREE.Scene, pontos: THREE.Vector2[], meia: number, praia: number, ruas: Ruas): Poste[] {
  const postes: Poste[] = [];
  const colunas: Peca[] = [], bracos: Peca[] = [], lampadas: Peca[] = [];
  const por = (x: number, z: number, giro: number, braco: number, cor: number, forca = 0.8) => {
    // o braço sai do poste na direção de "giro"
    const bx = x + Math.cos(giro) * braco, bz = z - Math.sin(giro) * braco;
    colunas.push({ x, y: 38, z });
    bracos.push({ x: (x + bx) / 2, y: 76, z: (z + bz) / 2, giro, escala: new THREE.Vector3(braco, 1, 1) });
    lampadas.push({ x: bx, y: 74.5, z: bz, giro, cor });
    postes.push({ x: bx, z: bz, cor });
    luzNoChao.pintar(bx, bz, 180, cor, forca);
  };
  let falta = 60, lado = 1;
  pontos.forEach((p, i) => {
    const trecho = pontos[(i + 1) % pontos.length].clone().sub(p);
    const comprimento = trecho.length(), angulo = Math.atan2(trecho.y, trecho.x);
    for (; falta < comprimento; falta += 150) {
      const d = meia + BEIRA, c = Math.cos(angulo), s = Math.sin(angulo);
      const x = p.x + c * falta - s * d * lado, z = p.y + s * falta + c * d * lado;
      if (distancia(new THREE.Vector2(x, z), pontos) > meia + BEIRA - 3 && !ruas.naTransversal(x, z, 4)) {
        por(x, z, Math.atan2(c * lado, s * lado), 42, sorteio(i + falta) < 0.8 ? 0xffb765 : 0xe4ecff);
      }
      lado = -lado;
    }
    falta -= comprimento;
  });
  for (let x = -2700; x < 2700; x += 210) por(x, praia + 128, -Math.PI / 2, 26, 0xeaf0ff, 0.4); // orla

  const ferro = new THREE.MeshStandardMaterial({ color: 0x4b5057, roughness: 0.5, metalness: 0.6 });
  repetir(cena, new THREE.CylinderGeometry(0.9, 1.5, 76, 8), ferro, colunas);
  repetir(cena, new THREE.BoxGeometry(1, 1.2, 1.2), ferro, bracos);
  const luz = new THREE.MeshBasicMaterial();
  luz.color.setScalar(7);
  repetir(cena, new THREE.BoxGeometry(9, 1.2, 3.4), luz, lampadas);
  return postes;
}
