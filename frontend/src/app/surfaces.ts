import * as THREE from 'three';
import { picture } from './shapes';

// Makes flat colors look like real matter. Photos of walls and roads (credits in public/CREDITS.md)
// are laid over the drawing by a few lines of shader: a small program that the graphics card runs for
// every dot of the screen. The photo is placed by the position in the world, so walls, pillars and
// roads of any shape get it without measuring anything, and always at the same size.

type Shader = THREE.WebGLProgramParametersWithUniforms;
const PHOTO_MEAN = 0.35; // the photos were adjusted to this average brightness, so they do not change the color

let clouds: THREE.DataTexture | undefined;

/** Soft random blots, four different drawings in one picture. They decide where there is dirt or water. */
export function blots(): THREE.DataTexture {
  if (clouds) return clouds;
  const side = 128, data = new Uint8Array(side * side * 4);
  for (let channel = 0; channel < 4; channel++) {
    const sum = new Float32Array(side * side);
    for (let cells = 4, force = 1; cells <= 32; cells *= 2, force *= 0.55) {
      const grid = Array.from({ length: cells * cells }, (_, i) => {
        const x = Math.sin((i + 1) * 127.1 + channel * 311.7 + cells) * 43758.5453;
        return x - Math.floor(x);
      });
      for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
        const u = (x / side) * cells, v = (y / side) * cells, i = Math.floor(u), j = Math.floor(v);
        const smooth = (t: number) => t * t * (3 - 2 * t), a = smooth(u - i), b = smooth(v - j);
        const at = (p: number, q: number) => grid[(q % cells) * cells + (p % cells)];
        sum[y * side + x] += force * ((at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b);
      }
    }
    const order = [...sum.keys()].sort((a, b) => sum[a] - sum[b]); // every value from 0 to 1 equally common
    order.forEach((k, i) => (data[k * 4 + channel] = (i / order.length) * 255));
  }
  clouds = new THREE.DataTexture(data, side, side);
  clouds.wrapS = clouds.wrapT = THREE.RepeatWrapping;
  clouds.magFilter = THREE.LinearFilter;
  clouds.minFilter = THREE.LinearMipmapLinearFilter;
  clouds.generateMipmaps = true;
  clouds.needsUpdate = true;
  return clouds;
}

function photos(name: string): { color: THREE.Texture; relief: THREE.Texture } {
  const [color, relief] = ['color', 'relief'].map((kind) => {
    const t = picture(`textures/${name}-${kind}.webp`);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    return t;
  });
  color.colorSpace = THREE.SRGBColorSpace;
  return { color, relief };
}

/** Tells the shader where in the world each dot is, and which way its face looks. */
function locate(shader: Shader, declarations: string): void {
  const varyings = 'varying vec3 vPlace;\nvarying vec3 vFacing;\n';
  shader.vertexShader = varyings + shader.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
    vec4 place = vec4(transformed, 1.0);
    vec3 facing = objectNormal;
    #ifdef USE_INSTANCING
      place = instanceMatrix * place;
      mat3 turn = mat3(instanceMatrix);
      facing = turn * (facing / vec3(dot(turn[0], turn[0]), dot(turn[1], turn[1]), dot(turn[2], turn[2])));
    #endif
    vPlace = (modelMatrix * place).xyz;
    vFacing = mat3(modelMatrix) * facing;`);
  shader.fragmentShader = varyings + declarations + shader.fragmentShader;
}

function after(shader: Shader, chunk: string, code: string): void {
  shader.fragmentShader = shader.fragmentShader.replace(`#include <${chunk}>`, `#include <${chunk}>\n${code}`);
}

/**
 * Concrete, plaster or brick over a flat color, with rain stains running down the walls.
 * What is already smooth in the drawing, like the glass of a window, stays clean.
 */
export function weathered<T extends THREE.MeshStandardMaterial>(mat: T, name: string,
    { size = 64, relief = 0.8, stains = 0.6, lamps = 0 } = {}): T {
  const { color, relief: bumps } = photos(name);
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { photo: { value: color }, bumps: { value: bumps }, blots: { value: blots() },
      size: { value: size }, bump: { value: relief }, stains: { value: stains }, lamps: { value: lamps } });
    locate(shader, 'uniform sampler2D photo, bumps, blots;\nuniform float size, bump, stains, lamps;\n');
    after(shader, 'roughnessmap_fragment', `
      vec3 facing = normalize(vFacing);
      bool lying = abs(facing.y) > 0.7;
      vec3 across = lying ? vec3(1.0, 0.0, 0.0) : normalize(vec3(facing.z, 0.0, -facing.x));
      vec3 upward = lying ? vec3(0.0, 0.0, -1.0) : vec3(0.0, 1.0, 0.0);
      vec2 spot = vec2(dot(vPlace, across), dot(vPlace, upward));
      float solid = smoothstep(0.3, 0.55, roughnessFactor);
      vec3 shot = texture2D(photo, spot / size).rgb / ${PHOTO_MEAN};
      float dirt = texture2D(blots, spot / 420.0).r;
      float drip = lying ? dirt : texture2D(blots, spot / vec2(70.0, 900.0)).g; // long and thin, from top to bottom
      shot *= 1.0 - stains * (0.5 * smoothstep(0.45, 1.0, drip) + 0.35 * dirt) + stains * 0.24;
      diffuseColor.rgb *= mix(vec3(1.0), shot, solid);
      roughnessFactor = mix(roughnessFactor, clamp(roughnessFactor * (0.8 + 0.25 * shot.g), 0.0, 1.0), solid);`);
    after(shader, 'normal_fragment_maps', `
      vec3 lump = texture2D(bumps, spot / size).xyz * 2.0 - 1.0;
      normal = normalize(normal + (viewMatrix * vec4((across * lump.x + upward * lump.y) * bump * solid, 0.0)).xyz * faceDirection);`);
    after(shader, 'emissivemap_fragment', `
      if (!lying && lamps > 0.0) { // the street lamps light the lower floors, one cone after the other
        float beside = (fract(spot.x / 150.0) - 0.5) * 150.0, over = vPlace.y - 52.0;
        float cone = exp(-beside * beside / (900.0 + 22.0 * abs(over))) * exp(-abs(over) / (over > 0.0 ? 62.0 : 40.0));
        totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.66, 0.36) * lamps * (cone + 0.16 * exp(-abs(over) / 90.0)) * solid;
      }`);
  };
  mat.customProgramCacheKey = () => 'weathered';
  return mat;
}

/** A street that has been used: cracked stretches, square repairs and a few damp spots. */
export function usedRoad(mat: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  const { color, relief } = photos('cracks');
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { cracks: { value: color }, crackBumps: { value: relief }, blots: { value: blots() } });
    locate(shader, `uniform sampler2D cracks, crackBumps, blots;
      float chance(vec2 cell) { return fract(sin(dot(cell, vec2(127.1, 311.7))) * 43758.5453); }\n`);
    after(shader, 'roughnessmap_fragment', `
      vec2 spot = vPlace.xz;
      vec4 wide = texture2D(blots, spot / 2100.0), near = texture2D(blots, spot / 370.0);
      float broken = smoothstep(0.42, 0.6, wide.r * 0.5 + near.g * 0.5);
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuse * texture2D(cracks, spot / 130.0).rgb, broken);
      diffuseColor.rgb *= 0.84 + 0.8 * near.a; // no road has a single tone
      vec4 grit = texture2D(blots, spot / 19.0);
      diffuseColor.rgb *= 0.8 + 0.4 * grit.r;
      float oil = smoothstep(0.8, 0.97, texture2D(blots, spot.yx / 53.0).b * 0.6 + near.g * 0.4); // stains
      diffuseColor.rgb *= 1.0 - 0.5 * oil;
      // someone opened the street and closed it again, with newer asphalt and a seam of tar
      vec2 plot = spot / vec2(190.0, 150.0), cell = floor(plot), inside = fract(plot) * vec2(190.0, 150.0);
      vec2 middle = vec2(95.0, 75.0) + (vec2(chance(cell + 3.0), chance(cell + 5.0)) - 0.5) * 60.0;
      vec2 half2 = vec2(14.0 + 34.0 * chance(cell + 7.0), 10.0 + 20.0 * chance(cell + 9.0));
      vec2 gap = abs(inside - middle) - half2 + (near.b - 0.5) * 2.0;
      float edge = max(gap.x, gap.y), soft = fwidth(spot.x) + fwidth(spot.y) + 0.15;
      float repaired = step(chance(cell), 0.24);
      diffuseColor.rgb *= 1.0 - repaired * (0.34 * (1.0 - smoothstep(-soft, soft, edge)) + 0.4 * (1.0 - smoothstep(0.5, 0.5 + soft, abs(edge))) * min(1.0, 1.5 / soft));
      float damp = 0.6 * smoothstep(0.74, 0.92, wide.b * 0.42 + near.r * 0.43 + near.a * 0.15);
      diffuseColor.rgb *= 1.0 - 0.45 * damp;
      roughnessFactor = mix(roughnessFactor * (0.88 + 0.24 * grit.g), 0.34, damp);`);
    after(shader, 'normal_fragment_maps', `
      vec3 lump = texture2D(crackBumps, spot / 130.0).xyz * 2.0 - 1.0;
      normal = normalize(normal + (viewMatrix * vec4(lump.x, 0.0, -lump.y, 0.0)).xyz * 1.1 * broken);
      normal = normalize(mix(normal, nonPerturbedNormal, damp * 0.5)); // water fills the holes`);
    after(shader, 'emissivemap_fragment', 'totalEmissiveRadiance += diffuseColor.rgb * vec3(0.17, 0.18, 0.23); // the sky over a city is never black');
  };
  mat.customProgramCacheKey = () => 'used-road';
  return mat;
}

/** Road paint scratched by thousands of tyres. */
export function wornPaint(mat: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  mat.transparent = true;
  mat.depthWrite = false;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms['blots'] = { value: blots() };
    locate(shader, 'uniform sampler2D blots;\n');
    after(shader, 'color_fragment', `
      float big = texture2D(blots, vPlace.xz / 260.0).r, fine = texture2D(blots, vPlace.xz / 11.0).g;
      diffuseColor.a *= 0.94 - 0.6 * smoothstep(0.5, 0.95, big * 0.35 + fine * 0.65);
      diffuseColor.rgb *= 0.62 + 0.38 * texture2D(blots, vPlace.xz / 61.0).b;`);
  };
  mat.customProgramCacheKey = () => 'worn-paint';
  return mat;
}

/** Sand: soft lumps, footprints everywhere, and dark and smooth where the waves reach. */
export function beachSand(mat: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms['blots'] = { value: blots() };
    locate(shader, 'uniform sampler2D blots;\n');
    after(shader, 'roughnessmap_fragment', `
      vec4 dunes = texture2D(blots, vPlace.xz / 260.0), steps = texture2D(blots, vPlace.xz / 34.0);
      float wet = smoothstep(-2.3, -4.6, vPlace.y + (dunes.r - 0.5) * 1.6);
      diffuseColor.rgb *= (0.72 + 0.4 * dunes.g) * (0.74 + 0.5 * steps.r) * mix(1.0, 0.42, wet);
      roughnessFactor = mix(1.0, 0.38, wet);`);
    after(shader, 'normal_fragment_maps', `
      vec4 aside = texture2D(blots, vPlace.xz / 34.0 + vec2(0.02, 0.0)), below = texture2D(blots, vPlace.xz / 34.0 + vec2(0.0, 0.02));
      normal = normalize(normal + (viewMatrix * vec4(steps.r - aside.r, 0.0, steps.r - below.r, 0.0)).xyz * 1.3 * (1.0 - wet));
      normal = normalize(mix(normal, nonPerturbedNormal, wet * 0.8)); // the water flattens it`);
    after(shader, 'emissivemap_fragment', 'totalEmissiveRadiance += diffuseColor.rgb * vec3(0.1, 0.12, 0.18); // the sky');
  };
  mat.customProgramCacheKey = () => 'beach-sand';
  return mat;
}

/** A hill: bare rock where it is steep and forest where a tree could stand, with the glow of the city below. */
export function wildHill(mat: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  const { color, relief } = photos('rock');
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { photo: { value: color }, bumps: { value: relief }, blots: { value: blots() } });
    locate(shader, 'uniform sampler2D photo, bumps, blots;\n');
    after(shader, 'roughnessmap_fragment', `
      vec3 facing = normalize(vFacing), share = pow(abs(facing), vec3(4.0));
      share /= share.x + share.y + share.z;
      vec3 q = vPlace / 330.0;
      vec3 rock = (texture2D(photo, q.zy).rgb * share.x + texture2D(photo, q.xz).rgb * share.y + texture2D(photo, q.xy).rgb * share.z) / ${PHOTO_MEAN};
      float streak = texture2D(blots, vec2((vPlace.x + vPlace.z) / 260.0, vPlace.y / 1900.0)).r; // water marks
      rock *= vec3(0.2, 0.19, 0.18) * (0.55 + 0.75 * streak);
      vec2 ground = vec2(vPlace.x - vPlace.z * 0.3, vPlace.z + vPlace.y * 0.8 + vPlace.x * 0.3);
      vec4 crowns = texture2D(blots, ground / 420.0), beyond = texture2D(blots, (ground + vec2(5.0, 7.0)) / 420.0), patches2 = texture2D(blots, ground / 1700.0);
      float forest = smoothstep(0.33, 0.5, facing.y + (patches2.r - 0.5) * 0.5 + (crowns.a - 0.5) * 0.22);
      vec3 trees = mix(vec3(0.018, 0.036, 0.014), vec3(0.075, 0.105, 0.035), crowns.g * crowns.g) * (0.7 + 0.6 * patches2.b);
      diffuseColor.rgb = mix(rock, trees, forest);`);
    after(shader, 'normal_fragment_maps', `
      vec3 lump = (texture2D(bumps, q.zy).xyz * share.x + texture2D(bumps, q.xz).xyz * share.y + texture2D(bumps, q.xy).xyz * share.z) * 2.0 - 1.0;
      vec3 rough = mix(vec3(lump.x, lump.y, lump.x) * 0.9, vec3(crowns.g - beyond.g, 0.0, crowns.b - beyond.b) * 9.0, forest);
      vec3 out2 = normalize(facing + rough);
      normal = normalize((viewMatrix * vec4(out2, 0.0)).xyz);`);
    after(shader, 'emissivemap_fragment', `
      float low = exp(-max(0.0, vPlace.y) / 420.0);
      totalEmissiveRadiance += diffuseColor.rgb * (vec3(1.0, 0.62, 0.34) * low * (0.5 + 0.9 * max(0.0, dot(out2, normalize(vec3(-0.8, -0.2, 0.3)))))
        + vec3(0.2, 0.27, 0.46) * (0.35 + 0.8 * max(0.0, dot(out2, normalize(vec3(-0.5, 0.75, 0.45))))));`);
  };
  mat.customProgramCacheKey = () => 'wild-hill';
  return mat;
}

/**
 * Car paint: metal flakes under the varnish, road dust near the ground, and the lamps passing by on
 * top. The reflection is computed, not drawn: from each dot the shader follows the mirrored ray until
 * the height of the lamps.
 */
export function carFinish(mat: THREE.MeshPhysicalMaterial): THREE.MeshPhysicalMaterial {
  const before = mat.onBeforeCompile.bind(mat), key = mat.customProgramCacheKey();
  mat.onBeforeCompile = (shader, renderer) => {
    before(shader, renderer);
    shader.uniforms['blots'] = { value: blots() };
    locate(shader, `uniform sampler2D blots;
      float glassy = 0.0; // 1 on the windows, which are kept clean
      varying vec3 vBody;
      float chance(vec2 cell) { return fract(sin(dot(cell, vec2(127.1, 311.7))) * 43758.5453); }\n`);
    shader.vertexShader = 'varying vec3 vBody;\n' + shader.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvBody = position;');
    after(shader, 'metalnessmap_fragment', `
      float dust = texture2D(blots, vec2(vBody.x + vBody.z * 0.4, vBody.y * 1.7) / 1.9).r;
      float grime = smoothstep(0.62, 0.16, vBody.y + (dust - 0.5) * 0.3) * (0.35 + 0.65 * dust) * 0.6;
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.055, 0.047, 0.038), grime);
      roughnessFactor = mix(roughnessFactor, 0.85, grime);
      metalnessFactor *= 1.0 - grime;
      vec2 skinAt = abs(normalize(vFacing)).y > 0.6 ? vBody.xz : vBody.xy;`);
    after(shader, 'clearcoat_normal_fragment_maps', `
      vec4 peel = texture2D(blots, skinAt / 0.33), peel2 = texture2D(blots, skinAt.yx / 0.21); // varnish is never a perfect mirror
      clearcoatNormal = normalize(clearcoatNormal + (vec3(peel.r, peel.g, peel2.b) - 0.5) * 0.016 * (1.0 - glassy));`);
    after(shader, 'lights_fragment_maps', `
      radiance = mix(vec3(dot(radiance, vec3(0.3, 0.6, 0.1))), radiance, 0.35); // a silver car must stay silver
      clearcoatRadiance = mix(vec3(dot(clearcoatRadiance, vec3(0.3, 0.6, 0.1))), clearcoatRadiance, 0.35);`);
    after(shader, 'lights_fragment_end', `
      reflectedLight.directDiffuse = mix(vec3(dot(reflectedLight.directDiffuse, vec3(0.3, 0.6, 0.1))) * diffuseColor.rgb / max(0.02, dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1))), reflectedLight.directDiffuse, 0.45);
      reflectedLight.directSpecular = min(reflectedLight.directSpecular, vec3(mix(0.7, 0.3, glassy))); // no blinding spots
      clearcoatSpecularDirect = min(clearcoatSpecularDirect, vec3(mix(0.7, 0.4, glassy)));`);
    after(shader, 'normal_fragment_maps', `
      vec3 grain = floor(vBody * 260.0);
      vec3 flake = vec3(chance(grain.xy + grain.z), chance(grain.yz + 7.0 + grain.x), chance(grain.zx + 13.0 + grain.y)) - 0.5;
      float close = 1.0 - smoothstep(0.3, 1.4, length(fwidth(vBody)) * 260.0); // from afar they blend together
      normal = normalize(normal + flake * 0.34 * close * metalnessFactor);`);
    after(shader, 'emissivemap_fragment', `
      vec3 eye = normalize(vViewPosition);
      vec3 ray = inverseTransformDirection(reflect(-eye, nonPerturbedNormal), viewMatrix);
      float mirror = 0.035 + 0.2 * pow(1.0 - clamp(dot(eye, nonPerturbedNormal), 0.0, 1.0), 4.0);
      vec3 city = vec3(0.0);
      if (ray.y > 0.08) { // lamps, in rows over the street
        vec2 hit = vPlace.xz + ray.xz * (68.0 / ray.y), d = (fract(hit / vec2(150.0, 124.0)) - 0.5) * vec2(150.0, 124.0);
        city += vec3(1.0, 0.72, 0.42) * 5.0 * exp(-dot(d, d) / 260.0) * smoothstep(0.08, 0.4, ray.y);
      }
      totalEmissiveRadiance += city * mirror * (1.0 - grime * 1.3);`);
    after(shader, 'lights_physical_fragment', 'material.clearcoat *= 1.0 - grime * 1.3;');
  };
  mat.customProgramCacheKey = () => key + 'car-finish';
  return mat;
}

/** Woven carbon fibre under varnish: threads crossing two by two, each way catching the light differently. */
export function carbon(mat: THREE.MeshPhysicalMaterial): THREE.MeshPhysicalMaterial {
  mat.onBeforeCompile = (shader) => {
    locate(shader, 'varying vec3 vBody;\n');
    shader.vertexShader = 'varying vec3 vBody;\n' + shader.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvBody = position;');
    after(shader, 'roughnessmap_fragment', `
      vec3 share = abs(normalize(vFacing));
      vec2 thread = (share.y > 0.5 ? vBody.xz : share.x > share.z ? vBody.zy : vBody.xy) * 95.0, cell = floor(thread);
      float across = step(2.0, mod(cell.x + cell.y, 4.0)), seen = 1.0 - smoothstep(0.35, 1.2, length(fwidth(thread)));
      float round = 1.0 - pow(abs(fract(across > 0.5 ? thread.x : thread.y) - 0.5) * 2.0, 3.0);
      diffuseColor.rgb = mix(vec3(0.02), mix(vec3(0.008), vec3(0.05), across) * (0.4 + 0.6 * round), seen);`);
  };
  mat.customProgramCacheKey = () => 'carbon';
  return mat;
}

/** Tyre: raised rings and ribs on the side wall, and road dust. */
export function rubber(mat: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms['blots'] = { value: blots() };
    locate(shader, 'uniform sampler2D blots;\nvarying vec3 vBody;\n');
    shader.vertexShader = 'varying vec3 vBody;\n' + shader.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvBody = position;');
    after(shader, 'roughnessmap_fragment', `
      float from = length(vBody.xy), turn = atan(vBody.y, vBody.x);
      float near = 1.0 - smoothstep(0.002, 0.01, length(fwidth(vBody)));
      float rings = smoothstep(0.35, 0.5, abs(fract(from * 62.0) - 0.5)), ribs = smoothstep(0.2, 0.4, abs(fract(turn * 28.0) - 0.5));
      vec4 dirt = texture2D(blots, vec2(turn * 0.9, from * 3.0));
      diffuseColor.rgb *= 1.0 + near * (0.7 * rings - 0.35 * ribs * step(0.5, fract(from * 15.0)));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.085, 0.074, 0.06), 0.45 * dirt.r * dirt.g);`);
  };
  mat.customProgramCacheKey = () => 'rubber';
  return mat;
}
