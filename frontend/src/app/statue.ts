import * as THREE from 'three';

/** The statue on top of the hill, modelled in code and lit by floodlights. Faces -x. */
export function createStatue(height: number): THREE.Group {
  const group = new THREE.Group();
  const stone = new THREE.MeshStandardMaterial({
    color: 0xd9d6c8, roughness: 0.9, emissive: 0xcfdcf2, emissiveIntensity: 0.62, fog: false });
  // shading painted on the vertices: robe folds and light coming from below
  stone.onBeforeCompile = (program) => {
    program.fragmentShader = program.fragmentShader.replace('#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\n totalEmissiveRadiance *= 0.12 + 1.0 * pow(max(dot(normal, normalize(vec3(-0.75, -0.35, 0.7))), 0.0), 1.7);');
  };
  const put = (shape: THREE.BufferGeometry, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(shape, stone);
    mesh.position.set(x, y, z);
    group.add(mesh);
    return mesh;
  };

  // robe: a flattened solid of revolution, with vertical folds
  const profile = [[0, 0], [4.1, 0], [3.9, 1], [3.3, 5], [3.0, 10], [2.9, 15], [3.1, 19], [3.4, 22], [3.0, 23.6],
    [1.5, 24.6], [1.05, 25.2], [0, 25.4]].map(([r, y]) => new THREE.Vector2(r, y));
  const robe = new THREE.LatheGeometry(new THREE.SplineCurve(profile).getPoints(70), 72);
  const p = robe.attributes['position'];
  for (let i = 0; i < p.count; i++) {
    const around = Math.atan2(p.getZ(i), p.getX(i)), y = p.getY(i);
    const fold = 1 + 0.055 * Math.sin(around * 13 + y * 0.12) * Math.max(0, 1 - y / 23);
    p.setXYZ(i, p.getX(i) * fold * 0.72, y, p.getZ(i) * fold);
  }
  robe.computeVertexNormals();
  put(robe, 0, 0, 0);

  // open arms, with the sleeve hanging below
  for (const side of [-1, 1]) {
    const sleeve = new THREE.Shape();
    sleeve.moveTo(0, 23.6);
    sleeve.lineTo(11.6, 22.7);
    sleeve.lineTo(11.7, 20.7);
    sleeve.quadraticCurveTo(7, 19.2, 3, 16.2);
    sleeve.lineTo(0, 15);
    const arm = new THREE.ExtrudeGeometry(sleeve, {
      depth: 1.5, bevelSize: 0.45, bevelThickness: 0.5, bevelSegments: 4, curveSegments: 12 });
    arm.translate(0, 0, -0.75);
    const mesh = put(arm, 0, 0, 0);
    mesh.rotation.y = side * -Math.PI / 2;
    const hand = put(new THREE.CapsuleGeometry(0.5, 2, 4, 10), 0, 21.7, side * 13.4);
    hand.rotation.x = Math.PI / 2;
    hand.scale.set(1.2, 1, 0.7);
  }

  const head = put(new THREE.SphereGeometry(1.55, 28, 22), -0.35, 27.1, 0);
  head.scale.set(1, 1.3, 0.9);
  head.rotation.z = 0.16; // slightly tilted down
  const hair = put(new THREE.CapsuleGeometry(1.6, 1.9, 6, 20), 0.35, 26.3, 0);
  hair.scale.set(0.85, 1, 1.12);
  const beard = put(new THREE.ConeGeometry(0.85, 1.7, 14), -1.15, 25.4, 0);
  beard.rotation.x = Math.PI;

  put(new THREE.BoxGeometry(7.5, 8, 8.5), 0, -4, 0); // pedestal
  group.scale.setScalar(height / 30);
  return group;
}
