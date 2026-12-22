import * as THREE from 'three';

// Ferramentas usadas por todo o cenário.

export interface Peca {
  x: number; y: number; z: number; giro?: number; escala?: THREE.Vector3; cor?: number;
}

const imagens = new THREE.TextureLoader();
const originais = new Map<string, { copias: THREE.Texture[]; textura: THREE.Texture }>();

/** Cada imagem é aberta e enviada à placa de vídeo uma vez só; as cópias só mudam a repetição. */
function imagem(arquivo: string): THREE.Texture {
  let original = originais.get(arquivo);
  if (!original) {
    const copias: THREE.Texture[] = [];
    const textura = imagens.load(arquivo, () => copias.forEach((c) => (c.needsUpdate = true)));
    originais.set(arquivo, original = { copias, textura });
  }
  const copia = original.textura.clone();
  original.copias.push(copia);
  return copia;
}

export function material(cor: number): THREE.MeshLambertMaterial {
  return new THREE.MeshLambertMaterial({ color: cor });
}

export function textura(largura: number, altura: number, desenhar: (c: CanvasRenderingContext2D) => void) {
  const tela = document.createElement('canvas');
  tela.width = largura;
  tela.height = altura;
  desenhar(tela.getContext('2d')!);
  const t = new THREE.CanvasTexture(tela);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Material com foto de cor e de relevo, repetidas lado a lado. */
export function foto(nome: string, cor: number, repetirX: number, repetirY: number, relevo: number) {
  const [map, normalMap] = ['cor', 'relevo'].map((tipo) => {
    const t = imagem(`texturas/${nome}-${tipo}.webp`);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repetirX, repetirY);
    t.anisotropy = 16;
    return t;
  });
  map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshStandardMaterial({
    map, normalMap, color: cor, roughness: 0.95, normalScale: new THREE.Vector2(relevo, relevo),
  });
}

const BAIRRO = 1300;

/**
 * Muitas peças iguais desenhadas de uma vez só, para a tela não pesar. Quando somam muitos
 * triângulos, são separadas por bairro: o que está fora da vista nem é desenhado.
 */
export function repetir(cena: THREE.Scene, forma: THREE.BufferGeometry, mat: THREE.Material, pecas: Peca[]): void {
  const triangulos = (forma.index ?? forma.attributes['position']).count / 3 * pecas.length;
  const bairros = new Map<string, Peca[]>();
  for (const p of pecas) {
    const onde = triangulos < 15000 ? '' : `${Math.floor(p.x / BAIRRO)}:${Math.floor(p.z / BAIRRO)}`;
    bairros.set(onde, [...(bairros.get(onde) ?? []), p]);
  }
  for (const grupo of bairros.values()) repetirGrupo(cena, forma, mat, grupo);
}

function repetirGrupo(cena: THREE.Scene, forma: THREE.BufferGeometry, mat: THREE.Material, pecas: Peca[]): void {
  const malha = new THREE.InstancedMesh(forma, mat, pecas.length);
  const molde = new THREE.Object3D();
  pecas.forEach((p, i) => {
    molde.position.set(p.x, p.y, p.z);
    molde.rotation.set(0, p.giro ?? 0, 0);
    molde.scale.copy(p.escala ?? new THREE.Vector3(1, 1, 1));
    molde.updateMatrix();
    malha.setMatrixAt(i, molde.matrix);
    if (p.cor !== undefined) malha.setColorAt(i, new THREE.Color(p.cor));
  });
  malha.castShadow = true;
  malha.receiveShadow = true;
  cena.add(malha);
}

// sorteio fixo: o cenário sai igual em toda corrida
export function sorteio(i: number): number {
  const x = Math.sin(i * 127.1) * 43758.5453;
  return x - Math.floor(x);
}

export function distancia(p: THREE.Vector2, pontos: THREE.Vector2[]): number {
  let menor = Infinity;
  pontos.forEach((a, i) => {
    const ab = pontos[(i + 1) % pontos.length].clone().sub(a);
    const t = Math.max(0, Math.min(1, p.clone().sub(a).dot(ab) / (ab.lengthSq() || 1)));
    menor = Math.min(menor, p.distanceTo(a.clone().addScaledVector(ab, t)));
  });
  return menor;
}
