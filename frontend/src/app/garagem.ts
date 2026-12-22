import * as THREE from 'three';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { Folha, Forma, Lapis, Linha, valor } from './carroceria';

// Os carros do jogo. São desenhos nossos, inspirados no estilo de clássicos conhecidos,
// sem nome, logotipo ou arquivo das marcas. A dirigibilidade é igual para todos.

type Tipo = 'pintura' | 'detalhe' | 'metal' | 'farol' | 'freio' | 'preto';
export interface Extra { forma: THREE.BufferGeometry; material: Tipo }

export interface Projeto {
  nome: string;
  estilo: string;
  cor: number;
  aro: number;
  rodaFunda?: boolean;
  forma?: Forma; // sem forma, usa o modelo do arquivo
  desenhar?: (folha: Folha) => void;
  extras?: (f: Forma) => Extra[];
}

const { VIDRO, PRETO, GRADE, CROMO, LENTE, FUME, AMBAR, RISCO, BRANCO, FAROL, LANTERNA, FREIO, VINCO } = Folha;

// ---- peças que vários carros usam ----

const cubo = (material: Tipo, x: number, y: number, z: number, cx: number, cy: number, cz: number): Extra =>
  ({ material, forma: new THREE.BoxGeometry(cx, cy, cz).translate(x, y, z) });

const dosDoisLados = (fazer: (lado: number) => Extra[]) => [-1, 1].flatMap(fazer);

function asa(material: Tipo, x: number, y: number, envergadura: number, corda: number, inclinacao = 0.12): Extra {
  const perfil = new THREE.Shape();
  perfil.moveTo(-corda / 2, 0.02);
  perfil.quadraticCurveTo(corda * 0.1, -0.03, corda / 2, 0);
  perfil.quadraticCurveTo(corda * 0.1, 0.045, -corda / 2, 0.035);
  return { material, forma: new THREE.ExtrudeGeometry(perfil, { depth: envergadura, bevelEnabled: false })
    .translate(0, 0, -envergadura / 2).rotateZ(-inclinacao).translate(x, y, 0) };
}

function aerofolio(f: Forma, x: number, alto: number, envergadura: number, material: Tipo = 'pintura'): Extra[] {
  const base = valor(f.capo, x);
  return [asa(material, x, base + alto, envergadura, 0.26), ...dosDoisLados((l) => [
    cubo(material, x + 0.02, base + alto / 2 - 0.02, l * envergadura * 0.36, 0.13, alto + 0.04, 0.03),
    cubo(material, x, base + alto + 0.01, l * envergadura / 2, 0.28, 0.09, 0.02)])];
}

function escapes(f: Forma, y: number, zs: number[], raio = 0.045): Extra[] {
  const x = -f.comprimento / 2 + 0.13;
  return dosDoisLados((l) => zs.flatMap((z): Extra[] => [
    { material: 'metal', forma: new THREE.CylinderGeometry(raio, raio, 0.2, 18, 1, true).rotateZ(Math.PI / 2).translate(x, y, l * z) },
    { material: 'preto', forma: new THREE.CircleGeometry(raio * 0.95, 18).rotateY(-Math.PI / 2).translate(x - 0.07, y, l * z) }]));
}

function espelhos(f: Forma, x: number, material: Tipo = 'pintura'): Extra[] {
  const y = valor(f.capo, x) + 0.1;
  return dosDoisLados((l) => [
    { material, forma: new THREE.SphereGeometry(0.1, 18, 12).scale(0.6, 0.62, 1).translate(x, y, l * (f.cabine + 0.13)) },
    cubo('preto', x + 0.01, y - 0.05, l * (f.cabine + 0.03), 0.05, 0.03, 0.14)]);
}

function farolRedondo(x: number, y: number, z: number, raio: number, tomba = 0): Extra[] {
  return dosDoisLados((l): Extra[] => {
    const por = (g: THREE.BufferGeometry) => g.rotateZ(-Math.PI / 2 + tomba).translate(x, y, l * z);
    return [
      { material: 'metal', forma: por(new THREE.TorusGeometry(raio, 0.014, 10, 30).rotateX(Math.PI / 2)) },
      { material: 'pintura', forma: por(new THREE.CylinderGeometry(raio, raio * 1.1, 0.16, 30, 1, true).translate(0, -0.08, 0)) },
      { material: 'farol', forma: por(new THREE.SphereGeometry(raio * 1.25, 24, 8, 0, Math.PI * 2, 0, 0.9).scale(1, 0.4, 1).translate(0, -raio * 0.3, 0)) }];
  });
}

/** Lâmina embaixo do para-choque, acompanhando a curva da frente. */
function labio(f: Forma): Extra {
  const meia = f.largura / 2 * 0.9, ponta = f.comprimento / 2 - valor(f.frente, f.vao) + 0.02;
  const chapa = new THREE.Shape();
  for (let i = 0; i <= 24; i++) {
    const z = meia * (i / 12 - 1), x = ponta - f.curva[0] * Math.pow(Math.abs(z) / (f.largura / 2), 2.4) - 0.05 * Math.pow(Math.abs(z) / meia, 8);
    if (i) chapa.lineTo(x, z); else chapa.moveTo(x, z);
  }
  chapa.lineTo(ponta - 0.75, meia).lineTo(ponta - 0.75, -meia);
  return { material: 'detalhe', forma: new THREE.ExtrudeGeometry(chapa, { depth: 0.025, bevelEnabled: false }).rotateX(Math.PI / 2).translate(0, f.vao + 0.01, 0) };
}

/** Para-choque cromado que abraça a frente (1) ou a traseira (-1), acompanhando a curva da lataria. */
function paraChoque(f: Forma, ponta: 1 | -1, y: number, alto: number, salta: number): Extra {
  const meia = f.largura / 2 + 0.02, curva = f.curva[ponta > 0 ? 0 : 1], chapa = new THREE.Shape();
  const borda = (z: number, dentro: number) => f.comprimento / 2 + salta - dentro - curva * Math.pow(Math.abs(z) / meia, 2.4) - 0.07 * Math.pow(Math.abs(z) / meia, 10);
  for (let i = 0; i <= 40; i++) {
    const z = meia * (i / 20 - 1);
    if (i) chapa.lineTo(borda(z, 0), z); else chapa.moveTo(borda(z, 0), z);
  }
  chapa.lineTo(borda(meia, 0.34), meia).lineTo(borda(meia, 0.34), meia - 0.05);
  for (let i = 39; i > 0; i--) { const z = (meia - 0.05) * (i / 20 - 1); chapa.lineTo(borda(z, 0.14), z); }
  chapa.lineTo(borda(meia, 0.34), 0.05 - meia).lineTo(borda(meia, 0.34), -meia);
  const forma = toCreasedNormals(new THREE.ExtrudeGeometry(chapa, { depth: alto, bevelSize: 0.03, bevelThickness: 0.035, bevelSegments: 5 }), 0.7)
    .rotateX(Math.PI / 2).translate(0, y + alto, 0);
  return { material: 'metal', forma: ponta > 0 ? forma : forma.rotateY(Math.PI) };
}
/** Retrovisor antigo: um disco cromado em uma haste fina. */
const retrovisores = (f: Forma, x: number) => dosDoisLados((l) => [
  { material: 'metal', forma: new THREE.SphereGeometry(0.065, 20, 14).scale(0.5, 1, 1).translate(x, valor(f.capo, x) + 0.11, l * (f.cabine + 0.1)) },
  cubo('metal', x + 0.01, valor(f.capo, x) + 0.05, l * (f.cabine + 0.08), 0.018, 0.09, 0.018)]);
const arcoDaRoda = (l: Lapis, f: Forma) => f.eixos.forEach((x) => l.linha(CROMO, 0.014,
  Array.from({ length: 25 }, (_, i) => (i / 24) * Math.PI).flatMap((a) => [x + Math.cos(a) * f.raio * 1.13, f.raio + Math.sin(a) * f.raio * 1.13])));

/** Vidros vistos de cima e placa: iguais em todos, mudando só as posições. */
function vidros(p: Folha, parabrisa: [number, number], traseiro: [number, number], base: number, topo: number, vidro: string = VIDRO): void {
  p.cima((l) => {
    const [a, b] = parabrisa, [c, d] = traseiro;
    l.forma(vidro, [a, -0.2, b, -0.2, b, base, a, topo], 0.05);
    if (d > c) l.forma(vidro, [c, -0.2, d, -0.2, d, topo, c, base * 0.92], 0.05);
  });
}
/** Janela lateral com moldura e colunas. */
function janela(l: Lapis, pontos: number[], colunas: number[][] = [], vidro: string = VIDRO): void {
  l.forma(vidro, pontos, 0.03);
  for (const c of colunas) l.linha(PRETO, 0.045, c);
}
const capoAberto = (l: Lapis, de: number, ate: number, largura: number) =>
  l.linha(VINCO, 0.009, [de, largura * 0.96, (de + ate) / 2, largura, ate, largura * 0.8, ate + 0.02, 0]);

// ---- os carros ----

const planta = (frente: number, tras: number, L: number): Linha =>
  [[-L / 2, tras], [-L / 2 + 0.45, (tras + 2) / 3], [-L / 2 + 1, 1], [L / 2 - 1.2, 1], [L / 2 - 0.5, (frente + 2) / 3], [L / 2, frente]];

const ANTILOPE: Forma = {
  comprimento: 5, largura: 1.92, raio: 0.34, eixos: [1.6, -1.22], vao: 0.19, quina: 9, coroa: 0.025,
  capo: [[-2.5, 0.8], [-2, 0.87], [-1.2, 0.9], [0, 0.88], [1, 0.9], [1.8, 0.87], [2.5, 0.8]],
  ombro: [[-2.5, 0.8], [-1.9, 0.9], [-1.2, 0.95], [-0.5, 0.9], [0.3, 0.87], [1.2, 0.9], [2, 0.88], [2.5, 0.81]],
  planta: planta(0.96, 0.93, 5), paralamas: [0.01, 0.02], alarga: [0.012, 0.02],
  frente: [[0.19, 0.16], [0.36, 0.05], [0.5, 0.07], [0.72, 0.05], [0.84, 0]], tras: [[0.19, 0.18], [0.4, 0.04], [0.7, 0.03], [0.85, 0]], curva: [0.15, 0.08],
  teto: [[-1.86, 0.87], [-1.45, 1.08], [-1.08, 1.27], [-0.75, 1.32], [-0.1, 1.34], [0.22, 1.31], [0.56, 1.11], [0.92, 0.87]], cabine: 0.79, inclina: 0.16,
};

export const GARAGEM: Projeto[] = [
  {
    nome: 'Kaiju R35', estilo: 'Lenda japonesa', cor: 0x8d959f, aro: 0x3a3d42,
    forma: {
      comprimento: 4.67, largura: 1.9, raio: 0.355, eixos: [1.42, -1.36], vao: 0.15, quina: 5, coroa: 0.05,
      capo: [[-2.33, 0.97], [-1.7, 1.01], [-1, 0.98], [0, 0.94], [0.85, 0.95], [1.5, 0.87], [2.05, 0.76], [2.33, 0.66]],
      planta: planta(0.9, 0.93, 4.67), paralamas: [0.05, 0.02], alarga: [0.035, 0.05],
      frente: [[0.15, 0.06], [0.35, 0], [0.55, 0.02], [0.75, 0.2]], tras: [[0.15, 0.14], [0.45, 0], [0.75, 0.03], [1, 0.1]], curva: [0.32, 0.13],
      teto: [[-1.95, 0.98], [-1.55, 1.1], [-1, 1.27], [-0.45, 1.36], [0, 1.37], [0.3, 1.32], [0.75, 1.1], [1.06, 0.9]], cabine: 0.76, inclina: 0.16,
    },
    desenhar(p) {
      vidros(p, [0.28, 1.02], [-1.75, -0.8], 0.66, 0.53);
      p.lado((l) => {
        janela(l, [-1.2, 1.02, 0.78, 1.0, 0.24, 1.29, -0.25, 1.32, -0.75, 1.26, -1.3, 1.08], [[-0.62, 0.98, -0.68, 1.32]]);
        l.linha(VINCO, 0.009, [0.82, 0.98, 0.78, 0.35, 0.66, 0.22, -0.5, 0.22, -0.68, 0.45, -0.62, 0.98]);
        l.forma(PRETO, [0.86, 0.72, 1.0, 0.74, 0.92, 0.42, 0.86, 0.4], 0.02).caixa(GRADE, -0.5, 0.83, 0.17, 0.03);
        l.forma(FAROL, [1.86, 0.7, 2.2, 0.62, 2.2, 0.67, 1.8, 0.78], 0.01);
      });
      p.cima((l) => {
        capoAberto(l, 1.1, 2.1, 0.66);
        l.forma(PRETO, [1.32, 0.3, 1.52, 0.26, 1.5, 0.4, 1.34, 0.44], 0.02);
        l.forma(PRETO, [1.62, 0.9, 2.12, 0.55, 2.24, 0.62, 1.95, 0.98], 0.03).forma(FAROL, [1.72, 0.86, 2.12, 0.6, 2.16, 0.65, 1.8, 0.9], 0.015);
      });
      p.frente((l) => {
        l.forma(GRADE, [-0.4, 0.62, 0.36, 0.62, 0.43, 0.42, 0.34, 0.25, -0.4, 0.25], 0.03).linha(CROMO, 0.018, [0, 0.6, 0.35, 0.6, 0.41, 0.43]);
        l.linha(PRETO, 0.03, [0, 0.44, 0.43, 0.44]);
        l.forma(PRETO, [0.52, 0.42, 0.86, 0.46, 0.86, 0.28, 0.56, 0.25], 0.03).linha(FAROL, 0.014, [0.6, 0.37, 0.8, 0.39]);
        l.forma(FAROL, [0.55, 0.66, 0.9, 0.7, 0.9, 0.78, 0.58, 0.71], 0.015);
      });
      p.tras((l) => {
        l.caixa(BRANCO, -0.1, 0.5, 0.3, 0.1).lanterna(0.74, 0.8, 0.088).lanterna(0.5, 0.79, 0.074);
        l.forma(PRETO, [-0.4, 0.33, 0.8, 0.33, 0.86, 0.14, -0.4, 0.14], 0.03).linha(VINCO, 0.009, [0, 0.66, 0.6, 0.66, 0.7, 0.92]);
      });
    },
    extras: (f) => [...aerofolio(f, -2.0, 0.2, 1.5), ...escapes(f, 0.27, [0.46, 0.6], 0.055), ...espelhos(f, 0.72), labio(f)],
  },
  {
    nome: 'Rossa 40', estilo: 'Italiano de motor central', cor: 0xc4060c, aro: 0xb9bcc2,
    forma: {
      comprimento: 4.4, largura: 1.97, raio: 0.33, eixos: [1.22, -1.21], vao: 0.13, quina: 6, coroa: 0.02,
      capo: [[-2.2, 0.88], [-1.5, 0.93], [-0.8, 0.88], [0, 0.8], [0.7, 0.77], [1.3, 0.69], [1.8, 0.59], [2.2, 0.49]],
      ombro: [[-2.2, 0.9], [-1.4, 0.94], [-0.6, 0.86], [0.2, 0.79], [0.8, 0.81], [1.25, 0.79], [1.7, 0.68], [2.2, 0.49]],
      planta: [[-2.2, 0.96], [-1.6, 1], [0.6, 0.98], [1.3, 1], [1.8, 0.97], [2.2, 0.9]], paralamas: [0, 0], alarga: [0.012, 0.02],
      frente: [[0.13, 0.1], [0.24, 0.01], [0.34, 0], [0.42, 0.03], [0.5, 0.12]], tras: [[0.13, 0.16], [0.4, 0], [0.9, 0.02]], curva: [0.26, 0.05],
      teto: [[-2.0, 0.86], [-1.3, 0.97], [-0.6, 1.08], [-0.15, 1.12], [0.15, 1.1], [0.65, 0.92], [1.08, 0.7]], cabine: 0.74, inclina: 0.2,
    },
    desenhar(p) {
      vidros(p, [0.16, 1.02], [-1.5, -0.62], 0.64, 0.5);
      p.lado((l) => {
        janela(l, [-0.5, 0.9, 0.72, 0.82, 0.12, 1.06, -0.18, 1.08, -0.42, 1.05], [[0.38, 0.8, 0.36, 1.05]]);
        l.linha(VINCO, 0.009, [0.74, 0.8, 0.72, 0.3, 0.6, 0.2, -0.35, 0.2, -0.5, 0.5, -0.45, 0.88]);
        l.linha(PRETO, 0.022, [1.95, 0.44, 0.0, 0.44]).linha(PRETO, 0.022, [-1.62, 0.44, -2.15, 0.44]);
        l.forma(PRETO, [-0.48, 0.62, -0.12, 0.6, -0.42, 0.42, -0.62, 0.42], 0.03).forma(PRETO, [-0.85, 0.96, -0.6, 0.95, -0.7, 1.03, -0.82, 1.02], 0.02);
      });
      p.cima((l) => {
        l.linha(VINCO, 0.009, [1.12, 0.62, 1.5, 0.66, 1.95, 0.6, 1.97, 0]).forma(PRETO, [1.42, 0.12, 1.6, 0.12, 1.6, 0.44, 1.42, 0.48], 0.03);
        l.forma(PRETO, [1.5, 0.64, 1.86, 0.55, 1.87, 0.85, 1.56, 0.89], 0.03).forma(CROMO, [1.6, 0.67, 1.83, 0.6, 1.84, 0.8, 1.63, 0.84], 0.02).circulo(FAROL, 1.75, 0.71, 0.055);
        for (let x = -1.42; x < -0.7; x += 0.13) l.linha(PRETO, 0.035, [x, 0, x, 0.44]); // persianas do motor
      });
      p.frente((l) => {
        l.forma(GRADE, [-0.4, 0.33, 0.3, 0.33, 0.32, 0.2, -0.4, 0.2], 0.02).forma(GRADE, [0.4, 0.34, 0.78, 0.35, 0.76, 0.21, 0.42, 0.2], 0.02);
      });
      p.tras((l) => {
        l.caixa(GRADE, -0.4, 0.56, 1.25, 0.24, 0.02).lanterna(0.74, 0.68, 0.082).lanterna(0.53, 0.68, 0.082);
        l.caixa(BRANCO, -0.1, 0.42, 0.3, 0.09).forma(PRETO, [-0.4, 0.34, 0.85, 0.34, 0.8, 0.13, -0.4, 0.13], 0.03);
      });
    },
    extras: (f) => [asa('pintura', -2.03, 1.17, 1.84, 0.34, 0.05),
      ...dosDoisLados((l) => [cubo('pintura', -1.98, 1.02, l * 0.91, 0.4, 0.32, 0.045)]),
      ...escapes(f, 0.25, [0.09], 0.05), ...escapes(f, 0.25, [0], 0.04), ...espelhos(f, 0.62), labio(f)],
  },
  {
    nome: 'Toro V12', estilo: 'Cunha italiana', cor: 0xe39a00, aro: 0x17181a,
    forma: {
      comprimento: 4.78, largura: 2.03, raio: 0.352, eixos: [1.36, -1.34], vao: 0.12, quina: 8, coroa: 0.02,
      capo: [[-2.39, 0.86], [-1.7, 0.95], [-0.9, 0.9], [0, 0.78], [0.9, 0.74], [1.5, 0.65], [2, 0.53], [2.39, 0.42]],
      ombro: [[-2.39, 0.88], [-1.6, 0.97], [-0.8, 0.88], [0, 0.8], [0.8, 0.82], [1.35, 0.83], [1.8, 0.69], [2.39, 0.42]],
      planta: [[-2.39, 0.92], [-1.8, 1], [-1.2, 1], [-0.4, 0.95], [0.6, 0.96], [1.3, 1], [1.9, 0.97], [2.39, 0.88]],
      paralamas: [0, 0], alarga: [0.02, 0.03],
      frente: [[0.12, 0.05], [0.2, 0], [0.3, 0.04], [0.42, 0.14]], tras: [[0.12, 0.24], [0.45, 0.08], [0.85, 0]], curva: [0.34, 0.2],
      teto: [[-2.1, 0.86], [-1.4, 1.0], [-0.6, 1.11], [-0.1, 1.14], [0.2, 1.11], [0.8, 0.92], [1.38, 0.67]], cabine: 0.76, inclina: 0.3,
    },
    desenhar(p) {
      vidros(p, [0.2, 1.3], [0, 0], 0.62, 0.48);
      p.lado((l) => {
        janela(l, [-0.62, 0.95, 0.98, 0.8, 0.2, 1.07, -0.2, 1.09], [[0.52, 0.78, 0.5, 1.05]]);
        l.linha(VINCO, 0.009, [0.95, 0.78, 0.86, 0.32, 0.7, 0.2, -0.3, 0.24, -0.6, 0.9]);
        l.forma(PRETO, [-0.35, 0.66, -0.12, 0.42, -0.3, 0.26, -0.72, 0.3, -0.74, 0.62], 0.02).forma(PRETO, [-0.75, 0.98, -0.5, 0.92, -0.95, 0.84, -1.05, 0.93], 0.015);
        l.linha(VINCO, 0.014, [0.75, 0.3, -0.1, 0.44]);
      });
      p.cima((l) => {
        l.linha(VINCO, 0.012, [1.3, 0.5, 2.1, 0.22, 2.22, 0]).linha(VINCO, 0.01, [1.3, 0.72, 1.85, 0.52]);
        l.forma(PRETO, [1.6, 0.86, 2.12, 0.5, 2.2, 0.6, 1.85, 0.9], 0.015);
        l.linha(FAROL, 0.022, [1.72, 0.83, 1.95, 0.69, 2.12, 0.56]).linha(FAROL, 0.022, [1.95, 0.69, 2.02, 0.76]);
        for (const x of [-0.75, -1.02, -1.29, -1.56]) l.forma(VIDRO, [x, -0.2, x + 0.2, -0.2, x + 0.16, 0.3, x - 0.04, 0.38], 0.01);
        l.forma(PRETO, [-1.5, 0.6, -0.9, 0.62, -1.0, 0.76, -1.45, 0.74], 0.02);
      });
      p.frente((l) => {
        l.forma(GRADE, [0.24, 0.34, 0.86, 0.42, 0.9, 0.2, 0.42, 0.13], 0.015).linha(PRETO, 0.02, [0, 0.2, 0.36, 0.2]);
        l.linha(FAROL, 0.018, [0.55, 0.45, 0.85, 0.52]);
      });
      p.tras((l) => {
        l.forma(PRETO, [-0.4, 0.78, 0.92, 0.8, 0.86, 0.56, 0.4, 0.5, -0.4, 0.5], 0.02);
        for (const z of [0.46, 0.62, 0.78]) l.linha(FREIO, 0.022, [z - 0.07, 0.74, z, 0.68, z - 0.05, 0.6]).linha(FREIO, 0.022, [z, 0.68, z + 0.08, 0.69]);
        l.caixa(BRANCO, -0.1, 0.53, 0.3, 0.09).forma(GRADE, [-0.4, 0.42, 0.7, 0.42, 0.82, 0.14, -0.4, 0.14], 0.02);
        for (const z of [0.15, 0.4, 0.65]) l.linha(PRETO, 0.03, [z, 0.4, z, 0.12]);
      });
    },
    extras: (f) => [...aerofolio(f, -2.12, 0.13, 1.6, 'detalhe'), ...escapes(f, 0.36, [0.1], 0.07), ...espelhos(f, 0.85, 'detalhe'), labio(f)],
  },
  {
    nome: 'Cívico 98', estilo: 'Cupê rebaixado dos anos 90', cor: 0x0c0b12, aro: 0x4a4238, rodaFunda: true,
    forma: {
      comprimento: 4.45, largura: 1.71, raio: 0.305, eixos: [1.38, -1.24], vao: 0.11, quina: 5.2, coroa: 0.03,
      capo: [[-2.22, 0.9], [-1.75, 0.93], [-1.2, 0.9], [-0.4, 0.86], [0.6, 0.85], [1.05, 0.87], [1.6, 0.81], [2, 0.73], [2.22, 0.67]],
      planta: [[-2.22, 0.93], [-1.7, 0.98], [-1, 1], [1.2, 1], [1.8, 0.985], [2.22, 0.93]], paralamas: [0.015, 0.01], alarga: [0.03, 0.03],
      frente: [[0.11, 0.04], [0.25, 0], [0.48, 0], [0.55, 0.045], [0.7, 0.11]], tras: [[0.11, 0.07], [0.3, 0], [0.56, 0], [0.64, 0.05], [0.9, 0.1]], curva: [0.24, 0.12],
      teto: [[-1.86, 0.9], [-1.5, 1.02], [-1.0, 1.19], [-0.55, 1.29], [-0.1, 1.32], [0.25, 1.285], [0.7, 1.09], [1.16, 0.83]], cabine: 0.72, inclina: 0.2,
    },
    desenhar(p) {
      vidros(p, [0.24, 1.1], [-1.72, -0.82], 0.65, 0.52, FUME);
      p.lado((l) => {
        janela(l, [-1.2, 0.95, -1.12, 0.91, 0.94, 0.885, 0.62, 1.07, 0.22, 1.225, -0.2, 1.26, -0.6, 1.23, -0.95, 1.12], [], FUME);
        l.linha('rgb(0,0,0)', 0.075, [-0.34, 0.8, -0.38, 1.35]); // coluna entre os vidros, na cor do carro
        l.linha(RISCO, 0.007, [0.92, 0.87, 0.9, 0.36, 0.78, 0.2, -0.32, 0.2, -0.36, 0.4, -0.33, 0.87]);
        l.linha(RISCO, 0.009, [0.98, 0.46, -0.84, 0.46]).linha(RISCO, 0.007, [1.82, 0.52, 2.5, 0.52]).linha(RISCO, 0.007, [-1.68, 0.6, -2.5, 0.6]);
        l.caixa(PRETO, -0.27, 0.735, 0.16, 0.04).linha(RISCO, 0.006, [-0.26, 0.775, -0.12, 0.775]);
        // farol e lanterna dobram a esquina
        l.forma(LENTE, [1.8, 0.735, 2.5, 0.8, 2.5, 0.55, 1.86, 0.57], 0.03).forma(AMBAR, [1.82, 0.715, 1.98, 0.7, 1.98, 0.585, 1.87, 0.59], 0.02);
        l.forma(FREIO, [-1.93, 0.86, -2.5, 0.88, -2.5, 0.75, -1.93, 0.755], 0.01).forma(AMBAR, [-1.93, 0.745, -2.5, 0.745, -2.5, 0.665, -1.97, 0.67], 0.01);
      });
      p.cima((l) => {
        l.linha(RISCO, 0.008, [1.14, 0.63, 1.6, 0.6, 1.98, 0.42, 2.06, 0]).linha(RISCO, 0.012, [1.3, 0.38, 1.98, 0.26]);
        l.forma(LENTE, [1.9, 0.62, 2.02, 0.42, 2.5, 0.34, 2.5, 1, 1.86, 1], 0.03);
        l.linha(RISCO, 0.008, [-1.88, 0, -1.9, 0.62, -2.4, 0.6]);
      });
      p.frente((l) => {
        // lente larga: ponta baixa perto da grade, refletor redondo e pisca âmbar no canto
        l.forma(LENTE, [0.33, 0.575, 0.48, 0.54, 0.95, 0.545, 0.95, 1, 0.5, 1, 0.36, 0.66], 0.03);
        l.circulo(PRETO, 0.57, 0.61, 0.058).circulo(FAROL, 0.57, 0.61, 0.046).forma(AMBAR, [0.71, 0.66, 0.84, 0.67, 0.84, 0.57, 0.73, 0.565], 0.02);
        l.linha(RISCO, 0.008, [0, 0.53, 0.9, 0.53]);
        l.forma(PRETO, [-0.3, 0.655, 0.31, 0.65, 0.27, 0.565, -0.3, 0.56], 0.02);
        for (const y of [0.585, 0.608, 0.631]) l.linha(RISCO, 0.007, [0, y, 0.285, y]);
        l.forma(PRETO, [-0.4, 0.4, 0.47, 0.4, 0.42, 0.22, -0.4, 0.22], 0.025);
        for (const y of [0.28, 0.34]) l.linha(RISCO, 0.01, [0, y, 0.44, y]);
        l.linha(RISCO, 0.006, [-0.1, 0.405, 0.475, 0.405, 0.42, 0.215, -0.1, 0.215]);
        l.forma(PRETO, [0.57, 0.38, 0.79, 0.385, 0.78, 0.27, 0.58, 0.26], 0.02).linha(RISCO, 0.006, [0.57, 0.38, 0.79, 0.385, 0.78, 0.27, 0.58, 0.26, 0.57, 0.38]);
      });
      p.tras((l) => {
        l.caixa(FREIO, 0.42, 0.755, 0.55, 0.115, 0.012).caixa(AMBAR, 0.62, 0.665, 0.35, 0.082, 0.01).caixa(CROMO, 0.44, 0.665, 0.165, 0.082, 0.01);
        l.linha(PRETO, 0.008, [0.61, 0.66, 0.61, 0.87]).linha(PRETO, 0.01, [0.42, 0.75, 1, 0.75]);
        l.caixa(PRETO, -0.1, 0.665, 0.32, 0.13, 0.02).linha(RISCO, 0.006, [0, 0.8, 0.225, 0.8, 0.225, 0.66, 0, 0.66]);
        l.linha(RISCO, 0.012, [0, 0.6, 0.9, 0.6]).linha(RISCO, 0.007, [0, 0.62, 0.38, 0.62, 0.4, 0.95]).linha(RISCO, 0.008, [0, 0.24, 0.9, 0.24]);
      });
    },
    extras: (f) => [...escapes(f, 0.17, [0.52], 0.052).slice(2), ...espelhos(f, 0.86), labio(f), asa('pintura', -1.99, 0.915, 1.22, 0.24, -0.1)],
  },
  {
    nome: 'Potro 67', estilo: 'Clássico americano', cor: 0x123a2a, aro: 0xb4b8be,
    forma: {
      comprimento: 4.66, largura: 1.82, raio: 0.34, eixos: [1.45, -1.27], vao: 0.18, quina: 6, coroa: 0.035,
      capo: [[-2.33, 0.9], [-1.7, 0.94], [-1, 0.93], [0, 0.9], [0.7, 0.93], [1.5, 0.91], [2.1, 0.86], [2.33, 0.82]],
      planta: planta(0.94, 0.95, 4.66), paralamas: [0.02, 0.03], alarga: [0.015, 0.02],
      frente: [[0.18, 0.18], [0.4, 0.05], [0.55, 0.08], [0.85, 0]], tras: [[0.18, 0.2], [0.45, 0.02], [0.7, 0.08], [0.92, 0]], curva: [0.1, 0.06],
      teto: [[-2.12, 0.9], [-1.5, 1.09], [-0.8, 1.27], [-0.35, 1.32], [0, 1.31], [0.25, 1.26], [0.55, 1.08], [0.82, 0.88]], cabine: 0.74, inclina: 0.18,
    },
    desenhar(p) {
      vidros(p, [0.26, 0.78], [-1.75, -0.95], 0.66, 0.56);
      p.lado((l) => {
        janela(l, [-0.62, 0.98, 0.6, 0.97, 0.22, 1.23, -0.3, 1.27, -0.66, 1.23], [[0.36, 0.95, 0.34, 1.25]]);
        for (const x of [-0.82, -0.92, -1.02]) l.linha(PRETO, 0.045, [x, 1.0, x + 0.05, 1.15]);
        l.linha(VINCO, 0.009, [0.7, 0.92, 0.72, 0.3, -0.5, 0.3, -0.62, 0.92]).linha(CROMO, 0.016, [1.0, 0.24, -0.82, 0.24]);
        l.forma(PRETO, [-0.62, 0.8, -0.72, 0.8, -0.95, 0.52, -0.72, 0.56], 0.02).linha(VINCO, 0.014, [2.1, 0.7, -0.62, 0.64]);
        l.caixa(CROMO, -0.46, 0.78, 0.15, 0.028);
        l.caixa(BRANCO, -0.85, 0.32, 1.85, 0.045, 0).caixa(BRANCO, -0.85, 0.385, 1.85, 0.015, 0);
      });
      p.cima((l) => {
        l.caixa(BRANCO, -2.4, 0.1, 4.8, 0.19, 0).forma(VIDRO, [0.26, -0.2, 0.78, -0.2, 0.78, 0.66, 0.26, 0.56], 0.05).forma(VIDRO, [-1.75, -0.2, -0.95, -0.2, -0.95, 0.56, -1.75, 0.6], 0.05);
        capoAberto(l, 0.9, 2.2, 0.7);
      });
      p.frente((l) => {
        l.caixa(PRETO, -0.4, 0.5, 1.24, 0.27, 0.03).caixa(GRADE, -0.4, 0.52, 0.92, 0.23, 0.02).linha(CROMO, 0.016, [0, 0.5, 0.84, 0.5, 0.84, 0.77, 0, 0.77]);
        for (let y = 0.56; y < 0.74; y += 0.045) l.linha(PRETO, 0.012, [0, y, 0.5, y]);
        l.circulo(CROMO, 0.34, 0.63, 0.068).circulo(FAROL, 0.34, 0.63, 0.052);
        l.caixa(GRADE, -0.4, 0.27, 0.95, 0.08);
      });
      p.tras((l) => {
        l.caixa(PRETO, -0.4, 0.6, 1.22, 0.2, 0.02);
        for (const z of [0.42, 0.54, 0.66]) l.caixa(CROMO, z - 0.012, 0.608, 0.108, 0.184).caixa(FREIO, z, 0.62, 0.084, 0.16);
        l.circulo(CROMO, 0, 0.7, 0.07).caixa(BRANCO, -0.1, 0.3, 0.3, 0.1);
      });
    },
    extras: (f) => [...farolRedondo(2.27, 0.635, 0.68, 0.092), ...espelhos(f, 0.5, 'metal'), ...escapes(f, 0.27, [0.5], 0.05),
      asa('pintura', -2.26, 0.92, 1.6, 0.2, -0.25), cubo('metal', 2.28, 0.43, 0, 0.09, 0.09, 1.66), cubo('metal', -2.27, 0.47, 0, 0.09, 0.09, 1.68),
      cubo('pintura', 1.25, 0.94, 0, 0.62, 0.07, 0.42), cubo('preto', 1.57, 0.94, 0, 0.02, 0.05, 0.36)],
  },
  {
    nome: 'Antílope 67', estilo: 'Sedã americano de quatro portas', cor: 0x08080a, aro: 0xc9ccd2, rodaFunda: true,
    forma: ANTILOPE,
    desenhar(p) {
      vidros(p, [0.27, 0.86], [-1.62, -0.98], 0.7, 0.57, FUME);
      p.lado((l) => {
        const vidro = [0.76, 0.93, 0.28, 1.25, -0.3, 1.29, -0.8, 1.25, -1.2, 1.09, -1.34, 0.96];
        janela(l, vidro, [], FUME);
        l.linha(CROMO, 0.018, [...vidro, 0.76, 0.93]).linha(CROMO, 0.02, [-0.3, 0.93, -0.32, 1.29]).linha(PRETO, 0.016, [0.4, 0.93, 0.36, 1.2]);
        l.linha(RISCO, 0.008, [0.84, 0.9, 0.82, 0.27, -0.28, 0.27, -0.28, 0.92]).linha(RISCO, 0.008, [-0.28, 0.27, -0.86, 0.27, -0.98, 0.62, -1.12, 0.7, -1.1, 0.92]);
        l.linha(CROMO, 0.022, [1.2, 0.43, -0.78, 0.43]).linha(CROMO, 0.022, [-1.62, 0.43, -2.4, 0.47]).linha(CROMO, 0.022, [2.05, 0.43, 2.3, 0.44]);
        l.linha(CROMO, 0.02, [0.95, 0.225, -0.75, 0.225]).caixa(CROMO, -0.2, 0.76, 0.17, 0.026).caixa(CROMO, -1.0, 0.77, 0.17, 0.026);
        arcoDaRoda(l, ANTILOPE);
        l.forma(CROMO, [2.28, 0.76, 2.5, 0.76, 2.5, 0.5, 2.28, 0.5], 0.015).forma(BRANCO, [2.31, 0.73, 2.5, 0.73, 2.5, 0.53, 2.31, 0.53], 0.01);
        for (const y of [0.6, 0.665]) l.linha(CROMO, 0.01, [2.3, y, 2.5, y]);
      });
      p.cima((l) => {
        l.linha(CROMO, 0.02, [0.86, 0, 0.86, 0.7]).linha(RISCO, 0.009, [0.98, 0.72, 1.7, 0.74, 2.44, 0.66]).linha(RISCO, 0.012, [1.0, 0.3, 2.44, 0.2]);
        l.linha(CROMO, 0.03, [2.47, 0, 2.44, 0.5, 2.36, 0.9]).linha(RISCO, 0.009, [-1.78, 0, -1.8, 0.7, -2.42, 0.68]);
      });
      p.frente((l) => {
        l.caixa(PRETO, -0.4, 0.5, 1.4, 0.25, 0.02).linha(CROMO, 0.024, [0, 0.765, 0.98, 0.765]);
        for (const y of [0.535, 0.575, 0.615, 0.655, 0.695, 0.735]) l.linha(CROMO, 0.013, [0, y, 0.47, y]);
        l.linha(CROMO, 0.014, [0.49, 0.5, 0.49, 0.76]).caixa(CROMO, 0.5, 0.51, 0.37, 0.235, 0.03);
        for (const z of [0.592, 0.772]) l.circulo(PRETO, z, 0.628, 0.088).circulo(FAROL, z, 0.628, 0.068);
        l.caixa(BRANCO, 0.885, 0.52, 0.12, 0.21, 0.01);
        for (const y of [0.59, 0.66]) l.linha(CROMO, 0.01, [0.88, y, 1, y]);
        l.caixa(PRETO, -0.4, 0.2, 1.3, 0.1, 0.02).caixa(AMBAR, 0.52, 0.235, 0.2, 0.045);
      });
      p.tras((l) => {
        l.linha(CROMO, 0.018, [0, 0.755, 0.94, 0.755]).caixa(PRETO, -0.4, 0.52, 1.33, 0.2, 0.015);
        for (const z of [0.42, 0.59, 0.76]) l.caixa(CROMO, z - 0.012, 0.548, 0.164, 0.134).caixa(FREIO, z, 0.56, 0.14, 0.11);
        l.linha(CROMO, 0.012, [0, 0.62, 0.38, 0.62]).caixa(BRANCO, -0.1, 0.2, 0.3, 0.1);
      });
    },
    extras: (f) => [paraChoque(f, 1, 0.37, 0.055, 0.04), paraChoque(f, -1, 0.39, 0.055, 0.04), ...retrovisores(f, 0.66), ...escapes(f, 0.21, [0.55], 0.04)],
  },
  {
    nome: 'Céu 34', estilo: 'Cupê japonês dos anos 90', cor: 0x0b3fae, aro: 0xc3c6cb,
    forma: {
      comprimento: 4.6, largura: 1.8, raio: 0.335, eixos: [1.38, -1.29], vao: 0.14, quina: 7, coroa: 0.03,
      capo: [[-2.3, 0.96], [-1.6, 0.98], [-1, 0.94], [0, 0.91], [0.9, 0.92], [1.6, 0.86], [2.1, 0.78], [2.3, 0.73]],
      planta: planta(0.93, 0.94, 4.6), paralamas: [0.02, 0.01], alarga: [0.03, 0.035],
      frente: [[0.14, 0], [0.4, 0], [0.6, 0.05], [0.78, 0.1]], tras: [[0.14, 0.08], [0.4, 0], [0.7, 0.03], [0.96, 0.05]], curva: [0.2, 0.08],
      teto: [[-1.78, 0.96], [-1.3, 1.17], [-0.95, 1.31], [-0.4, 1.36], [0.05, 1.36], [0.32, 1.31], [0.7, 1.1], [1.04, 0.88]], cabine: 0.74, inclina: 0.16,
    },
    desenhar(p) {
      vidros(p, [0.32, 0.99], [-1.65, -0.98], 0.66, 0.54);
      p.lado((l) => {
        janela(l, [-1.22, 1.03, 0.78, 0.98, 0.28, 1.28, -0.35, 1.31, -0.88, 1.27], [[-0.52, 0.95, -0.55, 1.33]]);
        l.linha(VINCO, 0.009, [0.84, 0.96, 0.82, 0.3, 0.72, 0.22, -0.5, 0.22, -0.58, 0.4, -0.54, 0.95]).linha(VINCO, 0.013, [2.0, 0.62, -2.1, 0.68]);
        l.caixa(PRETO, -0.42, 0.79, 0.16, 0.035).forma(PRETO, [0.9, 0.68, 1.0, 0.68, 0.94, 0.5, 0.88, 0.5], 0.01);
        l.forma(FAROL, [1.98, 0.62, 2.2, 0.6, 2.2, 0.71, 1.94, 0.74], 0.01);
      });
      p.cima((l) => capoAberto(l, 1.08, 2.16, 0.68).forma(PRETO, [1.5, 0.22, 1.72, 0.2, 1.72, 0.4, 1.5, 0.42], 0.015));
      p.frente((l) => {
        l.forma(PRETO, [0.42, 0.72, 0.84, 0.74, 0.84, 0.58, 0.46, 0.59], 0.015).circulo(FAROL, 0.72, 0.655, 0.055).circulo(FAROL, 0.56, 0.652, 0.042).linha(FAROL, 0.012, [0.46, 0.605, 0.8, 0.597]);
        l.forma(GRADE, [-0.4, 0.7, 0.36, 0.7, 0.34, 0.6, -0.4, 0.6], 0.015);
        l.forma(GRADE, [-0.4, 0.47, 0.5, 0.47, 0.46, 0.21, -0.4, 0.21], 0.025).linha(CROMO, 0.1, [0, 0.33, 0.38, 0.33]).linha(GRADE, 0.012, [0, 0.33, 0.42, 0.33]);
        l.forma(GRADE, [0.58, 0.44, 0.8, 0.45, 0.8, 0.26, 0.56, 0.24], 0.02);
      });
      p.tras((l) => {
        l.lanterna(0.7, 0.76, 0.1).lanterna(0.45, 0.76, 0.08).linha(VINCO, 0.009, [0, 0.62, 0.56, 0.62, 0.58, 0.93]);
        l.caixa(BRANCO, -0.1, 0.66, 0.3, 0.1).forma(PRETO, [-0.4, 0.27, 0.7, 0.27, 0.74, 0.14, -0.4, 0.14], 0.02);
      });
    },
    extras: (f) => [...aerofolio(f, -2.06, 0.27, 1.56), ...escapes(f, 0.25, [0.55], 0.065), ...espelhos(f, 0.76), labio(f)],
  },
  {
    nome: 'Besouro Turbo', estilo: 'Esportivo alemão', cor: 0xd8d5cc, aro: 0x55585e,
    forma: {
      comprimento: 4.29, largura: 1.8, raio: 0.32, eixos: [1.2, -1.08], vao: 0.15, quina: 2.9, coroa: 0.03,
      capo: [[-2.14, 0.66], [-1.8, 0.8], [-1.2, 0.9], [-0.4, 0.88], [0.5, 0.86], [1.1, 0.79], [1.7, 0.67], [2.14, 0.53]],
      planta: planta(0.8, 0.84, 4.29), paralamas: [0.13, 0.06], alarga: [0.03, 0.075],
      frente: [[0.15, 0.08], [0.35, 0], [0.5, 0.04], [0.65, 0.2]], tras: [[0.15, 0.1], [0.4, 0], [0.6, 0.1], [0.8, 0.3]], curva: [0.32, 0.26],
      teto: [[-1.95, 0.72], [-1.5, 0.95], [-1, 1.14], [-0.4, 1.28], [0, 1.31], [0.25, 1.27], [0.52, 1.1], [0.82, 0.83]], cabine: 0.68, inclina: 0.2,
    },
    desenhar(p) {
      vidros(p, [0.24, 0.77], [-1.22, -0.62], 0.62, 0.5);
      p.lado((l) => {
        janela(l, [-1.02, 0.97, 0.58, 0.93, 0.2, 1.22, -0.25, 1.24, -0.7, 1.13], [[-0.36, 0.9, -0.38, 1.26]]);
        l.linha(VINCO, 0.009, [0.66, 0.86, 0.68, 0.3, -0.4, 0.3, -0.52, 0.5, -0.38, 0.88]).linha(PRETO, 0.03, [0.76, 0.24, -0.62, 0.24]);
        l.caixa(PRETO, -0.3, 0.75, 0.15, 0.03).forma(PRETO, [-0.78, 0.68, -0.66, 0.66, -0.7, 0.4, -0.76, 0.38], 0.02);
      });
      p.cima((l) => {
        l.linha(VINCO, 0.009, [0.88, 0.5, 1.5, 0.46, 1.98, 0.3, 2.0, 0]);
        for (let x = -1.72; x < -1.34; x += 0.06) l.linha(PRETO, 0.025, [x, 0, x, 0.36]);
      });
      p.frente((l) => l.linha(PRETO, 0.03, [0, 0.44, 0.8, 0.44]).forma(GRADE, [-0.4, 0.34, 0.5, 0.34, 0.48, 0.24, -0.4, 0.24], 0.02)
        .caixa(LANTERNA, 0.56, 0.34, 0.16, 0.055).caixa(FAROL, 0.58, 0.25, 0.12, 0.045));
      p.tras((l) => l.caixa(FREIO, -0.4, 0.55, 1.1, 0.085, 0.01).caixa(FREIO, 0.52, 0.53, 0.32, 0.12, 0.02).linha(PRETO, 0.03, [0, 0.45, 0.8, 0.45])
        .caixa(BRANCO, -0.1, 0.32, 0.3, 0.1).linha(PRETO, 0.05, [0, 0.2, 0.62, 0.2]));
    },
    extras: (f) => [...farolRedondo(1.68, 0.7, 0.64, 0.098, 0.5), ...espelhos(f, 0.52), ...escapes(f, 0.23, [0.42, 0.53], 0.04),
      asa('pintura', -1.86, 0.98, 1.28, 0.5, -0.14), asa('preto', -2.02, 1.0, 1.36, 0.22, -0.3), cubo('pintura', -1.7, 0.87, 0, 0.36, 0.2, 0.9)],
  },
  {
    nome: 'Rotor 7', estilo: 'Japonês de curvas suaves', cor: 0x7a0f2b, aro: 0xd0d2d6,
    forma: {
      comprimento: 4.28, largura: 1.78, raio: 0.32, eixos: [1.22, -1.2], vao: 0.13, quina: 3.1, coroa: 0.05,
      capo: [[-2.14, 0.84], [-1.6, 0.92], [-1, 0.9], [0, 0.82], [0.7, 0.83], [1.3, 0.76], [1.8, 0.64], [2.14, 0.5]],
      planta: [[-2.14, 0.84], [-1.7, 0.95], [-1.1, 1], [-0.2, 0.94], [0.6, 0.95], [1.2, 1], [1.7, 0.94], [2.14, 0.76]],
      paralamas: [0.09, 0.05], alarga: [0.03, 0.04],
      frente: [[0.13, 0.04], [0.28, 0], [0.45, 0.06], [0.62, 0.26]], tras: [[0.13, 0.12], [0.4, 0], [0.65, 0.03], [0.88, 0.16]], curva: [0.38, 0.26],
      teto: [[-1.85, 0.88], [-1.3, 1.02], [-0.8, 1.16], [-0.35, 1.22], [0, 1.22], [0.25, 1.17], [0.6, 0.99], [0.95, 0.78]], cabine: 0.7, inclina: 0.24,
    },
    desenhar(p) {
      vidros(p, [0.24, 0.9], [-1.7, -0.62], 0.62, 0.46);
      p.lado((l) => {
        janela(l, [-0.95, 0.96, 0.7, 0.88, 0.2, 1.13, -0.22, 1.16, -0.62, 1.1], [[-0.48, 0.86, -0.5, 1.18]]);
        l.linha(VINCO, 0.009, [0.72, 0.84, 0.7, 0.3, 0.58, 0.2, -0.45, 0.2, -0.58, 0.45, -0.5, 0.86]);
        l.forma(PRETO, [0.76, 0.6, 0.86, 0.6, 0.86, 0.36, 0.78, 0.38], 0.03);
      });
      p.cima((l) => {
        l.linha(VINCO, 0.009, [0.98, 0.58, 1.5, 0.5, 1.95, 0.4, 1.98, 0]).linha(VINCO, 0.01, [1.5, 0.52, 1.88, 0.46, 1.86, 0.74, 1.52, 0.8, 1.5, 0.52]);
      });
      p.frente((l) => l.forma(GRADE, [-0.4, 0.38, 0.36, 0.38, 0.42, 0.28, 0.34, 0.18, -0.4, 0.18], 0.04)
        .forma(FAROL, [0.52, 0.42, 0.74, 0.44, 0.74, 0.37, 0.54, 0.35], 0.03).forma(GRADE, [0.52, 0.3, 0.72, 0.31, 0.7, 0.2, 0.52, 0.19], 0.03));
      p.tras((l) => {
        l.forma(PRETO, [-0.4, 0.78, 0.68, 0.78, 0.8, 0.7, 0.72, 0.6, -0.4, 0.6], 0.04).lanterna(0.62, 0.69, 0.062).lanterna(0.46, 0.69, 0.062);
        l.caixa(BRANCO, -0.1, 0.44, 0.3, 0.1).forma(PRETO, [-0.4, 0.27, 0.6, 0.27, 0.64, 0.13, -0.4, 0.13], 0.03);
      });
    },
    extras: (f) => [...aerofolio(f, -1.9, 0.19, 1.34), ...escapes(f, 0.23, [0.48], 0.06), ...espelhos(f, 0.66), labio(f)],
  },
  { nome: 'Faísca GT', estilo: 'Hiperesportivo', cor: 0x12b3a4, aro: 0x24262a },
];
