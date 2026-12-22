import * as THREE from 'three';
import { criarCidade, criarPostes } from './cidade';
import type { Medidas } from './cena';
import { criarCristo } from './cristo';
import { borrao } from './efeitos';
import { Peca, distancia, foto, material, repetir, sorteio, textura } from './formas';
import { Poste, luzNoChao } from './luzes';
import { BEIRA, Ruas, Vaga } from './ruas';

// Uma noite inspirada no Rio de Janeiro, com texturas fotográficas (créditos em public/CREDITOS.md).

export interface Cenario { animar(tempoMs: number): void; postes: Poste[]; vagas: Vaga[] }

export function criarCenario(cena: THREE.Scene, m: Medidas): Cenario {
  const meia = m.larguraAsfalto / 2;
  const pontos = m.linha.map((p) => new THREE.Vector2(p.x - m.largura / 2, p.y - m.altura / 2));
  const praia = Math.max(...pontos.map((p) => p.y)) + meia; // a borda de baixo da pista

  chao(cena, calcada(62, 31), 16000, 8000, 0, praia - 3870, -1.2);
  calcadao(cena, praia + 70);
  chao(cena, foto('areia', 0xfff0d0, 90, 1.5, 1), 16000, 260, 0, praia + 260, -2); // areia
  const ondas = mar(cena, praia);

  asfalto(cena, pontos, meia);
  meioFio(cena, pontos, meia, praia);
  const ruas = new Ruas(pontos, meia, praia, m.largura, m.altura);
  const piscar = ruas.construir(cena);
  const postes = criarPostes(cena, pontos, meia, praia, ruas);
  criarCidade(cena, pontos, meia, praia, ruas);
  coqueiros(cena, praia);
  arvores(cena, pontos, meia, praia, ruas);
  morros(cena, praia);
  barcos(cena, praia);
  return { postes, vagas: ruas.vagas, animar(tempoMs) { ondas(tempoMs); piscar(tempoMs); } };
}

function chao(cena: THREE.Scene, mat: THREE.Material, largura: number, fundo: number,
              x: number, z: number, y: number): void {
  const plano = new THREE.Mesh(new THREE.PlaneGeometry(largura, fundo), mat);
  plano.rotation.x = -Math.PI / 2;
  plano.position.set(x, y, z);
  plano.receiveShadow = true;
  cena.add(plano);
  if (mat instanceof THREE.MeshStandardMaterial) luzNoChao.aplicar(plano);
}

/** Água que reflete o céu, com ondulações que andam. */
function mar(cena: THREE.Scene, praia: number): (tempoMs: number) => void {
  const ondulacao = textura(256, 256, (c) => {
    const imagem = c.createImageData(256, 256);
    for (let y = 0; y < 256; y++) {
      for (let x = 0; x < 256; x++) {
        const u = (x / 256) * Math.PI * 2, v = (y / 256) * Math.PI * 2;
        const i = (y * 256 + x) * 4;
        imagem.data[i] = 128 + 26 * Math.sin(3 * u + 2 * v + Math.sin(2 * v)) + 20 * Math.sin(7 * v - 5 * u) + 14 * Math.sin(13 * u + 11 * v);
        imagem.data[i + 1] = 128 + 26 * Math.cos(2 * u - 4 * v + Math.sin(3 * u)) + 20 * Math.sin(6 * u + 9 * v) + 14 * Math.cos(12 * u - 15 * v);
        imagem.data[i + 2] = 255;
        imagem.data[i + 3] = 255;
      }
    }
    c.putImageData(imagem, 0, 0);
  });
  ondulacao.colorSpace = THREE.NoColorSpace;
  ondulacao.wrapS = ondulacao.wrapT = THREE.RepeatWrapping;
  ondulacao.repeat.set(70, 25);
  chao(cena, new THREE.MeshStandardMaterial({
    color: 0x041a26, roughness: 0.2, normalMap: ondulacao, envMapIntensity: 0.05,
    normalScale: new THREE.Vector2(0.55, 0.55),
  }), 16000, 6000, 0, praia + 3390, -1.8);
  const espuma = new THREE.MeshStandardMaterial({ color: 0x8fa3b0, roughness: 0.8 });
  for (let i = 0; i < 3; i++) chao(cena, espuma, 16000, 9 - i * 2, 0, praia + 398 + i * 42, -0.6);
  return (tempoMs) => ondulacao.offset.set(tempoMs / 60000, tempoMs / 25000);
}

/** Calçada com ondas em preto e branco. */
function calcadao(cena: THREE.Scene, z: number): void {
  const ondas = textura(128, 128, (c) => {
    c.fillStyle = '#a9a69c';
    c.fillRect(0, 0, 128, 128);
    c.strokeStyle = '#2b2b2b';
    c.lineWidth = 16;
    for (let y = 16; y < 128; y += 42) {
      c.beginPath();
      for (let x = 0; x <= 128; x += 4) c.lineTo(x, y + Math.sin((x / 128) * Math.PI * 2) * 10);
      c.stroke();
    }
  });
  ondas.wrapS = ondas.wrapT = THREE.RepeatWrapping;
  ondas.repeat.set(100, 1);
  ondas.anisotropy = 8;
  chao(cena, new THREE.MeshStandardMaterial({ map: ondas, roughness: 0.9 }), 12000, 120, 0, z, -1.1);
}

/** Calçada de placas de cimento. */
function calcada(repetirX = 1, repetirY = 1): THREE.MeshStandardMaterial {
  const map = textura(256, 256, (c) => {
    for (let x = 0; x < 256; x += 32) {
      for (let y = 0; y < 256; y += 32) {
        const tom = 118 + sorteio(x * 3 + y) * 34;
        c.fillStyle = `rgb(${tom},${tom - 3},${tom - 9})`;
        c.fillRect(x, y, 31, 31);
      }
    }
  });
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(repetirX, repetirY);
  map.anisotropy = 8;
  return new THREE.MeshStandardMaterial({ map, roughness: 0.75, envMapIntensity: 0.4 });
}

function asfalto(cena: THREE.Scene, pontos: THREE.Vector2[], meia: number): void {
  const n = pontos.length;
  const fita = (dentro: number, fora: number, altura: number, mat: THREE.Material) => {
    const vertices: number[] = [];
    const uv: number[] = [];
    const indices: number[] = [];
    pontos.forEach((p, i) => {
      const direcao = pontos[(i + 1) % n].clone().sub(pontos[(i + n - 1) % n]).normalize();
      for (const d of [dentro, fora]) {
        vertices.push(p.x - direcao.y * d, altura, p.y + direcao.x * d);
        uv.push((p.x - direcao.y * d) / 160, (p.y + direcao.x * d) / 160);
      }
      const a = i * 2, b = ((i + 1) % n) * 2;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    });
    const forma = new THREE.BufferGeometry();
    forma.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    forma.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    forma.setIndex(indices);
    forma.computeVertexNormals();
    mat.side = THREE.DoubleSide;
    const malha = new THREE.Mesh(forma, mat);
    malha.receiveShadow = true;
    cena.add(malha);
    luzNoChao.aplicar(malha);
  };
  const piche = foto('asfalto', 0xffffff, 2, 2, 1);
  piche.color.setScalar(2.4); // a foto é de asfalto novo; o nosso já é gasto de sol
  piche.envMapIntensity = 0.35;
  piche.roughness = 0.42; // liso o bastante para refletir as luzes
  fita(-meia - 60, meia + 60, -0.7, calcada());
  fita(-meia, meia, 0, piche);
}

function coqueiros(cena: THREE.Scene, praia: number): void {
  const troncos: Peca[] = [];
  const folhas: Peca[] = [];
  for (let i = 0; i < 70; i++) {
    const x = -2800 + i * 82 + sorteio(i) * 30;
    const z = praia + (i % 2 ? 78 : 150) + sorteio(i + 99) * 20;
    const altura = 70 + sorteio(i + 7) * 35;
    const vira = sorteio(i + 21) * Math.PI * 2;
    troncos.push({ x, y: 0, z, giro: vira, escala: new THREE.Vector3(1, altura, 1) });
    for (let f = 0; f < 16; f++) {
      const porte = 0.8 + sorteio(i * 16 + f) * 0.35;
      folhas.push({ x: x + Math.cos(vira) * 14, y: altura - (f % 2) * 2, z: z - Math.sin(vira) * 14,
        giro: (f / 16) * Math.PI * 2 + sorteio(f + i) * 0.3,
        escala: new THREE.Vector3(porte, f % 2 ? porte * 0.6 : porte * 1.3, porte) });
    }
  }
  repetir(cena, tronco(), new THREE.MeshStandardMaterial({ color: 0xa08b72, roughness: 1 }), troncos);
  repetir(cena, folha(), palma(), folhas);
}

/** Tronco com um metro de altura (esticado depois), levemente curvo e com anéis. */
function tronco(): THREE.BufferGeometry {
  const forma = new THREE.CylinderGeometry(1.5, 2.6, 1, 10, 40);
  forma.translate(0, 0.5, 0);
  const p = forma.attributes['position'];
  for (let i = 0; i < p.count; i++) {
    const t = p.getY(i), anel = 1 + (Math.round(t * 40) % 2) * 0.09;
    p.setX(i, p.getX(i) * anel + 14 * t * t);
    p.setZ(i, p.getZ(i) * anel);
  }
  forma.computeVertexNormals();
  return forma;
}

/** Desenho de uma palma: um talo com dezenas de tiras finas. */
function palma(): THREE.Material {
  const map = textura(512, 256, (c) => {
    for (let i = 0; i < 74; i++) {
      const t = i / 74, x = 8 + t * 480;
      const tira = 118 * Math.sin(Math.PI * Math.min(1, 0.22 + t * 0.8)) + 8;
      for (const lado of [-1, 1]) {
        c.strokeStyle = `hsl(${78 + sorteio(i + lado) * 22}, 42%, ${28 + sorteio(i + 9) * 20}%)`;
        c.lineWidth = 4.2;
        c.beginPath();
        c.moveTo(x, 128);
        c.quadraticCurveTo(x + tira * 0.25, 128 + lado * tira * 0.6, x + tira * 0.5, 128 + lado * tira);
        c.stroke();
      }
    }
    c.strokeStyle = '#8a8a4a';
    c.lineWidth = 6;
    c.beginPath();
    c.moveTo(0, 128);
    c.lineTo(495, 128);
    c.stroke();
  });
  map.anisotropy = 8;
  return new THREE.MeshStandardMaterial({ map, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.7 });
}

/** Folha de coqueiro: comprida, afinando e caindo na ponta. */
function folha(): THREE.BufferGeometry {
  const forma = new THREE.PlaneGeometry(46, 20, 10, 2);
  forma.rotateX(-Math.PI / 2);
  forma.translate(23, 0, 0);
  const p = forma.attributes['position'];
  for (let i = 0; i < p.count; i++) {
    const t = p.getX(i) / 46;
    p.setY(i, 11 * Math.sin(t * Math.PI * 0.8) - 18 * t * t - Math.abs(p.getZ(i)) * 0.45);
  }
  forma.computeVertexNormals();
  return forma;
}

/** Copa feita de muitos ramos soltos, iluminada como se fosse uma bola só. */
function copa(): THREE.BufferGeometry {
  const posicoes: number[] = [], normais: number[] = [], uv: number[] = [], indices: number[] = [];
  const eixo = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), v = new THREE.Vector3();
  for (let i = 0; i < 60; i++) {
    const alto = 1 - 2 * ((i + 0.5) / 60), volta = i * 2.39996;
    const raio = 13 + sorteio(i + 40) * 6;
    eixo.set(Math.cos(volta) * Math.sqrt(1 - alto * alto), alto * 0.75, Math.sin(volta) * Math.sqrt(1 - alto * alto));
    a.set(sorteio(i) - 0.5, sorteio(i + 1) - 0.5, sorteio(i + 2) - 0.5).cross(eixo).normalize();
    b.crossVectors(eixo, a).normalize().addScaledVector(eixo, 0.5);
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([p, q]) => {
      v.copy(eixo).multiplyScalar(raio).addScaledVector(a, p * 9).addScaledVector(b, q * 9);
      posicoes.push(v.x, v.y, v.z);
      v.normalize();
      normais.push(v.x, v.y, v.z);
      uv.push((p + 1) / 2, (q + 1) / 2);
    });
    const n = i * 4;
    indices.push(n, n + 1, n + 2, n, n + 2, n + 3);
  }
  const forma = new THREE.BufferGeometry();
  forma.setAttribute('position', new THREE.Float32BufferAttribute(posicoes, 3));
  forma.setAttribute('normal', new THREE.Float32BufferAttribute(normais, 3));
  forma.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  forma.setIndex(indices);
  return forma;
}

function folhagem(): THREE.Material {
  const map = textura(256, 256, (c) => {
    for (let i = 0; i < 420; i++) {
      const longe = Math.sqrt(sorteio(i + 0.3)) * 108, volta = sorteio(i + 0.7) * Math.PI * 2;
      c.save();
      c.translate(128 + Math.cos(volta) * longe, 128 + Math.sin(volta) * longe);
      c.rotate(sorteio(i + 0.9) * Math.PI * 2);
      c.fillStyle = `hsl(${82 + sorteio(i) * 28}, ${35 + sorteio(i + 5) * 20}%, ${24 + sorteio(i + 6) * 24}%)`;
      c.beginPath();
      c.ellipse(0, 0, 11, 4.5, 0, 0, Math.PI * 2);
      c.fill();
      c.restore();
    }
  });
  return semFaceEscura(new THREE.MeshStandardMaterial({ map, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.9 }));
}

/** Folha vista por trás também recebe luz: não inverte a direção da superfície. */
function semFaceEscura(mat: THREE.MeshStandardMaterial): THREE.Material {
  mat.onBeforeCompile = (programa) => {
    programa.fragmentShader = programa.fragmentShader.replace('#include <normal_fragment_begin>',
      THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'));
  };
  return mat;
}

/** Morros arredondados de pedra, como os que cercam a baía. */
function morros(cena: THREE.Scene, praia: number): void {
  const morro = (x: number, z: number, raio: number, altura: number, cor: number) => {
    const forma = new THREE.SphereGeometry(1, 160, 70, 0, Math.PI * 2, 0, Math.PI / 2);
    const p = forma.attributes['position'];
    for (let i = 0; i < p.count; i++) { // saliências e sulcos na pedra
      const a = p.getX(i), b = p.getY(i), c = p.getZ(i);
      let f = 1, forca = 0.1, passo = 3;
      for (let k = 0; k < 6; k++) { // relevo grande somado a relevos cada vez menores
        f += forca * Math.sin(a * passo + x + k * 1.7 + Math.sin(c * passo * 0.7)) * Math.cos(c * passo * 0.9 + b * passo + k);
        forca *= 0.5;
        passo *= 1.95;
      }
      p.setXYZ(i, a * f, b * f, c * f);
    }
    forma.computeVertexNormals();
    const malha = new THREE.Mesh(forma, foto('morro', cor, 14, 6, 1.5));
    malha.scale.set(raio, altura, raio * 0.8);
    malha.position.set(x, -10, z);
    cena.add(malha);
    return malha;
  };
  // no mar: um morro baixo ao lado de um pico alto
  morro(2300, praia + 1500, 420, 330, 0x5f7a58);
  morro(2950, praia + 1700, 330, 800, 0x8d867c);
  morro(-3100, praia + 2100, 600, 420, 0x5f7a58);
  // atrás da cidade
  const luzes: number[] = [], cores: number[] = [];
  const cor = new THREE.Color();
  for (let i = 0; i < 9; i++) {
    const x = -3600 + i * 900, z = -2900 - sorteio(i) * 300;
    const raio = 600 + sorteio(i + 1) * 300, altura = 520 + sorteio(i + 2) * 520;
    morro(x, z, raio, altura, i % 3 ? 0x5a7050 : 0x857d73);
    casasNoMorro(x, z, raio, altura, i, 420);
  }

  // o morro da estátua, no rumo da reta principal
  const topo = new THREE.Vector3(4300, 0, 330);
  morro(topo.x, topo.z, 1000, 900, 0x4c6646);
  const pico = morro(topo.x, topo.z, 430, 1180, 0x5d6b55);
  casasNoMorro(topo.x, topo.z, 1000, 900, 77, 700);
  pico.updateMatrixWorld(true);
  const chegou = new THREE.Raycaster(new THREE.Vector3(topo.x, 5000, topo.z), new THREE.Vector3(0, -1, 0)).intersectObject(pico);
  const cristo = criarCristo(560);
  cristo.position.set(topo.x, (chegou[0]?.point.y ?? 1180) + 130, topo.z);
  cena.add(cristo);
  const clarao = new THREE.Sprite(new THREE.SpriteMaterial({
    map: borrao(), color: 0x9db8e8, opacity: 0.16, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }));
  clarao.position.copy(cristo.position).add(new THREE.Vector3(-150, 290, 0));
  clarao.scale.setScalar(1500);
  cena.add(clarao);

  for (let k = 0; k < 900; k++) { // a cidade do outro lado da baía
    luzes.push(-8000 + sorteio(k) * 17000, 4 + sorteio(k + 0.3) ** 3 * 150, praia + 6100);
    cor.setHex(sorteio(k + 0.6) < 0.7 ? 0xffb560 : 0xcfe0ff).multiplyScalar(0.4 + sorteio(k + 0.8));
    cores.push(cor.r, cor.g, cor.b);
  }

  const forma = new THREE.BufferGeometry();
  forma.setAttribute('position', new THREE.Float32BufferAttribute(luzes, 3));
  forma.setAttribute('color', new THREE.Float32BufferAttribute(cores, 3));
  cena.add(new THREE.Points(forma, new THREE.PointsMaterial({ size: 2.6, sizeAttenuation: false, vertexColors: true, fog: false })));

  /** Pontos de luz subindo a encosta. */
  function casasNoMorro(x: number, z: number, raio: number, altura: number, semente: number, quantas: number): void {
    for (let k = 0; k < quantas; k++) {
      const n = semente * 1000 + k;
      const sobe = Math.pow(sorteio(n), 1.8) * 0.62, volta = sorteio(n + 0.4) * Math.PI * 2;
      const r = Math.sqrt(1 - sobe * sobe) * 1.1;
      luzes.push(x + Math.cos(volta) * r * raio, sobe * altura * 1.08, z + Math.sin(volta) * r * raio * 0.8);
      cor.setHex([0xffb560, 0xffd9a0, 0xfff1d8, 0xcfe0ff][Math.floor(sorteio(n + 0.7) * 4)]).multiplyScalar(0.5 + sorteio(n + 0.2) * 1.3);
      cores.push(cor.r, cor.g, cor.b);
    }
  }
}

function barcos(cena: THREE.Scene, praia: number): void {
  for (let i = 0; i < 7; i++) {
    const x = -1800 + i * 620;
    const z = praia + 650 + sorteio(i) * 500;
    const casco = new THREE.Mesh(new THREE.BoxGeometry(60, 12, 20), material(0xffffff));
    casco.position.set(x, 5, z);
    const vela = new THREE.Mesh(new THREE.ConeGeometry(22, 70, 3), material(i % 2 ? 0xffffff : 0xff7a59));
    vela.position.set(x, 48, z);
    cena.add(casco, vela);
  }
}

/** Meio-fio de pedra e fradinhos: os postezinhos que impedem carro na calçada. */
function meioFio(cena: THREE.Scene, pontos: THREE.Vector2[], meia: number, praia: number): void {
  const pedras: Peca[] = [], fradinhos: Peca[] = [];
  pontos.forEach((p, i) => {
    const trecho = pontos[(i + 1) % pontos.length].clone().sub(p);
    const comprimento = trecho.length(), angulo = Math.atan2(trecho.y, trecho.x);
    const passos = Math.max(1, Math.round(comprimento / 20));
    for (let k = 0; k < passos; k++) {
      const c = p.clone().addScaledVector(trecho, (k + 0.5) / passos);
      for (const lado of [-1, 1]) {
        const em = (d: number) => new THREE.Vector2(c.x - Math.sin(angulo) * d * lado, c.y + Math.cos(angulo) * d * lado);
        const a = em(meia + 1.5), b = em(meia + BEIRA);
        if (distancia(a, pontos) > meia) pedras.push({ x: a.x, y: 0.3, z: a.y, giro: -angulo, escala: new THREE.Vector3(comprimento / passos * 1.03, 1.2, 3) });
        if (distancia(b, pontos) > meia + BEIRA - 2 && b.y < praia + 70) fradinhos.push({ x: b.x, y: 4, z: b.y });
      }
    }
  });
  repetir(cena, new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0x8e8c86, roughness: 0.85 }), pedras);
  repetir(cena, new THREE.CapsuleGeometry(1.4, 8, 4, 10), new THREE.MeshStandardMaterial({ color: 0x9a978f, roughness: 0.8 }), fradinhos);
}

/** Árvores na calçada, entre um poste e outro. */
function arvores(cena: THREE.Scene, pontos: THREE.Vector2[], meia: number, praia: number, ruas: Ruas): void {
  const troncos: Peca[] = [], copas: Peca[] = [];
  let i = 0;
  pontos.forEach((p, k) => {
    const trecho = pontos[(k + 1) % pontos.length].clone().sub(p);
    const passos = Math.floor(trecho.length() / 130) || (k % 6 === 0 ? 1 : 0);
    for (let j = 0; j < passos; j++) {
      for (const lado of [-1, 1]) {
        i++;
        const c = p.clone().addScaledVector(trecho, (j + 0.5) / passos), d = meia + BEIRA;
        const fora = new THREE.Vector2(-trecho.y, trecho.x).normalize().multiplyScalar(d * lado);
        const q = c.add(fora);
        if (sorteio(i) < 0.35 || q.y > praia - 20 || distancia(q, pontos) < d - 4) continue;
        if (ruas.naTransversal(q.x, q.y, 14)) continue;
        const porte = 0.75 + sorteio(i + 2) * 0.35, escala = new THREE.Vector3(porte, porte * 1.3, porte);
        troncos.push({ x: q.x, y: 16 * porte, z: q.y, escala });
        copas.push({ x: q.x, y: 46 * porte, z: q.y, escala, giro: sorteio(i + 4) * 6, cor: 0xb9c79a });
      }
    }
  });
  repetir(cena, new THREE.CylinderGeometry(1.8, 2.6, 26, 7), new THREE.MeshStandardMaterial({ color: 0x4a3b2d, roughness: 1 }), troncos);
  repetir(cena, copa(), folhagem(), copas);
}
