import * as THREE from 'three';
import { heightAt } from './elevation';

const AREA = { width: 6000, height: 7000, z: -1950 }; // the piece of the world that gets painted light

/**
 * A city has hundreds of lamps, and the graphics card can only handle a few real ones.
 * So the light that falls on the ground is painted once into a picture. The real lights
 * stay only on the lampposts closest to the car.
 */
class GroundLight {
  private readonly screen = document.createElement('canvas');
  private readonly brush: CanvasRenderingContext2D;
  private readonly picture: THREE.CanvasTexture;

  constructor() {
    this.screen.width = 2560;
    this.screen.height = Math.round((2560 * AREA.height) / AREA.width);
    this.brush = this.screen.getContext('2d')!;
    this.brush.fillStyle = '#05070c';
    this.brush.fillRect(0, 0, this.screen.width, this.screen.height);
    this.brush.globalCompositeOperation = 'lighter'; // lights add up
    this.picture = new THREE.CanvasTexture(this.screen);
    this.picture.colorSpace = THREE.SRGBColorSpace;
    this.picture.channel = 1;
  }

  paint(x: number, z: number, radius: number, color: number, force: number): void {
    const scale = this.screen.width / AREA.width;
    const px = (x + AREA.width / 2) * scale, pz = (z - AREA.z + AREA.height / 2) * scale, r = radius * scale;
    const { r: red, g, b } = new THREE.Color(color).convertLinearToSRGB();
    const coat = (a: number) => `rgba(${red * 255},${g * 255},${b * 255},${a * force})`;
    const gradient = this.brush.createRadialGradient(px, pz, 0, px, pz, r);
    gradient.addColorStop(0, coat(0.9));
    gradient.addColorStop(0.35, coat(0.5));
    gradient.addColorStop(0.7, coat(0.14));
    gradient.addColorStop(1, coat(0));
    this.brush.fillStyle = gradient;
    this.brush.fillRect(px - r, pz - r, r * 2, r * 2);
  }

  /** Shader code: where in the picture is a point of the world. For grounds that a shader moves. */
  place(point: string): string {
    return `vec2(${point}.x / ${AREA.width.toFixed(1)} + 0.5, 0.5 - (${point}.z - (${AREA.z.toFixed(1)})) / ${AREA.height.toFixed(1)})`;
  }

  /** Attaches the picture to a ground. Outside the area, the edge applies: dark. */
  apply(mesh: THREE.Mesh, strength = 4): void {
    mesh.updateMatrixWorld(true);
    const p = mesh.geometry.attributes['position'];
    const uv = new Float32Array(p.count * 2);
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld);
      uv[i * 2] = v.x / AREA.width + 0.5;
      uv[i * 2 + 1] = 0.5 - (v.z - AREA.z) / AREA.height;
    }
    mesh.geometry.setAttribute('uv1', new THREE.BufferAttribute(uv, 2));
    const mat = mesh.material as THREE.MeshStandardMaterial;
    mat.lightMap = this.picture;
    mat.lightMapIntensity = strength;
  }
}

export const groundLight = new GroundLight();

/** "id" is the number of the post on the server's list, when it can be knocked down. */
export interface Lamppost { x: number; z: number; color: number; id?: number }

/** A few real lights that follow the car, always on the closest lampposts. */
export class NearbyLights {
  private readonly lights = Array.from({ length: 5 }, () => new THREE.PointLight(0xffffff, 0, 420, 1.3));

  constructor(scene: THREE.Scene, private readonly lampposts: Lamppost[],
              private readonly down: () => ReadonlySet<number>) {
    scene.add(...this.lights);
  }

  /** In the showroom the light is white, so the car color shows as it is. */
  lightShowroom(x: number, z: number, camera: THREE.Vector3): void {
    this.follow(x, z, true);
    const studio = this.lights[this.lights.length - 1]; // the furthest one becomes the photographer's light
    studio.position.set(x + (camera.x - x) * 0.8, 40, z + (camera.z - z) * 0.8);
    studio.color.setHex(0xffffff);
    studio.intensity = 480;
  }

  follow(x: number, z: number, white = false): void {
    const down = this.down(), near = this.lampposts
      .filter(({ id }) => id === undefined || !down.has(id))
      .map((lamppost) => ({ lamppost, distant: Math.hypot(lamppost.x - x, lamppost.z - z) }))
      .sort((a, b) => a.distant - b.distant);
    this.lights.forEach((lamp, i) => {
      const { lamppost, distant } = near[i];
      lamp.position.set(lamppost.x, 66 + heightAt(lamppost.z), lamppost.z);
      lamp.color.setHex(white ? 0xfff4e6 : lamppost.color);
      lamp.intensity = 520 * Math.max(0, 1 - distant / 420) * (white ? 0.7 : 1); // fades gradually, without flickering
    });
  }
}
