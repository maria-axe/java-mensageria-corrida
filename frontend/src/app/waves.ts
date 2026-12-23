import * as THREE from 'three';
import { SAND, SEA_LEVEL, WATER } from './elevation';
import { groundLight } from './lights';
import { picture } from './shapes';

// Waves that swell, rise as the water gets shallow, throw their crest forward, fall and run up the sand.
// The shape is a formula, computed by the graphics card for each point of the water. The sound uses the same clock.
// The small ripples and the foam come from two pictures that repeat without a seam (public/CREDITS.md).

const PERIOD = 7600; // ms from one wave to the next
const LENGTH = 250, HEIGHT = 34; // in units of 1/8 metre: the big ones are 4 metres high
const EDGE = WATER - 25, DEPTH = 760; // where the calm water meets the sand, and how far out the waves come from
const BREAK = 330; // how far from the sand the waves begin to break
const RUN_UP = 120; // how much sand the mesh covers, for the water that climbs it
const HORIZON = 6000;
const COLUMNS = 560, ROWS = 300, STEP = 8, DROPS = 16000;

/** Counts the waves that have broken so far: when it goes up, one is breaking now. */
export const wavesBroken = (timeMs: number) => Math.floor(timeMs / PERIOD - 0.36);

/** A number written the way the shader language wants it: always with a decimal point. */
const glsl = (n: number) => n.toFixed(1);

const SHAPE = `
  uniform float clock;
  uniform sampler2D froth;
  float bend(float x) { return 0.13 * sin(x / 390.0) + 0.05 * sin(x / 97.0); } // no wave arrives everywhere at once
  // x = height from 0 to 1, y = place inside the wave (0.3 is the crest), z = strength of this stretch,
  // w = how far the crest has travelled since it began to break. Negative: still a swell
  vec4 waveAt(vec2 p) {
    float out_ = p.y - ${glsl(EDGE)}, phase = out_ / ${glsl(LENGTH)} + clock + bend(p.x);
    float id = floor(phase), f = phase - id;
    float strength = 0.74 + 0.26 * sin(p.x / 310.0 + id * 2.1) * sin(p.x / 730.0 + id * 4.7) + 0.08 * sin(p.x / 71.0 + id);
    float crest = out_ - (f - 0.3) * ${glsl(LENGTH)};
    // it starts at some points and runs along the crest from there
    float since = ${glsl(BREAK)} + 46.0 * sin(p.x / 173.0 + id * 1.9) + 16.0 * sin(p.x / 61.0 + id * 5.0) - crest;
    float fallen = smoothstep(70.0, 135.0, since);
    float front = smoothstep(mix(0.1, 0.2, fallen), 0.3, f), back = pow(1.0 - smoothstep(0.3, 1.0, f), mix(1.7, 3.0, fallen));
    float grow = smoothstep(-8.0, 70.0, crest) * mix(1.0, 0.3, smoothstep(${glsl(BREAK)}, 600.0, crest)) * (1.0 - smoothstep(560.0, ${glsl(DEPTH - 20)}, out_));
    return vec4(front * back * grow * strength * mix(1.0, 0.5, fallen), f, strength, since);
  }
  float sandAt(float z) { // the same slope as heightAt, in elevation.ts
    float t = clamp((z - ${glsl(SAND)}) / ${glsl(WATER - SAND)}, 0.0, 1.0);
    return -9.0 * t * t;
  }
  // where a point of the calm sea goes. The crest runs faster than its foot, passes over it and falls
  vec3 surfaceAt(vec2 p) {
    vec4 w = waveAt(p);
    float h = w.x, y = h * ${glsl(HEIGHT)}, z = p.y;
    float pitch = smoothstep(-25.0, 65.0, w.w) * (1.0 - smoothstep(85.0, 125.0, w.w)), fall = smoothstep(25.0, 92.0, w.w);
    float top = smoothstep(0.42, 0.95, h / max(0.2, w.z)) * step(w.y, 0.42);        // the part that is thrown
    float tip = smoothstep(0.215, 0.262, w.y) * (1.0 - smoothstep(0.262, 0.3, w.y)); // and its edge, which falls first
    z -= h * h * 16.0 + pitch * w.z * (top * 34.0 + tip * 30.0 * (0.4 + 0.6 * fall));
    y -= pitch * fall * tip * h * ${glsl(HEIGHT * 0.86)};
    // after the fall, a roll of white water, all lumps
    float roll = smoothstep(80.0, 125.0, w.w) * smoothstep(0.17, 0.27, w.y) * (1.0 - smoothstep(0.3, 0.52, w.y)) * smoothstep(0.02, 0.2, h);
    y += roll * (texture2D(froth, vec2(p.x / 96.0, w.y * 3.0 + clock * 3.0)).b * 13.0 - 3.0) * h * 2.0;
    return vec3(p.x, max(${glsl(SEA_LEVEL)} + y, sandAt(z)), z);
  }`;

const PAINT = `
  uniform sampler2D relief;
  // x = how far up the sand the water is now, y = 1 while it still climbs. Each wave lasts two periods,
  // so one goes back under the next
  vec2 runUp(float x) {
    vec2 best = vec2(0.0);
    for (int i = 0; i < 2; i++) {
      float turn = (clock + bend(x) - 0.2 + float(i)) / 2.0, id = floor(turn), t = turn - id;
      float climb = t < 0.32 ? 1.0 - pow(1.0 - t / 0.32, 2.0) : 1.0 - pow((t - 0.32) / 0.68, 1.6);
      float reach = climb * (58.0 + 17.0 * sin(x / 143.0 + id * 2.3 + float(i)) + 8.0 * sin(x / 41.0 + id * 4.1));
      if (reach > best.x) best = vec2(reach, 1.0 - smoothstep(0.28, 0.45, t));
    }
    return best;
  }
  // slope of the ripples: three sizes, each one travelling its own way, so the repetition never shows
  vec2 ripples(vec2 p) {
    vec2 small = texture2D(relief, p / 47.0 + vec2(clock * 0.9, clock * 1.7)).xy;
    vec2 medium = texture2D(relief, vec2(p.x * 0.94 + p.y * 0.34, p.y * 0.94 - p.x * 0.34) / 139.0 + vec2(-clock * 0.35, clock * 0.8)).xy;
    vec2 large = texture2D(relief, p / 610.0 + vec2(clock * 0.06, clock * 0.22)).xy;
    return (small - 0.5) * 0.5 + (medium - 0.5) * 0.75 + (large - 0.5) * 0.6;
  }
  // the night sky of scene.ts, in the direction the water mirrors
  vec3 skyTowards(float up) {
    vec3 high = mix(vec3(0.03, 0.045, 0.105), vec3(0.005, 0.012, 0.032), smoothstep(0.08, 0.55, up));
    return mix(vec3(0.07, 0.046, 0.07), high, smoothstep(0.0, 0.13, up));
  }\n`;

export function createWaves(scene: THREE.Scene): (timeMs: number) => void {
  const clock = { value: 0 }, middle = { value: 0 };
  const [relief, froth] = ['water-relief', 'foam'].map((name) => {
    const t = picture(`textures/${name}.webp`);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    return t;
  });
  const mat = new THREE.MeshStandardMaterial({ color: 0x07303e, roughness: 0.2, envMapIntensity: 0.12, transparent: true });
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { clock, middle, relief: { value: relief }, froth: { value: froth } });
    shader.vertexShader = `varying vec2 vSea;\nuniform float middle;\n${SHAPE}\n` + shader.vertexShader
      .replace('#include <beginnormal_vertex>', `
        vec2 calm = vec2(position.x + middle, position.z);
        vec3 here = surfaceAt(calm);
        vec3 objectNormal = normalize(cross(surfaceAt(calm + vec2(0.0, 1.5)) - here, surfaceAt(calm + vec2(4.0, 0.0)) - here));
        #ifdef USE_TANGENT
          vec3 objectTangent = vec3(tangent.xyz);
        #endif`)
      .replace('#include <begin_vertex>', `
        vec3 transformed = here;
        vSea = calm;
        #ifdef USE_LIGHTMAP
          vLightMapUv = ${groundLight.place('here')};
        #endif`);
    shader.fragmentShader = 'varying vec2 vSea;\n' + SHAPE + PAINT + shader.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec4 wave = waveAt(vSea);
        float out_ = vSea.y - ${glsl(EDGE)}, f = wave.y;
        vec2 moving = vec2(vSea.x, vSea.y + clock * 90.0);
        vec3 near = texture2D(froth, moving / 118.0).rgb, tiny = texture2D(froth, moving.yx / 43.0 + 0.37).rgb;
        float clumps = near.b * 0.5 + texture2D(froth, moving / 670.0).b * 0.5;

        // where the water ends: ragged, and different at every wave
        vec2 climb = runUp(vSea.x);
        float inside = climb.x + 6.0 + (texture2D(froth, vSea / 190.0).b - 0.5) * 16.0 + (near.b - 0.5) * 5.0 + out_;
        if (inside < 0.0) discard;

        // before the fall: only the edge of the lip, and foam pulled up the face. After it: everything is white
        float since = wave.w, fallen = smoothstep(62.0, 100.0, since) * smoothstep(-8.0, 22.0, out_);
        float onFront = smoothstep(0.12, 0.2, f) * (1.0 - smoothstep(0.3, 0.4, f));
        float falling = texture2D(froth, vec2(vSea.x / 74.0, f * 2.6 + clock * 5.0)).r * 0.6 + texture2D(froth, vec2(vSea.x / 31.0, f * 5.0 + clock * 9.0)).b * 0.6;
        float lipEdge = smoothstep(-15.0, 45.0, since) * smoothstep(0.215, 0.255, f) * (1.0 - smoothstep(0.29, 0.34, f)) * smoothstep(0.3, 0.6, wave.x + clumps * 0.25);
        float curtain = smoothstep(20.0, 80.0, since) * smoothstep(0.2, 0.24, f) * (1.0 - smoothstep(0.262, 0.29, f)) * step(0.1, wave.x);
        float white = max(onFront * fallen * smoothstep(0.02, 0.16, wave.x) * (0.62 + 0.75 * falling) * (1.0 - 0.3 * smoothstep(150.0, 300.0, since)), max(lipEdge * (0.45 + 0.6 * falling), curtain * (0.5 + 0.6 * falling)));
        // what stays behind opens little by little
        float age = smoothstep(0.32, 1.0, f), wake = smoothstep(0.28, 0.36, f) * (1.0 - age) * smoothstep(75.0, 130.0, since);
        float old = (1.0 - smoothstep(170.0, 270.0, out_)) * (1.0 - smoothstep(0.0, 0.2, f)) * 0.3;
        float sheet = 1.0 - smoothstep(-15.0, 30.0, out_); // the water on the sand
        float lip = sheet * (1.0 - smoothstep(1.0, 9.0 + 9.0 * climb.y, inside)) * (0.45 + 0.55 * climb.y);

        // the more foam there is, the more of the lace is filled: it closes and opens like the real one
        float amount = max(max(white, wake * (0.5 + 0.5 * clumps)),
          max(max(old, lip), sheet * (0.2 + 0.32 * clumps)));
        float lace = max(near.r, tiny.r * 0.72), bubbles = near.g * 0.55 + tiny.g * 0.45;
        float foam = smoothstep(1.0 - amount, 1.32 - amount, lace * 0.72 + bubbles * 0.2 + 0.08) * smoothstep(0.0, 0.25, amount);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.33, 0.45, 0.57) * (0.62 + 0.5 * bubbles)
          * mix(1.0, (0.25 + 1.1 * falling) * mix(0.45, 1.0, smoothstep(0.13, 0.27, f)), clamp(white, 0.0, 1.0)), foam); // hollows and folds, darker at the foot
        // shallow water shows the sand under it
        diffuseColor.a = max(mix(0.3, 1.0, smoothstep(-45.0, 60.0, out_)), foam * 0.92) * smoothstep(0.0, 2.0, inside);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        float away = smoothstep(300.0, 3000.0, length(vViewPosition)); // far ripples are smaller than a dot: they only blur
        roughnessFactor = mix(roughnessFactor + 0.16 * away, 0.95, foam);`)
      .replace('#include <normal_fragment_maps>', `
        vec2 slope = ripples(vSea) * mix(1.0, 0.25, sheet) + (vec2(texture2D(froth, (moving + vec2(1.0, 0.0)) / 118.0).g, texture2D(froth, (moving + vec2(0.0, 1.0)) / 118.0).g) - near.g) * foam * 0.8;
        normal = normalize(normal - (viewMatrix * vec4(slope.x, 0.0, slope.y, 0.0)).xyz * 0.85);`)
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
        radiance = skyTowards(max(0.0, (vec4(reflect(-geometryViewDir, normal), 0.0) * viewMatrix).y)) * (1.0 - foam);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += foam * vec3(0.032, 0.05, 0.075) * (0.4 + bubbles) * mix(1.0, 0.3 + falling, clamp(white, 0.0, 1.0)) + vec3(0.002, 0.012, 0.019) * smoothstep(0.0, 0.5, wave.x) * (1.0 - foam)
          + vec3(0.004, 0.05, 0.056) * wave.x * wave.x * smoothstep(0.12, 0.27, f) * (1.0 - foam); // light crossing the thin crest`);
  };

  // Rows are close together where the waves break, and columns near the camera, which the mesh follows
  const far = EDGE + DEPTH, shape = new THREE.PlaneGeometry(2, 1, COLUMNS, ROWS).rotateX(-Math.PI / 2), p = shape.attributes['position'];
  for (let i = 0; i < p.count; i++) {
    const across = p.getX(i), row = p.getZ(i) + 0.5, t = Math.max(0, (row - 0.8) / 0.2);
    p.setXYZ(i, across * 900 + across ** 5 * 7100, SEA_LEVEL, EDGE - RUN_UP + row * (BREAK + 260) + t * t * (far - EDGE + RUN_UP - BREAK - 260));
  }
  const open = new THREE.PlaneGeometry(16000, HORIZON).rotateX(-Math.PI / 2).translate(0, SEA_LEVEL, far + HORIZON / 2); // out there only the ripples move
  for (const piece of [shape, open]) {
    const mesh = new THREE.Mesh(piece, mat);
    mesh.frustumCulled = false; // the shader moves the points: the original box says nothing
    mesh.receiveShadow = true;
    mesh.renderOrder = -1; // before the smoke and the lights, which are transparent too
    mesh.onBeforeRender = (_r, _s, camera) => (middle.value = Math.round(camera.position.x / STEP) * STEP);
    scene.add(mesh);
    groundLight.apply(mesh);
  }
  scene.add(spray(clock, middle, froth));
  return (timeMs) => (clock.value = (timeMs / PERIOD) % 4096);
}

/** Drops thrown up along the place where the lip hits the water. Each one repeats its flight, moved by the clock alone. */
function spray(clock: { value: number }, middle: { value: number }, froth: THREE.Texture): THREE.Points {
  const seeds = new Float32Array(DROPS * 3).map(() => Math.random());
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.BufferAttribute(seeds, 3));
  const mat = new THREE.ShaderMaterial({
    uniforms: { clock, middle, froth: { value: froth } }, transparent: true, depthWrite: false,
    vertexShader: `${SHAPE}
      uniform float middle;
      varying float strength;
      void main() {
        float wide = 1500.0, x = middle + mod(position.x * wide - middle, wide) - wide / 2.0; // fixed in the world, always around the camera
        float second = step(0.5, fract(position.z * 7.0)), turn = clock + bend(x);
        float crest = (0.3 - fract(turn) + second) * ${glsl(LENGTH)};
        vec4 w = waveAt(vec2(x, crest + ${glsl(EDGE)}));
        float cycle = fract(clock * (7.0 + 3.0 * position.y) + position.z * 13.0), t = cycle * 1.1; // seconds in the air
        float violent = smoothstep(52.0, 88.0, w.w) * (1.0 - 0.75 * smoothstep(110.0, 200.0, w.w)) * smoothstep(10.0, 60.0, crest);
        float up = (18.0 + 40.0 * fract(position.z * 31.0)) * (0.5 + 0.5 * violent) * w.z;
        vec3 p = vec3(x, ${glsl(SEA_LEVEL)} + 5.0 + w.x * 20.0 + up * t - 42.0 * t * t, ${glsl(EDGE)} + crest - 26.0 - (10.0 + 16.0 * position.y) * t + 14.0 * fract(position.y * 17.0));
        strength = violent * (1.0 - cycle) * smoothstep(0.0, 0.08, cycle) * step(${glsl(SEA_LEVEL)}, p.y);
        vec4 seen = modelViewMatrix * vec4(p, 1.0);
        gl_Position = strength > 0.01 ? projectionMatrix * seen : vec4(2.0, 2.0, 2.0, 1.0);
        gl_PointSize = min(26.0, (1.2 + 5.0 * cycle) * 640.0 / -seen.z * (0.5 + position.y));
      }`,
    fragmentShader: `
      varying float strength;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        gl_FragColor = vec4(vec3(0.3, 0.36, 0.42), strength * 0.42 * smoothstep(1.0, 0.1, d));
      }`,
  });
  const points = new THREE.Points(shape, mat);
  points.frustumCulled = false;
  return points;
}
