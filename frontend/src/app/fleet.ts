import * as THREE from 'three';
import { BodyShape, Sheet, simpleWheel } from './car-body';
import { Design, Kind, mirrors, pane, windows } from './garage';
import { texture } from './shapes';

// The everyday vehicles of the city: our own designs, with no brands. In metres, front at +x.

const { BLACK, GRILLE, CHROME, HEADLIGHT, BRAKE_LIGHT, WHITE, CREASE, AMBER } = Sheet;
const engine = { cylinders: 4, rough: 0.1 };

const SEDAN: BodyShape = {
  length: 4.6, width: 1.8, radius: 0.325, axles: [1.42, -1.3], clearance: 0.17, squareness: 5, crown: 0.035,
  hood: [[-2.3, 0.97], [-1.9, 1.01], [-1, 0.98], [0, 0.94], [1, 0.95], [1.6, 0.87], [2.1, 0.76], [2.3, 0.68]],
  outline: [[-2.3, 0.9], [-1.8, 0.98], [-1, 1], [1.2, 1], [1.85, 0.97], [2.3, 0.88]], fenders: [0.02, 0.015], widening: [0.025, 0.025],
  front: [[0.17, 0.06], [0.35, 0], [0.55, 0.02], [0.72, 0.12]], back: [[0.17, 0.1], [0.35, 0], [0.65, 0], [0.97, 0.08]], curve: [0.3, 0.16],
  roof: [[-1.95, 0.98], [-1.5, 1.17], [-0.95, 1.38], [-0.4, 1.46], [0.1, 1.46], [0.5, 1.36], [1, 1.12], [1.4, 0.92]], cabin: 0.77, lean: 0.22,
};
const HATCH: BodyShape = {
  length: 3.95, width: 1.72, radius: 0.31, axles: [1.22, -1.24], clearance: 0.18, squareness: 5, crown: 0.035,
  hood: [[-1.97, 0.95], [-1.4, 0.98], [0, 0.96], [0.9, 0.98], [1.4, 0.9], [1.8, 0.78], [1.97, 0.68]],
  outline: [[-1.97, 0.92], [-1.5, 0.99], [1, 1], [1.6, 0.96], [1.97, 0.87]], fenders: [0.02, 0.02], widening: [0.03, 0.03],
  front: [[0.18, 0.06], [0.36, 0], [0.55, 0.02], [0.75, 0.12]], back: [[0.18, 0.08], [0.35, 0], [0.95, 0.03]], curve: [0.28, 0.14],
  roof: [[-1.9, 0.95], [-1.78, 1.18], [-1.5, 1.42], [-0.9, 1.51], [-0.1, 1.51], [0.35, 1.42], [0.85, 1.17], [1.22, 0.95]], cabin: 0.75, lean: 0.18,
};

/** Doors, lights and grille, at the ends of a body of any length. */
function face(p: Sheet, f: BodyShape, tailTop: number): void {
  const tip = f.length / 2;
  p.side((l) => {
    l.shape(CHROME, [tip - 0.5, 0.76, tip + 0.1, 0.7, tip + 0.1, 0.57, tip - 0.36, 0.6], 0.02);
    l.shape(BRAKE_LIGHT, [-tip + 0.34, tailTop, -tip - 0.1, tailTop, -tip - 0.1, tailTop - 0.17, -tip + 0.26, tailTop - 0.13], 0.02);
    l.line(CREASE, 0.01, [0.98, 0.9, 1, 0.34, 0.86, 0.24, -0.08, 0.24, -0.08, 0.93]).line(CREASE, 0.01, [-0.08, 0.24, -0.82, 0.24, -0.98, 0.62, -1.04, 0.94]);
    l.line(CREASE, 0.012, [tip - 0.55, 0.66, -tip + 0.4, 0.74]).box(CHROME, 0, 0.8, 0.17, 0.026).box(CHROME, -0.95, 0.81, 0.17, 0.026);
  });
  p.front((l) => {
    l.shape(CHROME, [0.42, 0.68, 0.95, 0.74, 0.95, 0.56, 0.46, 0.57], 0.02).circle(HEADLIGHT, 0.56, 0.625, 0.045).circle(HEADLIGHT, 0.7, 0.635, 0.045);
    l.box(BLACK, -0.4, 0.57, 0.78, 0.1, 0.02).line(CHROME, 0.014, [0, 0.62, 0.37, 0.62]);
    l.shape(GRILLE, [-0.4, 0.45, 0.6, 0.45, 0.52, 0.26, -0.4, 0.26], 0.03).box(WHITE, -0.1, 0.38, 0.32, 0.1).circle(HEADLIGHT, 0.72, 0.34, 0.03);
  });
  p.back((l) => {
    l.box(BRAKE_LIGHT, 0.5, tailTop - 0.16, 0.5, 0.15, 0.02).box(AMBER, 0.52, tailTop - 0.215, 0.3, 0.045);
    l.box(WHITE, -0.1, 0.62, 0.3, 0.11).box(BLACK, -0.4, 0.2, 0.95, 0.12, 0.02).line(CREASE, 0.012, [0, 0.52, 0.85, 0.52]);
  });
}

function sedan(name: string, color: number): Design {
  return {
    name, style: '', engine, color, rim: 0x9a9da3, shape: SEDAN,
    draw(p) {
      windows(p, [0.4, 1.3], [-1.85, -1.0], 0.68, 0.56);
      p.side((l) => pane(l, [1.12, 0.99, 0.5, 1.28, 0, 1.36, -0.5, 1.36, -1.0, 1.27, -1.42, 1.05, -1.36, 1.01], [[-0.08, 0.98, -0.12, 1.38], [-1, 0.98, -1.02, 1.3]]));
      face(p, SEDAN, 0.93);
    },
    extras: (f) => mirrors(f, 0.95),
  };
}

export const EVERYDAY = {
  sedan: sedan('City sedan', 0x9a9da3),
  hatch: {
    name: 'City hatch', style: '', engine, color: 0xa01818, rim: 0x9a9da3, shape: HATCH,
    draw(p) {
      windows(p, [0.28, 1.14], [-1.9, -1.72], 0.66, 0.54);
      p.side((l) => pane(l, [1, 1.02, 0.42, 1.3, 0, 1.38, -0.9, 1.37, -1.45, 1.27, -1.6, 1.06, -1.5, 1.02], [[-0.08, 1, -0.1, 1.4], [-1, 1, -1.04, 1.38]]));
      face(p, HATCH, 1);
      p.back((l) => l.box(Sheet.GLASS, -0.4, 1.06, 0.98, 0.28, 0.04));
    },
    extras: (f) => mirrors(f, 0.85),
  } satisfies Design as Design,
  taxi: sedan('Taxi', 0xf2b300),
  police: sedan('Police', 0xe9ebee),
};

export interface Decal { shape: THREE.BufferGeometry; map: THREE.Texture; glow?: number }

/** A picture on both flanks. Each side has its own plane, so the text is never mirrored. */
function onFlanks(width: number, height: number, y: number, z: number, map: THREE.Texture, glow = 0): Decal[] {
  return [0, Math.PI].map((spin) => ({ map, glow,
    shape: new THREE.PlaneGeometry(width, height).rotateX(-0.03).translate(0, y, z).rotateY(spin) }));
}

function lettering(width: number, height: number, draw: (c: CanvasRenderingContext2D) => void): THREE.Texture {
  const t = texture(width, height, draw);
  t.anisotropy = 8;
  return t;
}

export function taxiDecals(): Decal[] {
  const band = lettering(1024, 96, (c) => {
    c.fillStyle = '#143a8c';
    c.fillRect(0, 0, 1024, 96);
    c.fillStyle = '#fff';
    c.font = 'bold 72px sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('T A X I', 512, 52);
  });
  const sign = lettering(256, 80, (c) => {
    c.fillStyle = '#fff3c4';
    c.fillRect(0, 0, 256, 80);
    c.fillStyle = '#111';
    c.font = 'bold 64px sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('TAXI', 128, 43);
  });
  return [...onFlanks(1.85, 0.17, 0.6, 0.925, band), { map: sign, glow: 0.7, shape: new THREE.BoxGeometry(0.14, 0.15, 0.5).translate(-0.1, 1.52, 0) }];
}

export function policeDecals(): Decal[] {
  const doors = lettering(1024, 300, (c) => {
    c.fillStyle = '#0d1f4d';
    c.beginPath(); // a dark band that rises towards the back
    c.moveTo(0, 60); c.lineTo(1024, 0); c.lineTo(980, 300); c.lineTo(60, 300);
    c.fill();
    c.fillStyle = '#d9a520';
    c.beginPath();
    c.moveTo(0, 60); c.lineTo(1024, 0); c.lineTo(1024, 16); c.lineTo(0, 76);
    c.fill();
    c.fillStyle = '#fff';
    c.font = 'italic 900 150px sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('POLICE', 512, 180);
  });
  const hood = lettering(512, 128, (c) => {
    c.fillStyle = '#e9ebee';
    c.fillRect(0, 0, 512, 128);
    c.fillStyle = '#0d1f4d';
    c.font = '900 110px sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('POLICE', 256, 68);
  });
  return [...onFlanks(1.8, 0.52, 0.58, 0.93, doors),
    { map: hood, shape: new THREE.PlaneGeometry(1.0, 0.25).rotateX(-Math.PI / 2).rotateY(Math.PI / 2).rotateZ(-0.19).translate(1.72, 0.875, 0) }];
}

/** The light bar on the roof, without its lamps, and the bar that protects the front. */
export function policeGear(): { material: Kind; shape: THREE.BufferGeometry }[] {
  const cube = (material: Kind, x: number, y: number, z: number, cx: number, cy: number, cz: number) =>
    ({ material, shape: new THREE.BoxGeometry(cx, cy, cz).translate(x, y, z) });
  return [cube('black', -0.1, 1.49, 0, 0.3, 0.04, 1.16), cube('detail', -0.1, 1.55, 0, 0.27, 0.1, 0.22),
    cube('black', 2.33, 0.48, 0, 0.05, 0.05, 1.0), cube('black', 2.33, 0.66, 0, 0.05, 0.05, 0.9),
    ...[-0.38, 0.38].map((z) => cube('black', 2.32, 0.52, z, 0.06, 0.42, 0.06)), cube('metal', 0.92, 1.03, 0.86, 0.1, 0.1, 0.08)];
}

export const BUS_COLORS = [0xffffff, 0xffd9a8, 0xbfe0ff, 0xd8ffd0];

/** A city bus: a long box, with drawn sides and a lit interior. */
export function bus(): { shape: THREE.BufferGeometry; materials: THREE.Material[]; wheels: ReturnType<typeof simpleWheel> } {
  const length = 10, height = 2.75, width = 2.5;
  const paint = (w: number, h: number, draw: (c: CanvasRenderingContext2D, light: boolean) => void) => {
    const [map, emissiveMap] = [false, true].map((light) => lettering(w, h, (c) => {
      c.fillStyle = light ? '#000' : '#d8dade';
      c.fillRect(0, 0, w, h);
      draw(c, light);
    }));
    return new THREE.MeshStandardMaterial({ map, emissiveMap, emissive: 0xffffff, emissiveIntensity: 0.9, roughness: 0.4, metalness: 0.2 });
  };
  const box = (c: CanvasRenderingContext2D, color: string, x: number, y: number, w: number, h: number) => { c.fillStyle = color; c.fillRect(x, y, w, h); };
  const side = (doors: boolean) => paint(1024, 282, (c, light) => {
    if (!light) {
      box(c, '#1c5fa8', 0, 170, 1024, 60);
      box(c, '#e08a1e', 0, 160, 1024, 10);
      box(c, '#1a1b1e', 0, 262, 1024, 20);
      box(c, '#101216', 20, 40, 984, 104);
    }
    for (let x = 30; x < 990; x += 107) { // passengers behind the windows
      box(c, light ? '#7d7658' : '#3a3a34', x, 46, 98, 92);
      for (let k = 0; k < 2; k++) if ((x * 7 + k * 5) % 3) {
        c.fillStyle = light ? '#15130f' : '#0c0c0c';
        c.beginPath(); c.arc(x + 26 + k * 46, 104, 11, 0, 7); c.rect(x + 12 + k * 46, 114, 28, 24); c.fill();
      }
    }
    if (doors) for (const x of [60, 560]) {
      box(c, light ? '#857d5c' : '#22242a', x, 44, 96, 212);
      box(c, light ? '#000' : '#0b0c0f', x + 46, 44, 5, 212);
    }
  });
  const end = (front: boolean) => paint(512, 563, (c, light) => {
    if (!light) {
      box(c, '#1c5fa8', 0, 340, 512, 120);
      box(c, '#0d1014', 26, 90, 460, front ? 230 : 180);
      box(c, '#1a1b1e', 0, 520, 512, 43);
      box(c, '#e8e8e4', 206, 470, 100, 34);
    }
    if (front) {
      box(c, light ? '#3a3728' : '#1c1d1e', 34, 98, 444, 214);
      box(c, '#0a0a0a', 60, 20, 392, 62);
      c.fillStyle = '#ffb020';
      c.font = 'bold 50px monospace';
      c.fillText('474 CENTRO', 104, 68);
    }
    for (const x of [50, 402]) box(c, front ? '#ffffff' : light ? '#c01208' : '#ff2414', x, 410, 60, front ? 34 : 60);
  });
  const roof = new THREE.MeshStandardMaterial({ color: 0xb8bbc0, roughness: 0.6 });
  const wheels = simpleWheel(0.48).map(({ material, shape }) => ({ material, shape }));
  return { shape: new THREE.BoxGeometry(length, height, width).translate(0, 0.32 + height / 2, 0),
    materials: [end(true), end(false), roof, roof, side(true), side(false)], wheels };
}
