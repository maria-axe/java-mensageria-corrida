import * as THREE from 'three';
import type { Measures } from './scene';
import { texture } from './shapes';

// The race points: a ring on the street, a beam of light and a flag that can be seen from afar.

const AMBER = 0xffa62b;
const RADIUS = 80;

export interface Markers { show(visible: boolean): void; animate(timeMs: number): void }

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
    const finish = new THREE.Mesh(new THREE.PlaneGeometry(24, m.asphaltWidth).rotateX(-Math.PI / 2), line);
    finish.position.set(x, 0.16, z);
    finish.receiveShadow = true;
    scene.add(finish);

    const point = new THREE.Group();
    point.position.set(x, 0, z);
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
  return {
    show: (visible) => points.forEach((p) => (p.visible = visible)),
    animate(timeMs) {
      const beat = 0.75 + 0.25 * Math.sin(timeMs / 320);
      ring.opacity = beat;
      wall.opacity = 0.6 * beat;
      for (const banner of flags) banner.rotation.y = timeMs / 900;
    },
  };
}
