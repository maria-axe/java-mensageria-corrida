import * as THREE from 'three';

type Point = [number, number, number];

/** A closed skin over a grid of points: "at" receives two numbers from 0 to 1. */
function skin(columns: number, rows: number, at: (u: number, v: number) => Point): THREE.BufferGeometry {
  const p: number[] = [], index: number[] = [];
  for (let j = 0; j <= rows; j++) for (let i = 0; i < columns; i++) p.push(...at(i / columns, j / rows));
  for (let j = 0; j < rows; j++) for (let i = 0; i < columns; i++) {
    const a = j * columns + i, b = j * columns + (i + 1) % columns;
    index.push(a, a + columns, b, b, a + columns, b + columns);
  }
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  shape.setIndex(index);
  shape.computeVertexNormals();
  return shape;
}

const bump = (x: number, center: number, width: number) => Math.exp(-(((x - center) / width) ** 2));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
/** Cloth: sharp valleys and round ridges. */
const pleat = (x: number) => Math.abs(Math.sin(x)) ** 0.7 - 0.6;

/** The statue on top of the hill, modelled in code and lit by floodlights on the ground. Faces -x. */
export function createStatue(height: number): THREE.Group {
  const group = new THREE.Group();
  const stone = new THREE.MeshStandardMaterial({ color: 0xcfccc0, roughness: 0.95, fog: false, side: THREE.DoubleSide });
  stone.onBeforeCompile = (program) => {
    program.vertexShader = 'varying vec3 vStone;\nvarying vec3 vSpot;\n' + program.vertexShader.replace('#include <project_vertex>',
      '#include <project_vertex>\nvStone = mat3(modelMatrix) * objectNormal;\nvSpot = position;');
    program.fragmentShader = 'varying vec3 vStone;\nvarying vec3 vSpot;\n' + program.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      vec3 n = normalize(vStone) * (gl_FrontFacing ? 1.0 : -1.0);
      float left = max(0.0, dot(n, normalize(vec3(-0.8, -0.32, 0.55)))), right = max(0.0, dot(n, normalize(vec3(-0.55, -0.5, -0.75))));
      float front = max(0.0, dot(n, normalize(vec3(-1.0, -0.1, 0.0))));
      vec3 flood = vec3(0.92, 0.97, 1.0) * left * left * left * 0.5 + vec3(1.0, 0.86, 0.68) * right * right * right * 0.3 + vec3(0.9, 0.95, 1.0) * front * front * 0.05;
      float under = 1.0 - 0.45 * smoothstep(5.0, 2.6, abs(vSpot.z)) * smoothstep(17.0, 20.5, vSpot.y) * smoothstep(23.0, 21.0, vSpot.y); // the arms make shade
      float joints = 0.94 + 0.06 * smoothstep(0.03, 0.09, abs(fract(vSpot.y * 0.8) - 0.5)); // poured in rings
      totalEmissiveRadiance += flood * under * joints * vec3(0.86, 0.85, 0.8) + vec3(0.012, 0.015, 0.024);`);
  };
  const put = (shape: THREE.BufferGeometry, x = 0, y = 0, z = 0) => {
    const mesh = new THREE.Mesh(shape, stone);
    mesh.position.set(x, y, z);
    group.add(mesh);
    return mesh;
  };

  // robe: narrow, falling straight, with deep pleats, and a mantle crossing the chest
  const outline = new THREE.SplineCurve([[3.7, 0], [3.35, 1.2], [3.05, 5], [2.85, 10], [2.75, 14.5], [2.95, 18.5], [3.2, 21.5], [3.0, 23], [2.0, 24.1], [1.15, 24.8], [0.9, 25.4]]
    .map(([r, y]) => new THREE.Vector2(r, y)));
  put(skin(260, 130, (u, v) => {
    const a = u * Math.PI * 2, { x: r, y } = outline.getPoint(v), low = Math.max(0, 1 - y / 21);
    const front = Math.max(0, -Math.cos(a));
    let fold = pleat(a * 9 + Math.sin(y * 0.22) * 0.5) * 0.3 * low ** 0.6 + Math.sin(a * 31 + y * 0.4) * 0.035 * low;
    fold += pleat(y * 1.15 + Math.sin(a) * 4.2) * 0.17 * front * bump(y, 17.5, 4.5); // the mantle, slanted
    fold += 0.28 * front * bump(y - Math.sin(a) * 2.6, 12.6, 0.5) + 0.12 * bump(y, 14.6, 0.35); // its hem, and the belt
    return [Math.cos(a) * (r + fold) * 0.74, y, Math.sin(a) * (r + fold)];
  }));
  put(new THREE.SphereGeometry(0.8, 16, 10).scale(1.7, 0.5, 0.75), -2.8, 0.25, -0.95); // feet
  put(new THREE.SphereGeometry(0.8, 16, 10).scale(1.7, 0.5, 0.75), -2.8, 0.25, 0.95);

  for (const side of [-1, 1]) {
    // sleeve: wide, hanging from the arm, with the cloth pulled towards the shoulder
    put(skin(72, 90, (u, v) => {
      const a = u * Math.PI * 2, s = v, up = mix(23.7, 22.75, s) - 0.5 * bump(s, 0.5, 0.3);
      const down = mix(15.2, 20.35, 1 - (1 - s) ** 2.1), half = (up - down) / 2, thick = mix(1.95, 0.78, s ** 0.7);
      const hang = (1 - Math.cos(a)) / 2; // 0 above the arm, 1 at the lower edge
      const fold = pleat(s * 15 - hang * 2.6) * 0.34 * hang * (1 - s * 0.45) + Math.sin(s * 47 + hang * 5) * 0.03;
      return [Math.sin(a) * (thick * (1 - 0.55 * hang) + fold), (up + down) / 2 + Math.cos(a) * half, side * mix(1.2, 12.1, s)];
    }));
    // hand: open palm, four fingers and the thumb
    const wrist = put(new THREE.CapsuleGeometry(0.46, 1.1, 4, 12).rotateX(Math.PI / 2), 0, 21.65, side * 12.3);
    wrist.scale.set(0.85, 1, 1);
    put(new THREE.SphereGeometry(0.72, 16, 12).scale(0.42, 0.9, 1.05), -0.05, 21.62, side * 13.3);
    for (let f = 0; f < 4; f++) {
      const long = [0.95, 1.18, 1.1, 0.82][f];
      put(new THREE.CapsuleGeometry(0.145, long, 3, 8).rotateX(Math.PI / 2 + side * (f - 1.5) * 0.05), -0.05, 22.1 - f * 0.31, side * (13.85 + long / 2));
    }
    put(new THREE.CapsuleGeometry(0.16, 0.65, 3, 8).rotateX(side * 0.75), -0.2, 22.35, side * 13.35);
  }

  // head, looking a little down: brow, eye sockets, nose, cheeks and beard pushed out of a sphere
  const head = new THREE.Group();
  const face = (shape: THREE.BufferGeometry) => { const mesh = new THREE.Mesh(shape, stone); head.add(mesh); return mesh; };
  face(skin(96, 72, (u, v) => {
    const a = u * Math.PI * 2, b = (v - 0.5) * Math.PI, y = Math.sin(b) * 1.75, z = Math.cos(b) * Math.sin(a) * 1.18;
    const front = Math.max(0, -Math.cos(a) * Math.cos(b)) ** 1.5, m = Math.abs(z);
    let out = 0.34 * bump(z, 0, 0.17) * (bump(y, -0.12, 0.34) + 0.6 * bump(y, 0.25, 0.3)); // nose
    out += 0.12 * bump(y, 0.52, 0.13) * bump(m, 0.42, 0.4) - 0.2 * bump(y, 0.27, 0.16) * bump(m, 0.46, 0.22);
    out += 0.1 * bump(y, -0.12, 0.25) * bump(m, 0.62, 0.25) - 0.08 * bump(y, -0.62, 0.05) * bump(z, 0, 0.3);
    out += 0.34 * bump(y, -1.25, 0.48) * bump(m, 0, 0.62) + 0.05 * Math.sin(z * 22 + y * 5) * bump(y, -1.2, 0.4); // beard
    return [-(Math.cos(b) * -Math.cos(a) * -1.22) * -1 - out * front, y, z];
  }));
  face(skin(120, 60, (u, v) => { // long hair, open in front
    const a = mix(-2.1, 2.1, u < 0.5 ? u * 2 : 2 - u * 2), inner = u >= 0.5, y = mix(-2.9, 1.95, v);
    const r = (inner ? 1.18 : 1.52 + 0.06 * Math.sin(a * 17 + y * 2.2)) * Math.sqrt(Math.max(0.0004, 1 - Math.max(0, y / 1.96) ** 2)) + (inner ? 0 : 0.28 * Math.max(0, -y / 2.9));
    return [Math.cos(a) * r + 0.12, y, Math.sin(a) * r];
  }));
  head.position.set(-0.35, 27, 0);
  head.rotation.z = 0.17;
  group.add(head);
  put(new THREE.CylinderGeometry(0.95, 1.3, 2, 20), 0, 25.2, 0); // neck

  // pedestal in steps
  for (const [w, h, y] of [[8, 1, -0.5], [6.8, 6.4, -4.2], [7.6, 0.8, -7.8], [8.4, 5, -10.6]]) put(new THREE.BoxGeometry(w, h, w * 1.08), 0, y, 0);
  group.scale.setScalar(height / 30);
  return group;
}
