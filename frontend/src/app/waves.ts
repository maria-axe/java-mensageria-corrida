import * as THREE from 'three';
import { SAND, SEA_LEVEL, WATER } from './elevation';
import { groundLight } from './lights';
import { picture } from './shapes';

// Waves that swell, rise as the water gets shallow, break and run up the sand. The shape is a formula,
// computed by the graphics card for each point of the water. The sound uses the same clock.
// The small ripples and the foam come from two pictures that repeat without a seam (public/CREDITS.md).

const PERIOD = 7600; // ms from one wave to the next
const LENGTH = 250, HEIGHT = 34; // in units of 1/8 metre: the big ones are 4 metres high
const EDGE = WATER - 25, DEPTH = 760; // where the calm water meets the sand, and how far out the waves come from
const RUN_UP = 120; // how much sand the mesh covers, for the water that climbs it
const HORIZON = 6000;

/** Counts the waves that have broken so far: when it goes up, one is breaking now. */
export const wavesBroken = (timeMs: number) => Math.floor(timeMs / PERIOD - 0.36);

/** A number written the way the shader language wants it: always with a decimal point. */
const glsl = (n: number) => n.toFixed(1);

const SHAPE = `
  uniform float clock;
  float bend(float x) { return 0.13 * sin(x / 390.0) + 0.05 * sin(x / 97.0); } // no wave arrives everywhere at once
  // x = height from 0 to 1, y = place inside the wave (0.3 is the crest), z = strength of this stretch
  vec3 waveAt(vec2 p) {
    float out_ = p.y - ${glsl(EDGE)}, phase = out_ / ${glsl(LENGTH)} + clock + bend(p.x);
    float id = floor(phase), f = phase - id;
    float strength = 0.66 + 0.34 * sin(p.x / 310.0 + id * 2.1) * sin(p.x / 730.0 + id * 4.7) + 0.12 * sin(p.x / 71.0 + id);
    strength *= 0.9 + 0.07 * sin(p.x / 19.0 + id * 3.0 + clock * 9.0) + 0.07 * sin(p.x / 11.3 - clock * 13.0); // no crest is straight
    float shape = smoothstep(0.13, 0.3, f) * pow(1.0 - smoothstep(0.3, 1.0, f), 1.7);
    float grow = smoothstep(-5.0, 95.0, out_) * mix(1.0, 0.34, smoothstep(210.0, 560.0, out_)) * (1.0 - smoothstep(600.0, ${glsl(DEPTH - 10)}, out_));
    return vec3(shape * grow * strength, f, strength);
  }
  float sandAt(float z) { // the same slope as heightAt, in elevation.ts
    float t = clamp((z - ${glsl(SAND)}) / ${glsl(WATER - SAND)}, 0.0, 1.0);
    return -9.0 * t * t;
  }`;

const PAINT = `
  uniform sampler2D relief, froth;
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
  const clock = { value: 0 };
  const [relief, froth] = ['water-relief', 'foam'].map((name) => {
    const t = picture(`textures/${name}.webp`);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    return t;
  });
  const mat = new THREE.MeshStandardMaterial({ color: 0x07303e, roughness: 0.2, envMapIntensity: 0.12, transparent: true });
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { clock, relief: { value: relief }, froth: { value: froth } });
    shader.vertexShader = `varying vec2 vSea;\n${SHAPE}\n` + shader.vertexShader
      .replace('#include <beginnormal_vertex>', `
        vec3 wave = waveAt(position.xz); // (the paint asks again, dot by dot)
        vec3 objectNormal = normalize(vec3((wave.x - waveAt(position.xz + vec2(6.0, 0.0)).x) * ${glsl(HEIGHT)} / 6.0, 1.0,
          (wave.x - waveAt(position.xz + vec2(0.0, 6.0)).x) * ${glsl(HEIGHT)} / 6.0));
        #ifdef USE_TANGENT
          vec3 objectTangent = vec3(tangent.xyz);
        #endif`)
      .replace('#include <begin_vertex>', `
        vec3 transformed = position;
        transformed.y = max(position.y + wave.x * ${glsl(HEIGHT)}, sandAt(position.z)); // over the sand, a thin sheet
        transformed.z -= wave.x * wave.x * 20.0; // the crest leans towards the beach
        vSea = position.xz;`);
    shader.fragmentShader = 'varying vec2 vSea;\n' + SHAPE + PAINT + shader.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 wave = waveAt(vSea);
        float out_ = vSea.y - ${glsl(EDGE)}, f = wave.y;
        vec2 moving = vec2(vSea.x, vSea.y + clock * 90.0);
        vec3 near = texture2D(froth, moving / 118.0).rgb, tiny = texture2D(froth, moving.yx / 43.0 + 0.37).rgb;
        float clumps = near.b * 0.5 + texture2D(froth, moving / 670.0).b * 0.5;

        // where the water ends: ragged, and different at every wave
        vec2 climb = runUp(vSea.x);
        float inside = climb.x + 6.0 + (texture2D(froth, vSea / 190.0).b - 0.5) * 16.0 + (near.b - 0.5) * 5.0 + out_;
        if (inside < 0.0) discard;

        float broken = (1.0 - smoothstep(190.0, 330.0, out_)) * smoothstep(0.4, 0.75, wave.z) * smoothstep(-8.0, 22.0, out_);
        float curl = smoothstep(0.17, 0.25, f) * (1.0 - smoothstep(0.31, 0.42, f)); // the white front, falling in streaks
        float falling = texture2D(froth, vec2(vSea.x / 74.0, f * 2.6 + clock * 5.0)).r * 0.6 + texture2D(froth, vec2(vSea.x / 31.0, f * 5.0 + clock * 9.0)).b * 0.6;
        float age = smoothstep(0.34, 1.0, f), wake = smoothstep(0.3, 0.36, f) * (1.0 - age); // what stays behind, opening
        float crest = smoothstep(0.25, 0.3, f) * (1.0 - smoothstep(0.31, 0.36, f)) * smoothstep(0.4, 0.8, wave.x + clumps * 0.3);
        float sheet = 1.0 - smoothstep(-15.0, 30.0, out_); // the water on the sand
        float lip = sheet * (1.0 - smoothstep(1.0, 9.0 + 9.0 * climb.y, inside)) * (0.45 + 0.55 * climb.y);

        // the more foam there is, the more of the lace is filled: it closes and opens like the real one
        float amount = max(max(curl * broken * (0.35 + 0.75 * falling), wake * broken * (0.42 + 0.45 * clumps)),
          max(max(crest * 0.75, lip), sheet * (0.2 + 0.32 * clumps)));
        float lace = max(near.r, tiny.r * 0.72), bubbles = near.g * 0.55 + tiny.g * 0.45;
        float foam = smoothstep(1.0 - amount, 1.32 - amount, lace * 0.72 + bubbles * 0.2 + 0.08) * smoothstep(0.0, 0.25, amount);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.44, 0.52, 0.58) * (0.62 + 0.5 * bubbles), foam);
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
        totalEmissiveRadiance += foam * vec3(0.05, 0.066, 0.085) * (0.4 + bubbles)
          + vec3(0.003, 0.035, 0.042) * wave.x * wave.x * (1.0 - foam); // light crossing the thin crest`);
  };

  const water = (from: number, until: number, columns: number, rows: number) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(16000, until - from, columns, rows)
      .rotateX(-Math.PI / 2).translate(0, SEA_LEVEL, (from + until) / 2), mat);
    mesh.frustumCulled = false; // the shader moves the points: the original box says nothing
    mesh.receiveShadow = true;
    mesh.renderOrder = -1; // before the smoke and the lights, which are transparent too
    scene.add(mesh);
    groundLight.apply(mesh);
  };
  water(EDGE - RUN_UP, EDGE + DEPTH, 900, 174);
  water(EDGE + DEPTH, EDGE + DEPTH + HORIZON, 1, 1); // out there it is flat: only the ripples
  return (timeMs) => (clock.value = (timeMs / PERIOD) % 4096);
}
