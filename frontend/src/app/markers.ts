import * as THREE from 'three';
import type { Measures } from './scene';
import { texture } from './shapes';
import { heightAt } from './elevation';

// The race points: a ring on the street, a beam of light and a flag that can be seen from afar.

const AMBER = 0xffa62b;
const RADIUS = 80;

export interface Markers {
  /** The race points, for free roam (-1), or the arrows of one race. Nothing in the showroom (-2). */
  show(race: number): void;
  animate(timeMs: number): void;
}

export function createMarkers(scene: THREE.Scene, m: Measures): Markers {
  const glow = { color: AMBER, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false };
  const fading = texture(4, 128, (c) => { // strong at the ground, nothing at the top
    const gradient = c.createLinearGradient(0, 128, 0, 0);
    gradient.addColorStop(0, '#fff');
    gradient.addColorStop(0.25, '#666');
    gradient.addColorStop(1, '#000');
    c.fillStyle = gradient;
    c.fillRect(0, 0, 4, 128);
  });
  const checkered = (columns: number, rows: number) => texture(columns * 16, rows * 16, (c) => {
    for (let x = 0; x < columns; x++) {
      for (let y = 0; y < rows; y++) {
        c.fillStyle = (x + y) % 2 ? '#0b0b0b' : '#e8e6df';
        c.fillRect(x * 16, y * 16, 16, 16);
      }
    }
  });
  const ring = new THREE.MeshBasicMaterial(glow);
  const wall = new THREE.MeshBasicMaterial({ ...glow, map: fading });
  const flag = new THREE.MeshBasicMaterial({ map: checkered(6, 4), side: THREE.DoubleSide, fog: false });
  const pole = new THREE.MeshBasicMaterial({ color: AMBER, fog: false });
  const line = new THREE.MeshStandardMaterial({ map: checkered(3, 20), roughness: 0.7, envMapIntensity: 0.3 });

  const points: THREE.Group[] = [], flags: THREE.Group[] = [];
  for (const race of m.races) {
    const x = race.line[0].x - m.width / 2, z = race.line[0].y - m.height / 2;
    const finish = new THREE.Mesh(new THREE.PlaneGeometry(24, race.width).rotateX(-Math.PI / 2), line);
    finish.position.set(x, heightAt(z) + 0.16, z);
    finish.receiveShadow = true;
    scene.add(finish);

    const point = new THREE.Group();
    point.position.set(x, heightAt(z), z);
    const circle = new THREE.Mesh(new THREE.RingGeometry(RADIUS - 7, RADIUS, 64).rotateX(-Math.PI / 2), ring);
    circle.position.y = 0.5;
    const low = new THREE.Mesh(new THREE.CylinderGeometry(RADIUS, RADIUS, 40, 48, 1, true).translate(0, 20, 0), wall);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(4, 4, 900, 16, 1, true).translate(0, 450, 0), wall);
    const banner = new THREE.Group();
    const cloth = new THREE.Mesh(new THREE.PlaneGeometry(39, 26), flag);
    cloth.position.set(20.5, 24, 0);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 62, 8), pole);
    mast.position.y = 6;
    banner.add(cloth, mast);
    banner.position.y = 95;
    point.add(circle, low, beam, banner);
    point.visible = false;
    scene.add(point);
    points.push(point);
    flags.push(banner);
  }
  const arrowTexture = chevron();
  const arrows = m.races.map(({ line: route, width }) => turnArrows(scene, width > m.asphaltWidth ? [] : route.map((p) => new THREE.Vector2(p.x - m.width / 2, p.y - m.height / 2)), m.asphaltWidth / 2, arrowTexture));
  return {
    show(race) {
      points.forEach((p) => (p.visible = race === -1));
      arrows.forEach((a, i) => (a.visible = i === race));
    },
    animate(timeMs) {
      const beat = 0.75 + 0.25 * Math.sin(timeMs / 320);
      ring.opacity = beat;
      wall.opacity = 0.6 * beat;
      arrowTexture.offset.x = -Math.floor(timeMs / 160) / 4; // the arrows run towards the turn
      for (const banner of flags) banner.rotation.y = timeMs / 900;
    },
  };
}

/** Four arrows pointing right, one of them brighter. */
function chevron(): THREE.Texture {
  const t = texture(512, 128, (c) => {
    c.fillStyle = '#000';
    c.fillRect(0, 0, 512, 128);
    c.lineWidth = 26;
    for (let i = 0; i < 4; i++) {
      c.strokeStyle = ['#ffb040', '#7a4a10', '#4a2c08', '#7a4a10'][i];
      c.beginPath();
      c.moveTo(i * 128 + 34, 14);
      c.lineTo(i * 128 + 88, 64);
      c.lineTo(i * 128 + 34, 114);
      c.stroke();
    }
  });
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

/** Light arrows floating at each corner of a race: no street is closed, so they show where to turn. */
function turnArrows(scene: THREE.Scene, route: THREE.Vector2[], half: number, map: THREE.Texture): THREE.Group {
  const group = new THREE.Group();
  group.visible = false;
  scene.add(group);
  const n = route.length;
  const mat = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide });
  mat.color.setScalar(1.8);
  route.forEach((before, i) => {
    // a corner starts where a long straight ends
    const entry = route[(i + 1) % n], after = route[(i + 2) % n];
    if (before.distanceTo(entry) < 60 || entry.distanceTo(after) > 60) return;
    const exit = route[(i + 17) % n], beyond = route[(i + 18) % n];
    const a = entry.clone().sub(before).normalize(), b = beyond.clone().sub(exit).normalize();
    const turn = Math.sign(a.x * b.y - a.y * b.x); // 1 = right
    if (!turn) return;
    // across the street that goes straight on, facing whoever arrives
    const reach = entry.distanceTo(exit) / Math.SQRT2 + half + 30;
    const board = new THREE.Mesh(new THREE.PlaneGeometry(half * 2, half * 0.5), mat);
    board.position.set(entry.x + a.x * reach, 40, entry.y + a.y * reach);
    board.rotation.y = Math.atan2(-a.x, -a.y);
    board.scale.x = turn;
    group.add(board);
  });
  return group;
}
