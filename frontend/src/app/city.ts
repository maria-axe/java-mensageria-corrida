import * as THREE from 'three';
import { Piece, distance, repeatPieces, seededRandom, texture } from './shapes';
import { Lamppost, groundLight } from './lights';
import { CURB, Streets } from './streets';
import { TOWER, VIADUCTS, Way } from './expressway';
import { DECK } from './elevation';
import { weathered } from './surfaces';

// Buildings, shops, signs and lampposts. One metre is 8 units.

const WINDOW = 28, FLOOR = 24, TILE = 16; // each facade picture has 16 by 16 windows
const FRONTAGE = 64; // minimum distance between the asphalt and a building

/** Merges many boxes into a single mesh, with windows always the same size. */
class Blocks {
  private readonly p: number[] = [];
  private readonly n: number[] = [];
  private readonly uv: number[] = [];
  private readonly color: number[] = [];

  constructor(private readonly u: number, private readonly v: number) { }

  box(x: number, z: number, spin: number, width: number, depth: number,
        from: number, until: number, tone: THREE.Color, seed: number, roof = false): this {
    const c = Math.cos(spin), s = Math.sin(spin);
    const corner = (a: number, b: number) => [x + a * c + b * s, z - a * s + b * c];
    const l = width / 2, f = depth / 2;
    const corners = [corner(-l, f), corner(l, f), corner(l, -f), corner(-l, -f)];
    const jump = Math.floor(seed * TILE) / TILE;
    for (let i = 0; i < 4 && !roof; i++) {
      const [ax, az] = corners[i], [bx, bz] = corners[(i + 1) % 4];
      const length = i % 2 ? depth : width;
      const u0 = jump + i * 0.25, u1 = u0 + Math.round((length / this.u) * TILE) / TILE;
      const v0 = this.v < 50 ? 0 : jump, v1 = v0 + (until - from) / this.v;
      const nx = (bz - az) / -length, nz = (bx - ax) / length;
      this.frame([ax, from, az, bx, from, bz, bx, until, bz, ax, until, az], [-nx, 0, nz], [u0, v0, u1, v0, u1, v1, u0, v1], tone);
    }
    if (roof) {
      const [a, b, d, e] = corners;
      this.frame([a[0], until, a[1], b[0], until, b[1], d[0], until, d[1], e[0], until, e[1]], [0, 1, 0], [0, 0, 1, 0, 1, 1, 0, 1], tone);
    }
    return this;
  }

  /** A solid piece: walls, top and the underside, which is what one sees from the street. */
  ledge(x: number, z: number, spin: number, width: number, depth: number, from: number, until: number, tone: THREE.Color): void {
    this.box(x, z, spin, width, depth, from, until, tone, 0).box(x, z, spin, width, depth, from, until, tone, 0, true);
    const c = Math.cos(spin), s = Math.sin(spin), l = width / 2, f = depth / 2;
    const [a, b, d, e] = [[-l, f], [-l, -f], [l, -f], [l, f]].map(([p, q]) => [x + p * c + q * s, from, z - p * s + q * c]);
    this.frame([...a, ...b, ...d, ...e], [0, -1, 0], [0, 0, 1, 0, 1, 1, 0, 1], tone);
  }

  private frame(p: number[], n: number[], uv: number[], tone: THREE.Color): void {
    for (const i of [0, 1, 2, 0, 2, 3]) {
      this.p.push(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]);
      this.n.push(...n);
      this.uv.push(uv[i * 2], uv[i * 2 + 1]);
      this.color.push(tone.r, tone.g, tone.b);
    }
  }

  assemble(scene: THREE.Scene, mat: THREE.MeshStandardMaterial): void {
    const shape = new THREE.BufferGeometry();
    shape.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    shape.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    shape.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    shape.setAttribute('color', new THREE.Float32BufferAttribute(this.color, 3));
    mat.vertexColors = true;
    scene.add(new THREE.Mesh(shape, mat));
  }
}

const HOUSE_LIGHT = ['#ffd79a', '#ffc274', '#ffe9c8', '#fff4e0', '#cfe2ff', '#ffb45e'];

const FRAMES = [[7, 16, 50, 34], [2, 10, 60, 44], [15, 14, 34, 34], [2, 4, 60, 52]]; // x, y, width and height of the glass

/** Draws the facade twice: as it is, and only what is lit. The matter of the walls comes from a photo. */
function facade(kind: number): THREE.MeshStandardMaterial {
  const px = 64, [mx, my, w, h] = FRAMES[kind];
  const walls = (c: CanvasRenderingContext2D) => {
    c.fillStyle = ['#b9b2a6', '#5a6068', '#c4b2a4', '#2a3643'][kind];
    c.fillRect(0, 0, px * TILE, px * TILE);
    for (let a = 0; a < TILE; a++) for (let j = 0; j < TILE; j++) {
      const x = j * px, y = a * px, luck = seededRandom(a * 31.7 + j * 5.1 + kind * 91);
      const sky = c.createLinearGradient(0, y + my, 0, y + my + h); // the glass mirrors a little of the sky
      sky.addColorStop(0, kind === 3 ? '#22344a' : '#303a46');
      sky.addColorStop(1, kind === 3 ? '#0a121c' : '#12161b');
      c.fillStyle = sky;
      c.fillRect(x + mx, y + my, w, h);
      c.fillStyle = kind === 1 || kind === 3 ? '#6d747d' : '#8f8b84'; // frame
      c.fillRect(x + mx + w / 2 - 1, y + my, 2, h);
      c.fillRect(x + mx, y + my + (kind === 3 ? h * 0.75 : h * 0.3), w, 1.5);
      c.fillStyle = 'rgba(0,0,0,.4)'; // the shadow of the slab, and of the top of the window
      c.fillRect(x, y + 60, px, 4);
      c.fillRect(x + mx, y + my, w, 4);
      if (kind === 1) { c.fillStyle = '#7d848d'; c.fillRect(x, y + 56, px, 5); c.fillRect(x, y, 3, px); }
      if (kind === 0) { // balcony
        c.fillStyle = '#d8d2c6';
        c.fillRect(x + 2, y + 44, 60, 12);
        c.fillStyle = 'rgba(0,0,0,.28)';
        for (let k = 0; k < 15; k++) c.fillRect(x + 4 + k * 4, y + 46, 1.4, 8);
      }
      if (kind === 2) { c.fillStyle = '#d9d3c8'; c.fillRect(x + mx - 3, y + my + h, w + 6, 3); } // sill
      if (kind === 2 && luck > 0.6) { // air conditioner, and what drips from it
        c.fillStyle = '#d5d5d2';
        c.fillRect(x + 22, y + 51, 20, 10);
        c.fillStyle = 'rgba(0,0,0,.4)';
        for (let k = 0; k < 4; k++) c.fillRect(x + 24, y + 53 + k * 2, 12, 0.9);
      }
    }
  };
  const rooms = (c: CanvasRenderingContext2D) => {
    c.fillStyle = '#000';
    c.fillRect(0, 0, px * TILE * 1.5, px * TILE * 1.5);
    c.scale(1.5, 1.5);
    for (let a = 0; a < TILE; a++) {
      const floorLit = seededRandom(a * 7.3 + kind) < 0.3; // offices light the whole floor
      for (let j = 0; j < TILE; j++) {
        const x = j * px + mx, y = a * px + my, luck = seededRandom(a * 31.7 + j * 5.1 + kind * 91), dice = (k: number) => seededRandom(a * 13.1 + j * 7.7 + kind * 3 + k);
        const on = kind === 3 ? seededRandom(a * 5.7 + 40) < 0.55 && luck < 0.85 || luck < 0.12 : kind === 1 ? floorLit ? luck < 0.8 : luck < 0.1 : luck < 0.38;
        if (!on) continue;
        const color = kind === 3 ? ['#dfeaff', '#bcd4ff', '#eef4ff', '#fff0d2'][Math.floor(luck * 40) % 4] : HOUSE_LIGHT[Math.floor(dice(1) * (kind === 1 ? 5 : 6))];
        c.save();
        c.beginPath();
        c.rect(x, y, w, h);
        c.clip();
        c.globalAlpha = 0.3 + dice(2) * 0.6;
        c.fillStyle = color;
        c.fillRect(x, y, w, h);
        c.globalAlpha = 1;
        const depth = c.createLinearGradient(0, y, 0, y + h); // lit from the ceiling, darker near the floor
        depth.addColorStop(0, 'rgba(0,0,0,0)');
        depth.addColorStop(1, 'rgba(8,4,0,.72)');
        c.fillStyle = depth;
        c.fillRect(x, y, w, h);
        if (kind === 1 || kind === 3) { // office: rows of lamps, desks and people
          c.fillStyle = '#fff';
          for (let k = 0; k < 3; k++) c.fillRect(x + 5 + k * 20, y + 4, 12, 2);
          c.fillStyle = 'rgba(6,8,12,.8)';
          for (let k = 0; k < 5; k++) c.fillRect(x + dice(k + 5) * w, y + h * (0.62 + dice(k + 9) * 0.2), 5 + dice(k + 12) * 9, h);
          if (dice(3) < 0.35) { c.fillStyle = 'rgba(20,24,30,.5)'; for (let k = 0; k < h * dice(4); k += 3) c.fillRect(x, y + k, w, 1.6); } // blinds
        } else {
          const lamp = c.createRadialGradient(x + w * dice(5), y + 5, 0, x + w * dice(5), y + 5, 22);
          lamp.addColorStop(0, 'rgba(255,250,235,.95)');
          lamp.addColorStop(1, 'rgba(255,240,210,0)');
          c.fillStyle = lamp;
          c.fillRect(x, y, w, h);
          c.fillStyle = 'rgba(20,10,4,.75)'; // furniture
          c.fillRect(x + w * dice(6) * 0.7, y + h * (0.5 + dice(7) * 0.3), w * 0.35, h);
          const cloth = w * (0.12 + dice(8) * 0.3); // curtains, with folds
          for (const start of [0, w - cloth]) for (let k = 0; k < cloth; k += 2.5) {
            c.fillStyle = `rgba(${70 + dice(10) * 60},${45 + dice(10) * 40},30,${0.55 + (k % 5 ? 0.3 : 0)})`;
            c.fillRect(x + start + k, y, 2.5, h);
          }
        }
        c.restore();
        c.fillStyle = '#000'; // the frame, and what stands in front of the glass
        c.fillRect(x + w / 2 - 1, y, 2, h);
        c.fillRect(x, y + (kind === 3 ? h * 0.75 : h * 0.3), w, 1.5);
        if (kind === 0) c.fillRect(j * px + 2, a * px + 44, 60, 12);
      }
    }
  };
  const repeated = (t: THREE.Texture) => {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    return t;
  };
  const [polish, relief] = windowRelief(kind).map(repeated);
  return weathered(new THREE.MeshStandardMaterial({
    map: repeated(texture(px * TILE, px * TILE, walls)), emissiveMap: repeated(texture(px * TILE * 1.5, px * TILE * 1.5, rooms)),
    emissive: 0xffffff, emissiveIntensity: 1.35, roughness: 1, roughnessMap: polish, normalMap: relief, envMapIntensity: kind === 3 ? 0.8 : 0.55,
  }), ['plaster', 'concrete', 'brick', 'concrete'][kind], { size: kind === 2 ? 24 : 80, stains: kind === 3 ? 0.4 : 1, relief: kind === 2 ? 1 : 0.7, lamps: kind === 3 ? 0.25 : 0.8 });
}

/** One window, repeated on the whole facade: where it is polished, and how deep the glass sits in the wall. */
function windowRelief(kind: number): THREE.Texture[] {
  const side = 128, k = side / 64, [x, y, w, h] = FRAMES[kind];
  const height = texture(side, side, (c) => {
    const box = (tone: number, ...r: number[]) => { c.fillStyle = `rgb(${tone},${tone},${tone})`; c.fillRect(r[0] * k, r[1] * k, r[2] * k, r[3] * k); };
    box(150, 0, 0, 64, 64);
    box(30, x, y, w, h);
    box(90, x + w / 2 - 1, y, 2, h);
    box(90, x, y + (kind === 3 ? h * 0.75 : h * 0.3), w, 1.5);
    if (kind === 0) box(255, 2, 44, 60, 12);
    if (kind === 1) { box(220, 0, 56, 64, 5); box(200, 0, 0, 3, 64); }
    if (kind === 2) box(220, x - 3, y + h, w + 6, 3);
  }).image as HTMLCanvasElement;
  const data = height.getContext('2d')!.getImageData(0, 0, side, side).data;
  const at = (i: number, j: number) => data[(((j + side) % side) * side + ((i + side) % side)) * 4] / 255;
  return [false, true].map((slopes) => {
    const t = texture(side, side, (c) => {
      const image = c.createImageData(side, side);
      for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) {
        const o = (j * side + i) * 4, glass = at(i, j) < 0.2;
        const dx = (at(i - 1, j) - at(i + 1, j)) * 1.6, dy = (at(i, j + 1) - at(i, j - 1)) * 1.6, l = Math.hypot(dx, dy, 1);
        const value = slopes ? [dx / l, dy / l, 1 / l].map((v) => 127.5 + v * 127.5) : [255, glass ? 26 : 225, 0];
        image.data.set([...value, 255], o);
      }
      c.putImageData(image, 0, 0);
    });
    t.colorSpace = THREE.NoColorSpace;
    t.repeat.set(TILE, TILE);
    return t;
  });
}

// made-up names, with inside jokes about the project's tools
const SHOPS = ['SPARK BAKERY', 'KAFKA CAFE', 'RABBIT BAR', 'PHARMACY', 'TROPICAL JUICE', 'LOG NEWSSTAND', 'THREAD PIZZA', 'MINI MARKET'];
const SIGNS = ['HOTEL', 'KAFKA', 'BAR', 'RABBIT', 'CINEMA', 'JAVA', 'SAMBA', 'SPARK'];
// ramen, karaoke, Kafka, izakaya, sushi, hotel, rabbit, pharmacy, cinema, thread, sake, message
const JAPANESE = ['らあめん', 'カラオケ', 'カフカ', '居酒屋', '寿司', 'ホテル', 'ラビット', '薬局', '映画館', 'スレッド', '酒場', '伝言'];
const NEON = ['#ff4d6d', '#5ae6ff', '#ffc13d', '#8dff7a', '#ff7ae0', '#ff8a3d', '#7aa2ff', '#5ae6c8'];

/** Shops with goods on the shelves; one of them has already closed. */
function groundFloor(): THREE.MeshStandardMaterial {
  const draw = (lit: boolean) => (c: CanvasRenderingContext2D) => {
    c.scale(2, 2);
    SHOPS.forEach((name, i) => {
      const x = i * 256, dice = (k: number) => seededRandom(i * 57.3 + k), cold = i % 3 === 1, closed = i === 5;
      c.fillStyle = lit ? '#000' : ['#6b6258', '#565b60', '#75594a', '#5f6a5e'][i % 4];
      c.fillRect(x, 0, 256, 192);
      const inside = c.createLinearGradient(0, 60, 0, 184);
      inside.addColorStop(0, cold ? '#dfeaff' : '#ffe2ae');
      inside.addColorStop(1, cold ? '#4c5b78' : '#7c5423');
      c.fillStyle = closed ? lit ? '#000' : '#7b8086' : lit ? inside : '#22262b';
      c.fillRect(x + 12, 62, 232, 122);
      if (closed) { // metal shutter, with a scribble
        c.fillStyle = 'rgba(0,0,0,.3)';
        for (let y = 62; y < 184 && !lit; y += 6) c.fillRect(x + 12, y, 232, 2);
        c.strokeStyle = lit ? '#000' : '#a13c5a';
        c.lineWidth = 5;
        c.beginPath();
        for (let k = 0; k < 9; k++) c.lineTo(x + 50 + k * 17, 125 + Math.sin(k * 2.3) * 24);
        c.stroke();
      } else if (lit) {
        for (let k = 0; k < 5; k++) { // lamps on the ceiling
          c.fillStyle = '#fff';
          c.fillRect(x + 28 + k * 44, 68, 22, 3);
        }
        for (let shelf = 0; shelf < 3; shelf++) {
          const y = 104 + shelf * 24;
          for (let k = 0; k < 34; k++) { // goods: small, of every color
            const tall = 6 + dice(shelf * 40 + k) * 11;
            c.fillStyle = `hsla(${dice(shelf * 41 + k + 0.5) * 360}, 45%, ${26 + dice(k + shelf) * 34}%, .85)`;
            if (dice(shelf * 43 + k + 0.2) < 0.86) c.fillRect(x + 20 + k * 6.4, y - tall, 5, tall);
          }
          c.fillStyle = 'rgba(20,12,6,.85)';
          c.fillRect(x + 18, y, 220, 3);
        }
        c.fillStyle = 'rgba(8,5,3,.92)'; // customers
        for (let k = 0; k < 3; k++) {
          const px = x + 34 + dice(k + 80) * 190, high = 62 + dice(k + 90) * 12;
          c.beginPath();
          c.arc(px, 186 - high, 4.5, 0, Math.PI * 2); // head, body and legs
          c.fill();
          c.beginPath();
          c.roundRect(px - 7.5, 192 - high, 15, 30, 6);
          c.fill();
          c.fillRect(px - 6, 192 - high + 24, 5, 50);
          c.fillRect(px + 1, 192 - high + 24, 5, 50);
        }
      }
      if (!closed) {
        c.fillStyle = lit ? '#050505' : '#8b8f94'; // frames and the door
        for (let k = 0; k <= 4; k++) c.fillRect(x + 11 + k * 57.5, 62, 3, 122);
        c.fillRect(x + 12, 88, 232, 2);
        c.fillRect(x + 126, 128, 2, 22);
      }
      c.fillStyle = lit ? '#0a0a0c' : '#1b1b20';
      c.fillRect(x + 6, 12, 244, 42);
      c.fillStyle = NEON[i];
      c.font = 'bold 25px sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(name, x + 128, 34);
    });
  };
  const [map, emissiveMap] = [false, true].map((lit) => {
    const t = texture(4096, 384, draw(lit));
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    return t;
  });
  return weathered(new THREE.MeshStandardMaterial({ map, emissiveMap, emissive: 0xffffff, emissiveIntensity: 1.1, roughness: 0.7, envMapIntensity: 0.3 }), 'plaster', { size: 60 });
}

export function createCity(scene: THREE.Scene, routes: THREE.Vector2[][], half: number, beach: number, streets: Streets, way: Way): void {
  const facades = [0, 1, 2, 3].map(() => new Blocks(WINDOW * TILE, FLOOR * TILE));
  const shops = new Blocks(112 * SHOPS.length, 39);
  const slabs = new Blocks(1, 1);
  const trim = new Blocks(1, 1), tanks: Piece[] = [], antennas: Piece[] = [], machines: Piece[] = [];
  const occupied: { x: number; z: number; ex: number; ez: number }[] = [];
  const neons: { x: number; z: number; spin: number; y: number; which: number }[] = [];
  const tones = [0xffffff, 0xf0dcc4, 0xd9e2ea, 0xe8c9b0, 0xcfd6c8].map((c) => new THREE.Color(c));

  // the district of the expressway: a red light on each tall roof, and signs on the side that faces the road
  const beacons: Piece[] = [], blades: Piece[][] = JAPANESE.map(() => []), boards: Piece[][] = JAPANESE.map(() => []);
  const dress = (x: number, z: number, ex: number, ez: number, topY: number, toWay: number, seed: number) => {
    if (topY > 400) for (const s of [-1, 1]) beacons.push({ x: x + s * (ex - 3), y: topY + 3, z: z + s * (ez - 3) });
    if (toWay > way.half + 190) return;
    const [ox, oz] = [[1, 0], [-1, 0], [0, 1], [0, -1]].reduce((a, b) =>
      distance({ x: x + b[0] * 60, y: z + b[1] * 60 }, [way.points]) < distance({ x: x + a[0] * 60, y: z + a[1] * 60 }, [way.points]) ? b : a);
    const wide = ox ? ez : ex, which = Math.floor(seededRandom(seed * 311) * JAPANESE.length);
    const at = (out: number, along: number, y: number) => ({ x: x + ox * (ex + out) + oz * along, y, z: z + oz * (ez + out) + ox * along });
    for (const side of [-1, 1]) {
      const y = DECK + 62 + seededRandom(seed * 77 + side) * 90;
      if (y + 60 < topY) blades[(which + side + JAPANESE.length) % JAPANESE.length].push({ ...at(13, side * (wide - 6), y), spin: Math.atan2(-oz, ox) });
    }
    if (seededRandom(seed * 991) < 0.55 && topY > DECK + 190) boards[which].push({ ...at(2, 0, DECK + 150 + seededRandom(seed * 13) * 30), spin: Math.atan2(ox, oz) });
  };

  // what stands out of the walls and on the roof: the outline of a real building is never a plain box
  const decorate = (x: number, z: number, spin: number, l: number, f: number, base: number, topY: number,
                    kind: number, tone: THREE.Color, seed: number, onRoad: boolean) => {
    const pale = tone.clone().multiplyScalar(kind === 3 ? 0.35 : kind === 1 ? 0.55 : 0.95), dice = (k: number) => seededRandom(seed * 733 + k);
    const place = (a: number, b: number) => ({ x: x + a * Math.cos(spin) + b * Math.sin(spin), z: z - a * Math.sin(spin) + b * Math.cos(spin) });
    trim.box(x, z, spin, l + 3, f + 3, topY - 3, topY + 6, pale, 0); // parapet
    if (onRoad) trim.ledge(x, z, spin, l + 13, f + 13, 33.5, 37, pale); // canopy over the shops
    if (kind === 0) for (let y = base; y < topY; y += FLOOR) trim.ledge(x, z, spin, l + 8, f + 8, y + 2.6, y + 7.6, pale); // balconies
    if (kind === 2) for (const y of [base + FLOOR, topY - FLOOR]) trim.ledge(x, z, spin, l + 4, f + 4, y - 1.6, y + 1.2, pale); // stone bands
    if (kind === 2) trim.ledge(x, z, spin, l + 9, f + 9, topY - 5, topY - 1.5, pale); // cornice
    if (kind === 1 || kind === 3) { // fins from bottom to top
      const gap = WINDOW * (kind === 1 ? 2 : 4);
      for (let a = -l / 2; a <= l / 2 + 1; a += gap) for (const side of [-1, 1]) { const p = place(a, side * f / 2); trim.box(p.x, p.z, spin, 2.4, 5, base, topY + 4, pale, 0); }
      for (let b = -f / 2; b <= f / 2 + 1; b += gap) for (const side of [-1, 1]) { const p = place(side * l / 2, b); trim.box(p.x, p.z, spin, 5, 2.4, base, topY + 4, pale, 0); }
    }
    if (kind !== 3 && dice(1) < 0.7) { // water tank on short legs
      const p = place((dice(2) - 0.5) * l * 0.5, (dice(3) - 0.5) * f * 0.4), size = 0.7 + dice(4) * 0.5;
      tanks.push({ ...p, y: topY + 24 + (topY > 156 ? 16 : 0), scale: new THREE.Vector3(size, size, size), color: [0x7d8790, 0x39607f, 0x8a7a66][Math.floor(dice(5) * 3)] });
    }
    for (let k = 0; k < 3; k++) if (dice(k + 10) < 0.6) {
      const p = place((dice(k + 20) - 0.5) * l * 0.8, (dice(k + 30) - 0.5) * f * 0.8);
      machines.push({ ...p, y: topY + 5, spin, scale: new THREE.Vector3(8 + dice(k + 40) * 8, 10, 8) });
      const high = 26 + dice(k + 50) * 44;
      if (dice(k + 60) < 0.7) antennas.push({ ...p, y: topY + high / 2, scale: new THREE.Vector3(1, high, 1) });
    }
  };

  const build = (x: number, z: number, spin: number, poles: number, rows: number,
                     floors: number, seed: number, onRoad: boolean): boolean => {
    const l = poles * WINDOW, f = rows * WINDOW, r = Math.hypot(l, f) / 2;
    if (z + f / 2 > beach - 150) return false;
    const sideways = Math.abs(Math.sin(spin)) > 0.5; // width and depth swap axes
    if (!streets.isFree(x, z, (sideways ? f : l) / 2, (sideways ? l : f) / 2)) return false;
    const center = new THREE.Vector2(x, z);
    const toWay = distance(center, [way.points]), tokyo = z < -3150;
    if (toWay < way.half + r + 26 || center.distanceTo(TOWER) < 330) return false;
    if (VIADUCTS.some((v) => Math.abs(x - v.x) < v.width / 2 + r + 8 && Math.abs(z - v.z) < v.depth / 2 + r + 8)) return false;
    const distant = distance(center, routes);
    if (distant < half + FRONTAGE) return false;
    if (distant < half + FRONTAGE + r) {
      const c = Math.cos(spin), s = Math.sin(spin);
      for (const a of [-l / 2, 0, l / 2]) for (const b of [-f / 2, f / 2]) {
        if (distance(new THREE.Vector2(x + a * c + b * s, z - a * s + b * c), routes) < half + FRONTAGE - 4) return false;
      }
    }
    const ex = (sideways ? f : l) / 2, ez = (sideways ? l : f) / 2;
    if (occupied.some((o) => Math.abs(o.x - x) < o.ex + ex + 1 && Math.abs(o.z - z) < o.ez + ez + 1)) return false;
    // at the end of the straight everything is low, so the hill with the statue shows
    if (x > 1250 && z > 0) floors = Math.min(floors, 3);
    occupied.push({ x, z, ex, ez });
    const tone = tones[Math.floor(seed * tones.length)], base = onRoad ? 36 : 0, topY = base + floors * FLOOR;
    const kind = tokyo ? (seed * 97) % 1 < 0.7 ? 3 : 1 : Math.floor(seed * 97) % 3;
    facades[kind].box(x, z, spin, l, f, base, topY, tone, seededRandom(seed * 50));
    decorate(x, z, spin, l, f, base, topY, kind, tone, seed, onRoad);
    if (onRoad) shops.box(x, z, spin, l + 3, f + 3, -3, 36, tones[0], Math.floor(seed * 8) / 8);
    slabs.box(x, z, spin, l, f, 0, topY, tones[0], 0, true);
    if (tokyo) dress(x, z, ex, ez, topY, toWay, seed);
    if (floors > 5) { // machine room on the roof
      slabs.box(x, z, spin, l * 0.4, f * 0.4, topY, topY + 22, tones[0], 0);
      slabs.box(x, z, spin, l * 0.4, f * 0.4, topY, topY + 22, tones[0], 0, true);
    }
    return true;
  };

  // first row: facing the street, with shops below
  let n = 0;
  for (const points of routes) points.forEach((p, i) => {
    const stretch = points[(i + 1) % points.length].clone().sub(p);
    const length = stretch.length();
    const angle = Math.atan2(stretch.y, stretch.x);
    if (length < 200) return; // on the corners the buildings come from the filling below
    for (let s = -300; s < length + 300; s += 8) {
      for (const side of [-1, 1]) {
        n++;
        const poles = seededRandom(n) < 0.45 ? 4 : 8, rows = 4; // multiples of one shop
        const d = half + FRONTAGE + (rows * WINDOW) / 2 + 2;
        const x = p.x + Math.cos(angle) * s - Math.sin(angle) * d * side;
        const z = p.y + Math.sin(angle) * s + Math.cos(angle) * d * side;
        const floors = 4 + Math.floor(Math.pow(seededRandom(n + 0.2), 1.5) * 10);
        if (!build(x, z, -angle, poles, rows, floors, seededRandom(n + 0.8), true)) continue;
        const curbOffset = d - (rows * WINDOW) / 2;
        groundLight.paint(x + Math.sin(angle) * (d - curbOffset + 25) * side, z - Math.cos(angle) * (d - curbOffset + 25) * side,
          110, seededRandom(n) < 0.6 ? 0xffc070 : 0x9fc4ff, 0.28);
        if (seededRandom(n + 0.6) < 0.5) {
          neons.push({ x: x + Math.sin(angle) * (d - curbOffset + 12) * side, z: z - Math.cos(angle) * (d - curbOffset + 14) * side,
            spin: Math.atan2(-Math.cos(angle), -Math.sin(angle)), y: 88 + seededRandom(n + 0.4) * 30, which: n % SIGNS.length });
        }
      }
    }
  });

  // the rest of the district: large buildings first, then smaller ones in the gaps
  for (const [poles, rows, step, shop] of [[8, 4, 60, 1], [4, 4, 40, 1], [4, 4, 90, 0]] as const) {
    for (let x = -3900; x <= 3900; x += step) {
      for (let z = -5700; z < beach; z += step) {
        n++;
        const near = Math.abs(x) < 3100 && z > -5200;
        if (!shop === near) continue;
        const floors = 4 + Math.floor(Math.pow(seededRandom(n + 0.2), 2) * 13) + (z < -3150 ? 7 + Math.floor(seededRandom(n + 0.4) * 12) : z < -1300 ? 4 : 0);
        build(x, z, seededRandom(n) < 0.5 ? 0 : Math.PI / 2, poles, rows, floors, seededRandom(n + 0.8), !!shop);
      }
    }
  }

  facades.forEach((b, i) => b.assemble(scene, facade(i)));
  shops.assemble(scene, groundFloor());
  slabs.assemble(scene, weathered(new THREE.MeshStandardMaterial({ color: 0x3a3d42, roughness: 1, side: THREE.DoubleSide }), 'concrete', { size: 120 }));
  trim.assemble(scene, weathered(new THREE.MeshStandardMaterial({ color: 0xa8a49b, roughness: 0.9, envMapIntensity: 0.4 }), 'concrete', { size: 70, stains: 1, lamps: 0.8 }));
  const metal = new THREE.MeshStandardMaterial({ color: 0x6a6e73, roughness: 0.7, metalness: 0.3 });
  repeatPieces(scene, new THREE.CylinderGeometry(10, 10, 15, 14), weathered(new THREE.MeshStandardMaterial({ roughness: 0.8 }), 'plaster', { stains: 1 }), tanks);
  repeatPieces(scene, new THREE.CylinderGeometry(0.35, 0.5, 1, 5), metal, antennas);
  repeatPieces(scene, new THREE.BoxGeometry(1, 1, 1), metal, machines);
  signs(scene, neons);
  japaneseSigns(scene, blades, boards);
  const red = new THREE.MeshBasicMaterial({ color: 0xff1a10 });
  red.color.multiplyScalar(5);
  repeatPieces(scene, new THREE.BoxGeometry(4, 4, 4), red, beacons);
}

/** Tall signs that stick out of the buildings, and wide ones flat on the walls. */
function japaneseSigns(scene: THREE.Scene, blades: Piece[][], boards: Piece[][]): void {
  JAPANESE.forEach((text, which) => {
    const letters = [...text], tint = NEON[which % NEON.length], solid = which % 3 === 0;
    const draw = (width: number, height: number, place: (i: number) => [number, number], size: number) => texture(width, height, (c) => {
      c.fillStyle = solid ? tint : '#0b0a12';
      c.fillRect(0, 0, width, height);
      c.strokeStyle = c.fillStyle = solid ? '#fff' : tint;
      c.lineWidth = 7;
      c.strokeRect(8, 8, width - 16, height - 16);
      c.font = `700 ${size}px Signs, sans-serif`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      letters.forEach((letter, i) => c.fillText(letter, ...place(i)));
    });
    // written from top to bottom, the long vowel mark also stands up
    const blade = draw(128, letters.length * 108 + 40, (i) => [64, 74 + i * 108], 92);
    const board = draw(letters.length * 150 + 60, 210, (i) => [105 + i * 150, 110], 136);
    const lit = (map: THREE.Texture, strength: number) => {
      const mat = new THREE.MeshBasicMaterial({ map });
      mat.color.setScalar(strength);
      return mat;
    };
    repeatPieces(scene, new THREE.BoxGeometry(24, (letters.length * 108 + 40) * 0.1875, 4), lit(blade, solid ? 1 : 1.7), blades[which]);
    repeatPieces(scene, new THREE.PlaneGeometry((letters.length * 150 + 60) * 0.17, 36), lit(board, solid ? 1 : 1.7), boards[which]);
  });
}

/** Vertical signs, facing oncoming drivers. */
function signs(scene: THREE.Scene, neons: { x: number; z: number; spin: number; y: number; which: number }[]): void {
  SIGNS.forEach((text, which) => {
    const height = text.length * 56 + 40;
    const map = texture(96, height, (c) => {
      c.fillStyle = '#0b0a10';
      c.fillRect(0, 0, 96, height);
      c.strokeStyle = c.fillStyle = NEON[which];
      c.lineWidth = 5;
      c.strokeRect(7, 7, 82, height - 14);
      c.font = 'bold 52px sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      [...text].forEach((letter, i) => c.fillText(letter, 48, 50 + i * 56));
    });
    const mat = new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide });
    mat.color.setScalar(1.7); // above 1: the glow spreads around
    const h = height / 5;
    repeatPieces(scene, new THREE.BoxGeometry(96 / 5, h, 3), mat,
      neons.filter((l) => l.which === which).map((l) => ({ x: l.x, y: l.y + h / 2 - 30, z: l.z, spin: l.spin })));
  });
}

/** Lampposts on the edge of the sidewalk, with the arm over the street. Returns where each lamp is. */
export function createLampposts(scene: THREE.Scene, routes: THREE.Vector2[][], half: number, beach: number, streets: Streets, mouths: number[]): Lamppost[] {
  const lampposts: Lamppost[] = [];
  const poles: Piece[] = [], arms: Piece[] = [], lamps: Piece[] = [];
  const put = (x: number, z: number, spin: number, arm: number, color: number, force = 0.8) => {
    // the arm leaves the post in the direction of "spin"
    const bx = x + Math.cos(spin) * arm, bz = z - Math.sin(spin) * arm;
    poles.push({ x, y: 38, z });
    arms.push({ x: (x + bx) / 2, y: 76, z: (z + bz) / 2, spin, scale: new THREE.Vector3(arm, 1, 1) });
    lamps.push({ x: bx, y: 74.5, z: bz, spin, color });
    lampposts.push({ x: bx, z: bz, color });
    groundLight.paint(bx, bz, 215, color, force);
  };
  let foul = 60, side = 1;
  for (const points of routes) points.forEach((p, i) => {
    const stretch = points[(i + 1) % points.length].clone().sub(p);
    const length = stretch.length(), angle = Math.atan2(stretch.y, stretch.x);
    for (; foul < length; foul += 150) {
      const d = half + CURB, c = Math.cos(angle), s = Math.sin(angle);
      const x = p.x + c * foul - s * d * side, z = p.y + s * foul + c * d * side;
      if (z > beach && mouths.some((m) => Math.abs(m - x) < 75)) { side = -side; continue; } // the way to the beach
      if (distance({ x, y: z }, routes) > half + CURB - 3 && !streets.onSideStreet(x, z, 4)) {
        put(x, z, Math.atan2(c * side, s * side), 62, seededRandom(i + foul) < 0.8 ? 0xffb765 : 0xe4ecff);
      }
      side = -side;
    }
    foul -= length;
  });
  for (const { x, z, spin } of streets.lamppostSpots()) put(x, z, spin, 40, seededRandom(x + z) < 0.8 ? 0xffb765 : 0xe4ecff, 0.7);
  for (let x = -2700; x < 2700; x += 210) if (!mouths.some((m) => Math.abs(m - x) < 75)) put(x, beach + 122, -Math.PI / 2, 40, 0xeaf0ff, 0.8); // shore

  const iron = new THREE.MeshStandardMaterial({ color: 0x4b5057, roughness: 0.5, metalness: 0.6 });
  repeatPieces(scene, new THREE.CylinderGeometry(0.9, 1.5, 76, 8), iron, poles);
  repeatPieces(scene, new THREE.BoxGeometry(1, 1.2, 1.2), iron, arms);
  const lamp = new THREE.MeshBasicMaterial();
  lamp.color.setScalar(7);
  repeatPieces(scene, new THREE.BoxGeometry(9, 1.2, 3.4), lamp, lamps);
  return lampposts;
}
