import * as THREE from 'three';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { CREST, DECK, FOOT } from './elevation';
import { blots } from './surfaces';

// What happens to the picture after the 3D world is drawn and before it reaches the screen.

const VERTEX = 'varying vec2 vUv;\nvoid main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';

/**
 * The street gives back a little of the lights of the city (screen space reflections). For each dot of the road, a ray leaves
 * towards the mirrored direction and walks until it hits something that is already in the picture.
 * What is outside the picture cannot be mirrored, so the reflection fades near the edges.
 * The same pass darkens corners, where little light arrives, and adds the haze of a city night.
 */
export class WetStreet extends ShaderPass {
  constructor(private readonly camera: THREE.PerspectiveCamera) {
    super({
      uniforms: {
        tDiffuse: { value: null }, depth: { value: null }, blots: { value: blots() },
        lens: { value: new THREE.Matrix4() }, unlens: { value: new THREE.Matrix4() },
        look: { value: new THREE.Matrix4() }, unlook: { value: new THREE.Matrix4() },
      },
      vertexShader: VERTEX,
      fragmentShader: `
        varying vec2 vUv;
        uniform sampler2D tDiffuse, depth, blots;
        uniform mat4 lens, unlens, look, unlook; // projection, view and their opposites
        vec3 placeAt(vec2 uv) { // from the screen back to the space in front of the camera
          vec4 p = unlens * vec4(vec3(uv, texture2D(depth, uv).r) * 2.0 - 1.0, 1.0);
          return p.xyz / p.w;
        }
        float noise(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }

        void main() {
          vec4 color = texture2D(tDiffuse, vUv);
          gl_FragColor = color;
          float z = texture2D(depth, vUv).r;
          if (z >= 1.0) return; // the sky
          vec3 p = placeAt(vUv);
          vec3 world = (unlook * vec4(p, 1.0)).xyz;
          float away = length(p), luck = noise(gl_FragCoord.xy);

          // corners: how many neighbours stand in front of this dot?
          if (away < 900.0) {
            vec3 dx = dFdx(p), dy = dFdy(p), normal = normalize(cross(dx, dy));
            float hidden = 0.0, reach = 11.0;
            for (int i = 0; i < 12; i++) {
              float a = float(i) * 2.399963, r = sqrt((float(i) + 0.5) / 12.0) * reach;
              vec2 uv = vUv + vec2(cos(a) * lens[0][0], sin(a) * lens[1][1]) * r / away * 0.5;
              vec3 d = placeAt(uv) - p;
              float l = length(d);
              hidden += max(0.0, dot(normal, d / (l + 0.01)) - 0.2) * smoothstep(reach * 2.0, reach, l);
            }
            gl_FragColor.rgb *= 1.0 - min(0.55, hidden / 12.0 * 1.5) * smoothstep(900.0, 500.0, away);
          }

          // the road: flat, at the height of the city or of the expressway
          float level = world.z < ${CREST.toFixed(1)} ? ${DECK.toFixed(1)} : 0.0;
          bool ramp = world.z < ${FOOT.toFixed(1)} && world.z > ${CREST.toFixed(1)};
          if (!ramp && world.z < 1140.0 && abs(world.y - level) < 0.55 && away < 1500.0) {
            vec4 wide = texture2D(blots, world.xz / 2100.0), near = texture2D(blots, world.xz / 370.0);
            float damp = smoothstep(0.74, 0.92, wide.b * 0.42 + near.r * 0.43 + near.a * 0.15); // the damp spots of usedRoad
            float grit = 0.55 + 0.9 * texture2D(blots, world.xz / 11.0).r;
            vec3 normal = (look * vec4(0.0, 1.0, 0.0, 0.0)).xyz, eye = normalize(p), ray = reflect(eye, normal);
            float mirror = 0.03 + 0.97 * pow(1.0 - max(0.0, dot(-eye, normal)), 5.0);
            float strength = min(0.16, mirror * mix(0.13, 0.4, damp)) * grit * smoothstep(1500.0, 900.0, away);
            float walked = 2.0 + away * 0.01, stride = (3.0 + away * 0.02);
            vec3 found = vec3(0.0);
            float hit = 0.0, last = 0.0;
            walked += stride * luck;
            for (int i = 0; i < 30; i++) {
              vec3 q = p + ray * walked;
              if (q.z > -8.0) break;
              vec4 s = lens * vec4(q, 1.0);
              vec2 uv = s.xy / s.w * 0.5 + 0.5;
              if (uv.x < 0.0 || uv.x > 1.0 || uv.y > 1.0 || uv.y < 0.0) break;
              float behind = placeAt(uv).z - q.z;
              if (behind > 0.0 && behind < stride * 1.6 + 5.0) {
                float a = last, b = walked; // went too far: looks for the exact point in between
                for (int k = 0; k < 5; k++) {
                  float m = (a + b) * 0.5;
                  vec4 t = lens * vec4(p + ray * m, 1.0);
                  uv = t.xy / t.w * 0.5 + 0.5;
                  if (placeAt(uv).z > (p + ray * m).z) b = m; else a = m;
                }
                vec2 edge = smoothstep(vec2(0.0), vec2(0.08), uv) * smoothstep(vec2(0.0), vec2(0.08), 1.0 - uv);
                float smear = (0.02 + 0.07 * smoothstep(0.0, 400.0, walked)) * mix(1.0, 0.6, damp); // rough ground stretches the image
                for (int k = 0; k < 7; k++) {
                  vec2 at = uv + vec2((fract(float(k) * 0.618 + luck) - 0.5) * smear * 0.3, (float(k) - 3.0 + luck - 0.5) / 3.0 * smear);
                  found += min(texture2D(tDiffuse, at).rgb, vec3(3.0)) / 7.0;
                }
                hit = edge.x * edge.y;
                break;
              }
              last = walked;
              walked += stride;
              stride *= 1.17;
            }
            gl_FragColor.rgb = mix(gl_FragColor.rgb, found, strength * hit);
          }

          float haze = (1.0 - exp(-away * 0.00016)) * exp(-max(0.0, world.y - level) / 420.0) * 0.55;
          gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.030, 0.027, 0.040), haze);
        }`,
    });
  }

  override render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget, seconds: number, mask: boolean): void {
    const u = this.uniforms;
    u['depth'].value = readBuffer.depthTexture;
    u['lens'].value.copy(this.camera.projectionMatrix);
    u['unlens'].value.copy(this.camera.projectionMatrixInverse);
    u['look'].value.copy(this.camera.matrixWorldInverse);
    u['unlook'].value.copy(this.camera.matrixWorld);
    super.render(renderer, writeBuffer, readBuffer, seconds, mask);
  }
}

/** The look of a film: contrast, cold shadows and warm lights, darker corners, fine grain and speed blur. */
export class Film extends ShaderPass {
  constructor() {
    super({
      uniforms: { tDiffuse: { value: null }, speed: { value: 0 }, time: { value: 0 } },
      vertexShader: VERTEX,
      fragmentShader: `
        varying vec2 vUv;
        uniform sampler2D tDiffuse;
        uniform float speed, time;
        float noise(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        void main() {
          vec2 out2 = vUv - vec2(0.5, 0.58); // the road runs away to this point
          vec3 color = texture2D(tDiffuse, vUv).rgb;
          float blur = speed * smoothstep(0.24, 0.75, length(out2 * vec2(1.25, 1.0)));
          if (blur > 0.01) {
            float jump = noise(vUv + time) / 7.0;
            vec3 sum = vec3(0.0);
            for (int i = 0; i < 7; i++) sum += texture2D(tDiffuse, vUv - out2 * blur * 0.07 * (float(i) / 7.0 + jump)).rgb;
            color = sum / 7.0;
          }
          float light = dot(color, vec3(0.2126, 0.7152, 0.0722));
          color = mix(color, color * color * (3.0 - 2.0 * color), 0.12);
          color += mix(vec3(-0.006, 0.002, 0.012), vec3(0.016, 0.004, -0.014), smoothstep(0.08, 0.6, light));
          color = mix(vec3(light), color, 1.04);
          color *= 1.0 - 0.26 * smoothstep(0.35, 0.95, length((vUv - 0.5) * vec2(1.1, 1.0)) * 1.25);
          color += (noise(vUv * 1.7 + time) - 0.5) * 0.022 * (1.0 - light);
          gl_FragColor = vec4(color, 1.0);
        }`,
    });
  }

  /** "amount" goes from 0, standing still, to 1, with nitro. */
  show(amount: number, timeMs: number): void {
    this.uniforms['speed'].value = amount;
    this.uniforms['time'].value = (timeMs / 1000) % 7;
  }
}
