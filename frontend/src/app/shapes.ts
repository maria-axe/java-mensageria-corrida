import * as THREE from 'three';

// Tools used by the whole scenery.

export interface Piece {
  x: number; y: number; z: number; spin?: number; scale?: THREE.Vector3; color?: number;
}

const pictures = new THREE.TextureLoader();
const originals = new Map<string, { copies: THREE.Texture[]; texture: THREE.Texture }>();

/** Each picture is opened and sent to the graphics card only once; copies only change the repetition. */
export function picture(file: string): THREE.Texture {
  let original = originals.get(file);
  if (!original) {
    const copies: THREE.Texture[] = [];
    const texture = pictures.load(file, () => copies.forEach((c) => (c.needsUpdate = true)));
    originals.set(file, original = { copies, texture });
  }
  const copy = original.texture.clone();
  original.copies.push(copy);
  return copy;
}

export function material(color: number): THREE.MeshLambertMaterial {
  return new THREE.MeshLambertMaterial({ color: color });
}

export function texture(width: number, height: number, draw: (c: CanvasRenderingContext2D) => void) {
  const screen = document.createElement('canvas');
  screen.width = width;
  screen.height = height;
  draw(screen.getContext('2d')!);
  const t = new THREE.CanvasTexture(screen);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Material with a color photo and a relief photo, repeated side by side. */
export function photo(name: string, color: number, repeatX: number, repeatY: number, relief: number) {
  const [map, normalMap] = ['color', 'relief'].map((kind) => {
    const t = picture(`textures/${name}-${kind}.webp`);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeatX, repeatY);
    t.anisotropy = 16;
    return t;
  });
  map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshStandardMaterial({
    map, normalMap, color: color, roughness: 0.95, normalScale: new THREE.Vector2(relief, relief),
  });
}

const DISTRICT = 1300;

/**
 * Many equal pieces drawn in one go, to keep the screen light. When they add up to many
 * triangles, they are split by district: what is out of sight is not even drawn.
 */
export function repeatPieces(scene: THREE.Object3D, shape: THREE.BufferGeometry, mat: THREE.Material, pieces: Piece[]): void {
  const triangles = (shape.index ?? shape.attributes['position']).count / 3 * pieces.length;
  const districts = new Map<string, Piece[]>();
  for (const p of pieces) {
    const where = triangles < 15000 ? '' : `${Math.floor(p.x / DISTRICT)}:${Math.floor(p.z / DISTRICT)}`;
    const group = districts.get(where);
    if (group) group.push(p);
    else districts.set(where, [p]);
  }
  for (const group of districts.values()) repeatGroup(scene, shape, mat, group);
}

function repeatGroup(scene: THREE.Object3D, shape: THREE.BufferGeometry, mat: THREE.Material, pieces: Piece[]): void {
  const mesh = new THREE.InstancedMesh(shape, mat, pieces.length);
  const template = new THREE.Object3D();
  pieces.forEach((p, i) => {
    template.position.set(p.x, p.y, p.z);
    template.rotation.set(0, p.spin ?? 0, 0);
    template.scale.copy(p.scale ?? new THREE.Vector3(1, 1, 1));
    template.updateMatrix();
    mesh.setMatrixAt(i, template.matrix);
    if (p.color !== undefined) mesh.setColorAt(i, new THREE.Color(p.color));
  });
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  scene.add(mesh);
}

// fixed draw: the scenery is the same in every race
export function seededRandom(i: number): number {
  const x = Math.sin(i * 127.1) * 43758.5453;
  return x - Math.floor(x);
}

/** From a point to the closest of the race routes. Called hundreds of thousands of times: only plain numbers. */
export function distance(p: { x: number; y: number }, routes: THREE.Vector2[][]): number {
  let smallest = Infinity;
  for (const points of routes) {
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
      const a = points[j], dx = points[i].x - a.x, dy = points[i].y - a.y;
      const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
      const ex = p.x - a.x - dx * t, ey = p.y - a.y - dy * t;
      smallest = Math.min(smallest, ex * ex + ey * ey);
    }
  }
  return Math.sqrt(smallest);
}
