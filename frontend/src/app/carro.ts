import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { Foto } from './cena';
import { borrao } from './efeitos';
import { Detalhe, Folha, Forma, construirForma, pintura as pintar, porDentro, rodaFunda, rodaSimples } from './carroceria';
import { GARAGEM, Projeto } from './garagem';
import type { Vaga } from './ruas';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

// Modelo "Car Concept" (Khronos, CC BY 4.0), modificado. Créditos em public/CREDITOS.md.

const TAMANHO = 8; // o modelo está em metros; aqui um metro vale 8

export interface Veiculo {
  grupo: THREE.Group;
  mover(x: number, z: number, foto: Foto, passos: number): void;
}

const brilho = borrao();

export interface Modelos { detalhado: THREE.Group; leve: THREE.Group; materiais: Materiais }
type Materiais = Record<string, THREE.Material>;

export async function carregarModelos(): Promise<Modelos> {
  const leitor = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const [detalhado, leve, materiais] = await Promise.all([
    leitor.loadAsync('carro/carro.glb'), leitor.loadAsync('carro/carro-leve.glb'), criarMateriais(),
  ]);
  return { detalhado: detalhado.scene, leve: leve.scene, materiais };
}

async function criarMateriais(): Promise<Materiais> {
  const imagens = new THREE.TextureLoader();
  const [lateral, banda] = await Promise.all([
    imagens.loadAsync('texturas/pneu-relevo.webp'), imagens.loadAsync('texturas/banda-relevo.webp')]);
  for (const t of [lateral, banda]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.flipY = false; // convenção do formato glTF
  }
  banda.repeat.set(1, 4);
  const padrao = (color: number, roughness: number, metalness = 0) =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness });
  const luz = (color: number, emissiveIntensity: number) =>
    new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity });
  return {
    vidro: new THREE.MeshPhysicalMaterial({ color: 0x05080b, roughness: 0.03, clearcoat: 1 }),
    detalhe: new THREE.MeshPhysicalMaterial({ color: 0x0c0d0f, roughness: 0.4, clearcoat: 0.6 }),
    preto: new THREE.MeshStandardMaterial({ color: 0x08080a, roughness: 0.6, side: THREE.DoubleSide }),
    metal: new THREE.MeshStandardMaterial({ color: 0x9a9da3, roughness: 0.3, metalness: 1, side: THREE.DoubleSide }),
    aro: padrao(0xb9bcc2, 0.22, 1),
    pneu: new THREE.MeshStandardMaterial({ color: 0x121213, roughness: 0.75, normalMap: lateral }),
    banda: new THREE.MeshStandardMaterial({ color: 0x0e0e0f, roughness: 0.85, normalMap: banda }),
    farol: luz(0xf4f8ff, 3),
    freio: luz(0xff1505, 2.5),
    seta: padrao(0x8a3a05, 0.3),
  };
}

interface Parte { forma: THREE.BufferGeometry; material: string }
interface Desmontado { corpo: Parte[]; rodas: { centro: THREE.Vector3; partes: Parte[] }[] }

const RODAS = ['WheelFrontL', 'WheelFrontR', 'WheelRearL', 'WheelRearR'];

/** Separa carroceria e rodas, tudo em metros. A roda fica centrada no próprio eixo. */
function desmontar(modelo: THREE.Group): Desmontado {
  modelo.updateMatrixWorld(true);
  const partes = (raiz: THREE.Object3D): Parte[] => {
    const lista: Parte[] = [];
    raiz.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const forma = new THREE.BufferGeometry().setIndex(o.geometry.index);
      for (const nome of ['position', 'normal', 'uv']) { // o arquivo guarda números compactados
        const de = o.geometry.getAttribute(nome);
        const valores = new Float32Array(de.count * de.itemSize);
        for (let i = 0; i < de.count; i++) for (let k = 0; k < de.itemSize; k++) valores[i * de.itemSize + k] = de.getComponent(i, k);
        forma.setAttribute(nome, new THREE.BufferAttribute(valores, de.itemSize));
      }
      lista.push({ forma: forma.applyMatrix4(o.matrixWorld), material: (o.material as THREE.Material).name });
    });
    return lista;
  };
  return {
    corpo: partes(modelo.getObjectByName('corpo')!),
    rodas: RODAS.map((nome) => {
      const roda = modelo.getObjectByName(nome)!;
      const centro = new THREE.Box3().setFromObject(roda).getCenter(new THREE.Vector3());
      const lista = partes(roda);
      lista.forEach((p) => p.forma.translate(-centro.x, -centro.y, -centro.z));
      return { centro, partes: lista };
    }),
  };
}

const desmontados = new Map<THREE.Group, Desmontado>();
const prontos = new Map<string, Carroceria>(); // cada carro é construído uma vez só

interface Carroceria extends Desmontado { escala: number; tinta(cor: number, aceso: boolean): THREE.MeshPhysicalMaterial }

function carroceria(modelos: Modelos, detalhe: Detalhe, projeto: Projeto): Carroceria {
  const modelo = detalhe === 'alto' ? modelos.detalhado : modelos.leve;
  const chave = detalhe + projeto.nome;
  if (prontos.has(chave)) return prontos.get(chave)!;
  if (!desmontados.has(modelo)) desmontados.set(modelo, desmontar(modelo));
  const base = desmontados.get(modelo)!;
  const pronta = projeto.forma ? construir(projeto, projeto.forma, base, detalhe) : {
    ...base, escala: 1, tinta: (cor: number) => new THREE.MeshPhysicalMaterial({ color: cor, metalness: 0.6, roughness: 0.34, clearcoat: 1, clearcoatRoughness: 0.26 }) };
  prontos.set(chave, pronta);
  return pronta;
}

const folhas = new Map<string, THREE.Texture>();
function folhaDe(projeto: Projeto): THREE.Texture {
  if (!folhas.has(projeto.nome)) {
    const folha = new Folha();
    projeto.desenhar?.(folha);
    const textura = new THREE.CanvasTexture(folha.tela);
    textura.flipY = false;
    textura.anisotropy = 8;
    folhas.set(projeto.nome, textura);
  }
  return folhas.get(projeto.nome)!;
}

/** Junta as peças de mesmo material: menos peças, desenho mais rápido. */
function juntar(partes: Parte[], limpar: (g: THREE.BufferGeometry) => THREE.BufferGeometry): Parte[] {
  const grupos = new Map<string, THREE.BufferGeometry[]>();
  for (const p of partes) grupos.set(p.material, [...(grupos.get(p.material) ?? []), limpar(p.forma)]);
  return [...grupos].map(([material, formas]) => ({ material, forma: mergeGeometries(formas) }));
}

/** Monta a carroceria desenhada em garagem.ts e encaixa nela as rodas do modelo. */
function construir(projeto: Projeto, f: Forma, base: Desmontado, detalhe: Detalhe): Carroceria {
  const grupos = new Map<string, THREE.BufferGeometry[]>([['pele', construirForma(f, detalhe)], ['preto', porDentro(f)]]);
  for (const { material, forma } of projeto.extras?.(f) ?? []) grupos.set(material, [...(grupos.get(material) ?? []), forma]);
  const limpar = (g: THREE.BufferGeometry) => { // para juntar, todas precisam ter os mesmos dados
    const nova = g.index ? g.toNonIndexed() : g;
    for (const nome of Object.keys(nova.attributes)) if (nome !== 'position' && nome !== 'normal') nova.deleteAttribute(nome);
    return nova;
  };
  const corpo = juntar([...grupos].flatMap(([material, formas]) => formas.map((forma) => ({ material, forma }))), limpar);
  if (projeto.rodaFunda || detalhe === 'baixo') {
    const face = juntar(detalhe === 'baixo' ? rodaSimples(f.raio) : rodaFunda(f.raio), limpar);
    const outroLado = face.map((p) => ({ material: p.material, forma: p.forma.clone().rotateY(Math.PI) }));
    base = { ...base, rodas: base.rodas.map(({ centro }) => ({ centro: centro.clone().setY(f.raio), partes: centro.z > 0 ? face : outroLado })) };
  }
  const escala = f.raio / base.rodas[0].centro.y;
  const caixa = new THREE.Box3();
  base.rodas[0].partes.forEach((p) => { p.forma.computeBoundingBox(); caixa.union(p.forma.boundingBox!); });
  const z = f.largura / 2 - 0.015 - (caixa.max.z - caixa.min.z) / 2 * escala;
  return {
    corpo, escala, tinta: (cor, aceso) => pintar(folhaDe(projeto), f, cor, aceso),
    rodas: base.rodas.map((r, i) => ({ partes: r.partes,
      centro: new THREE.Vector3(f.eixos[i < 2 ? 0 : 1], f.raio, Math.sign(r.centro.z) * (z + f.alarga[i < 2 ? 0 : 1] * 0.8)) })),
  };
}

export function criarCarro(modelos: Modelos, cor: number, detalhado: boolean, projeto: Projeto): Veiculo {
  const grupo = new THREE.Group();
  const corpo = new THREE.Group();
  const { corpo: partes, rodas: partesDaRoda, escala, tinta } = carroceria(modelos, detalhado ? 'alto' : 'medio', projeto);
  const pele = tinta(cor, true);
  const pintura = new THREE.MeshPhysicalMaterial({ color: cor, metalness: 0.5, roughness: 0.36, clearcoat: 1, clearcoatRoughness: 0.26 });
  const aro = new THREE.MeshStandardMaterial({ color: projeto.aro, roughness: 0.25, metalness: 0.95 });
  const montar = (lista: Parte[], onde: THREE.Object3D) => {
    for (const { forma, material } of lista) {
      const malha = new THREE.Mesh(forma, material === 'pele' ? pele : material === 'pintura' ? (projeto.forma ? pintura : pele)
        : material === 'aro' ? aro : modelos.materiais[material]);
      malha.receiveShadow = true;
      malha.castShadow = detalhado || ['pele', 'pintura', 'pneu'].includes(material); // robô: só o que faz diferença
      onde.add(malha);
    }
  };
  montar(partes, corpo);
  corpo.scale.setScalar(TAMANHO);
  grupo.add(corpo);

  // cada roda tem dois grupos: "direcao" vira para os lados, "giro" roda
  const rodas = partesDaRoda.map(({ centro, partes: lista }) => {
    const direcao = new THREE.Group(), giro = new THREE.Group();
    direcao.position.copy(centro).multiplyScalar(TAMANHO);
    giro.scale.setScalar(TAMANHO * escala);
    // aro claro: os raios, que no modelo são pretos, também ficam prateados
    montar(projeto.aro > 0x909090 && !projeto.rodaFunda ? lista.map((p) => p.material === 'preto' ? { ...p, material: 'aro' } : p) : lista, giro);
    direcao.add(giro);
    grupo.add(direcao);
    return { direcao, giro };
  });

  // sombra no chão, facho do farol e clarão das lanternas
  const noChao = (cor: number, x: number, l: number, f: number, opacity: number, soma: boolean) => {
    const plano = new THREE.Mesh(new THREE.PlaneGeometry(l, f).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({
      map: brilho, color: cor, transparent: true, opacity, depthWrite: false,
      blending: soma ? THREE.AdditiveBlending : THREE.NormalBlending }));
    plano.position.set(x, 0.45, 0);
    grupo.add(plano);
  };
  noChao(0x000000, 0, 56, 32, 0.85, false);
  noChao(0xff2a18, -28, 40, 30, 0.16, true);
  noChao(cor, 0, 62, 40, detalhado ? 0.5 : 0.28, true); // neon embaixo do carro
  if (!detalhado) noChao(0xe8f0ff, 62, 110, 46, 0.4, true); // o seu farol é uma luz de verdade

  // chama do nitro, uma em cada escapamento
  const chamas = [-3.2, 3.2].map((z) => {
    const chama = new THREE.Sprite(new THREE.SpriteMaterial({
      map: brilho, color: 0x3f8fe0, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    chama.position.set(-16.5, 3.4, z);
    chama.visible = false;
    grupo.add(chama);
    return chama;
  });

  let anterior = 0, volante = 0, velocidadeAntes = 0, empino = 0;
  return {
    grupo,
    mover(x, z, foto, passos) {
      grupo.position.set(x, 0, z);
      grupo.rotation.y = -foto.angulo;
      const suave = 1 - Math.pow(0.82, passos);
      const curva = Math.atan2(Math.sin(foto.angulo - anterior), Math.cos(foto.angulo - anterior)) / Math.max(passos, 0.2);
      anterior = foto.angulo;
      // na derrapagem as rodas da frente apontam para onde o carro vai
      const vira = foto.derrapando ? foto.deslize : curva * 9;
      volante += (THREE.MathUtils.clamp(-vira, -0.6, 0.6) - volante) * suave;
      const puxao = THREE.MathUtils.clamp((foto.velocidade - velocidadeAntes) / Math.max(passos, 0.2), -0.25, 0.25);
      velocidadeAntes = foto.velocidade;
      empino += (puxao - empino) * suave * 0.5;
      corpo.rotation.x = -THREE.MathUtils.clamp(curva * foto.velocidade, -0.4, 0.4) * 0.16; // inclina na curva
      corpo.rotation.z = empino * 0.16; // levanta o bico ao acelerar, abaixa ao frear
      rodas.forEach((r, i) => {
        r.giro.rotation.z -= (foto.velocidade * passos) / (partesDaRoda[0].centro.y * TAMANHO);
        if (i < 2) r.direcao.rotation.y = volante;
      });
      for (const chama of chamas) {
        chama.visible = foto.nitroLigado;
        chama.scale.setScalar(7 + Math.random() * 5);
      }
    },
  };
}

const PERTO = 1700, POR_MODELO = 16;

/**
 * Carros estacionados. São centenas de vagas, mas só as mais próximas são desenhadas:
 * a função devolvida escolhe quais, conforme o lugar da câmera.
 */
export function estacionar(cena: THREE.Scene, modelos: Modelos, vagas: Vaga[]): (x: number, z: number) => void {
  const lataria = new THREE.MeshStandardMaterial({ roughness: 0.4, metalness: 0.5 });
  const apagado = new THREE.MeshStandardMaterial({ color: 0x3a1210, roughness: 0.3 });
  const grupos = [3, 6, 8].map((qual, vez) => {
    const { corpo, rodas, escala, tinta } = carroceria(modelos, 'baixo', GARAGEM[qual]);
    const pele = tinta(0xffffff, false);
    // o carro inteiro vira uma peça por material, já no tamanho certo
    const partes = corpo.map((p) => ({ material: p.material, forma: p.forma.clone() }));
    for (const { centro, partes: daRoda } of rodas) {
      for (const p of daRoda) partes.push({ material: p.material, forma: p.forma.clone().scale(escala, escala, escala).translate(centro.x, centro.y, centro.z) });
    }
    const malhas = juntar(partes, (g) => {
      const nova = g.index ? g.toNonIndexed() : g;
      if (!nova.attributes['uv']) nova.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(nova.attributes['position'].count * 2), 2));
      return nova;
    }).map(({ material, forma }) => {
      const mat = material === 'pele' ? pele : material === 'pintura' ? lataria
        : material === 'farol' || material === 'freio' ? apagado : modelos.materiais[material];
      const malha = new THREE.InstancedMesh(forma.scale(TAMANHO, TAMANHO, TAMANHO), mat, POR_MODELO);
      malha.frustumCulled = false; // já são só os próximos
      if (mat === pele || mat === lataria) malha.setColorAt(0, new THREE.Color());
      cena.add(malha);
      return malha;
    });
    return { malhas, minhas: vagas.filter((_, i) => i % 3 === vez) };
  });

  const lugar = new THREE.Matrix4(), cor = new THREE.Color();
  let ultimoX = Infinity, ultimoZ = Infinity;
  return (x, z) => {
    if (Math.hypot(x - ultimoX, z - ultimoZ) < 80) return;
    ultimoX = x;
    ultimoZ = z;
    for (const { malhas, minhas } of grupos) {
      const perto = minhas.map((v) => ({ v, d: Math.hypot(v.x - x, v.z - z) })).filter((p) => p.d < PERTO)
        .sort((a, b) => a.d - b.d).slice(0, POR_MODELO);
      for (const malha of malhas) {
        malha.count = perto.length;
        perto.forEach(({ v }, i) => {
          malha.setMatrixAt(i, lugar.makeRotationY(v.giro).setPosition(v.x, 0, v.z));
          if (malha.instanceColor) malha.setColorAt(i, cor.setHex(v.cor));
        });
        malha.instanceMatrix.needsUpdate = true;
        if (malha.instanceColor) malha.instanceColor.needsUpdate = true;
      }
    }
  };
}
