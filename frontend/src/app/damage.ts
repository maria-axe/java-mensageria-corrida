import * as THREE from 'three';

// Dents. Every car of a model shares the same bodywork, so nothing is bent for real: the graphics card
// moves the points near each hit when it draws them (vertex shader), and each car has its own list of hits.

const DENTS = 8, DEEPEST = 0.34; // metres

export class Damage {
  readonly where: THREE.Vector4[]; // place and radius
  readonly push: THREE.Vector4[];  // direction and depth
  private next = 0;
  /** How bad it is altogether: 0 = new. */
  total = 0;

  constructor(private readonly length: number, private readonly width: number, private readonly most = DENTS) {
    this.where = Array.from({ length: most }, () => new THREE.Vector4(0, 0, 0, 1));
    this.push = Array.from({ length: most }, () => new THREE.Vector4(0, 0, 0, 0));
  }

  /** "angle" is the side of the car that was hit: 0 = front, positive = right. Returns the place, in metres. */
  hit(angle: number, force: number): { x: number; z: number } {
    const c = Math.cos(angle), s = Math.sin(angle);
    const reach = Math.min(this.length / 2 / Math.max(Math.abs(c), 1e-3), this.width / 2 / Math.max(Math.abs(s), 1e-3));
    const atEnd = Math.abs(c) * this.width > Math.abs(s) * this.length;
    const x = c * reach + (atEnd ? 0 : (Math.random() - 0.5) * 0.7), z = s * reach + (atEnd ? (Math.random() - 0.5) * 0.9 : 0);
    const place = new THREE.Vector3(x, 0.5 + Math.random() * 0.25, z), depth = 0.07 + 0.2 * force;
    this.total += force;

    const old = this.where.findIndex((w, i) => this.push[i].w > 0 && place.distanceTo(new THREE.Vector3(w.x, w.y, w.z)) < 0.4);
    if (old >= 0) { // the same corner again: deeper
      this.push[old].w = Math.min(DEEPEST, this.push[old].w + depth * 0.6);
      this.where[old].w = Math.min(0.75, this.where[old].w + 0.06);
      return { x, z };
    }
    const i = this.next++ % this.most;
    this.where[i].set(place.x, place.y, place.z, 0.36 + 0.26 * force);
    const inward = new THREE.Vector3(atEnd ? -Math.sign(c) : -c * 0.4, atEnd ? 0.22 : -0.1, atEnd ? -s * 0.4 : -Math.sign(s)).normalize();
    this.push[i].set(inward.x, inward.y, inward.z, depth);
    return { x, z };
  }

  repair(): void {
    this.total = this.next = 0;
    for (const p of this.push) p.w = 0;
  }

  /** The same material, but one that bends with this car. */
  bend<T extends THREE.Material>(original: T, lamp = false): T {
    return bending(original, lamp, `uniform vec4 dentAt[${DENTS}], dentPush[${DENTS}];`, '', DENTS,
      { dentAt: { value: this.where }, dentPush: { value: this.push } });
  }
}

/** For the traffic, drawn many at a time: each vehicle brings its own dent along with its position. */
export function bendEach<T extends THREE.Material>(original: T, lamp = false): T {
  return bending(original, lamp, 'attribute vec4 dentWhere, dentDepth;',
    'vec4 dentAt[1]; vec4 dentPush[1]; dentAt[0] = dentWhere; dentPush[0] = dentDepth;', 1, {});
}

function bending<T extends THREE.Material>(original: T, lamp: boolean, declare: string, prepare: string, howMany: number, uniforms: Record<string, THREE.IUniform>): T {
  const mat = original.clone();
  mat.onBeforeCompile = (shader, renderer) => {
    original.onBeforeCompile(shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    const shared = '#define DENTS\nvarying float vHurt;\nvarying vec3 vDent;\n';
    shader.vertexShader = shared + declare + '\n' + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vHurt = 0.0;
      vDent = position;
      ${prepare}
      for (int i = 0; i < ${howMany}; i++) {
        vec3 d = position - dentAt[i].xyz;
        float near = exp(-dot(d, d) / (dentAt[i].w * dentAt[i].w));
        float crumple = 0.8 + 0.3 * sin(d.x * 10.0 + d.y * 7.0 + 1.0) + 0.24 * sin(d.z * 11.0 - d.y * 13.0);
        transformed += dentPush[i].xyz * dentPush[i].w * near * crumple;
        vHurt += near * dentPush[i].w;
      }`);
    const after = (chunk: string, code: string) =>
      (shader.fragmentShader = shader.fragmentShader.replace(`#include <${chunk}>`, `#include <${chunk}>\n${code}`));
    after('color_fragment', `
      float hurt = smoothstep(0.03, 0.17, vHurt);
      if (hurt > 0.0) { // long thin scratches down to the primer, more of them in the middle
        vec3 g = vDent * vec3(2.6, 70.0, 2.6) + vec3(0.0, vDent.x * 9.0, 0.0), c = floor(g), t = fract(g);
        t = t * t * (3.0 - 2.0 * t);
        float a = mix(mix(dentNoise(c), dentNoise(c + vec3(1, 0, 0)), t.x), mix(dentNoise(c + vec3(0, 1, 0)), dentNoise(c + vec3(1, 1, 0)), t.x), t.y);
        float b = mix(mix(dentNoise(c + vec3(0, 0, 1)), dentNoise(c + vec3(1, 0, 1)), t.x), mix(dentNoise(c + vec3(0, 1, 1)), dentNoise(c + vec3(1, 1, 1)), t.x), t.y);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.05, 0.047, 0.045), smoothstep(0.62, 0.74, mix(a, b, t.z) + 0.16 * hurt) * hurt * 0.75);
        diffuseColor.rgb *= 1.0 - 0.4 * hurt * hurt; // and dust in the hollow
      }`);
    after('roughnessmap_fragment', 'roughnessFactor = mix(roughnessFactor, 0.62, hurt);');
    after('normal_fragment_begin', `
      if (hurt > 0.0) { // folded metal: each little face looks its own way
        vec3 fold = cross(dFdx(vViewPosition), dFdy(vViewPosition));
        fold = dot(fold, fold) > 0.0 ? normalize(fold) : normal;
        normal = normalize(mix(normal, fold, 0.6 * hurt));
        nonPerturbedNormal = normal;
      }`);
    after('lights_physical_fragment', `
      #ifdef USE_CLEARCOAT
        material.clearcoat *= 1.0 - 0.8 * hurt; // no varnish left
      #endif`);
    if (lamp) after('emissivemap_fragment', 'totalEmissiveRadiance *= 1.0 - 0.97 * smoothstep(0.05, 0.12, vHurt);');
    shader.fragmentShader = shared + 'float dentNoise(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }\n' + shader.fragmentShader;
  };
  mat.customProgramCacheKey = () => `${original.customProgramCacheKey()}dents${howMany}${lamp}`;
  return mat;
}
