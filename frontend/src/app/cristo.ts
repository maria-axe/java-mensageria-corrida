import * as THREE from 'three';

/** A estátua no alto do morro, modelada em código e iluminada por refletores. Olha para -x. */
export function criarCristo(altura: number): THREE.Group {
  const grupo = new THREE.Group();
  const pedra = new THREE.MeshStandardMaterial({
    color: 0xd9d6c8, roughness: 0.9, emissive: 0xcfdcf2, emissiveIntensity: 0.62, fog: false });
  // sombreado pintado nos vértices: dobras do manto e luz que vem de baixo
  pedra.onBeforeCompile = (programa) => {
    programa.fragmentShader = programa.fragmentShader.replace('#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\n totalEmissiveRadiance *= 0.12 + 1.0 * pow(max(dot(normal, normalize(vec3(-0.75, -0.35, 0.7))), 0.0), 1.7);');
  };
  const por = (forma: THREE.BufferGeometry, x: number, y: number, z: number) => {
    const malha = new THREE.Mesh(forma, pedra);
    malha.position.set(x, y, z);
    grupo.add(malha);
    return malha;
  };

  // manto: um corpo de revolução achatado, com dobras verticais
  const perfil = [[0, 0], [4.1, 0], [3.9, 1], [3.3, 5], [3.0, 10], [2.9, 15], [3.1, 19], [3.4, 22], [3.0, 23.6],
    [1.5, 24.6], [1.05, 25.2], [0, 25.4]].map(([r, y]) => new THREE.Vector2(r, y));
  const manto = new THREE.LatheGeometry(new THREE.SplineCurve(perfil).getPoints(70), 72);
  const p = manto.attributes['position'];
  for (let i = 0; i < p.count; i++) {
    const volta = Math.atan2(p.getZ(i), p.getX(i)), y = p.getY(i);
    const dobra = 1 + 0.055 * Math.sin(volta * 13 + y * 0.12) * Math.max(0, 1 - y / 23);
    p.setXYZ(i, p.getX(i) * dobra * 0.72, y, p.getZ(i) * dobra);
  }
  manto.computeVertexNormals();
  por(manto, 0, 0, 0);

  // braços abertos, com a manga caindo embaixo
  for (const lado of [-1, 1]) {
    const manga = new THREE.Shape();
    manga.moveTo(0, 23.6);
    manga.lineTo(11.6, 22.7);
    manga.lineTo(11.7, 20.7);
    manga.quadraticCurveTo(7, 19.2, 3, 16.2);
    manga.lineTo(0, 15);
    const braco = new THREE.ExtrudeGeometry(manga, {
      depth: 1.5, bevelSize: 0.45, bevelThickness: 0.5, bevelSegments: 4, curveSegments: 12 });
    braco.translate(0, 0, -0.75);
    const malha = por(braco, 0, 0, 0);
    malha.rotation.y = lado * -Math.PI / 2;
    const mao = por(new THREE.CapsuleGeometry(0.5, 2, 4, 10), 0, 21.7, lado * 13.4);
    mao.rotation.x = Math.PI / 2;
    mao.scale.set(1.2, 1, 0.7);
  }

  const cabeca = por(new THREE.SphereGeometry(1.55, 28, 22), -0.35, 27.1, 0);
  cabeca.scale.set(1, 1.3, 0.9);
  cabeca.rotation.z = 0.16; // levemente inclinada para baixo
  const cabelo = por(new THREE.CapsuleGeometry(1.6, 1.9, 6, 20), 0.35, 26.3, 0);
  cabelo.scale.set(0.85, 1, 1.12);
  const barba = por(new THREE.ConeGeometry(0.85, 1.7, 14), -1.15, 25.4, 0);
  barba.rotation.x = Math.PI;

  por(new THREE.BoxGeometry(7.5, 8, 8.5), 0, -4, 0); // pedestal
  grupo.scale.setScalar(altura / 30);
  return grupo;
}
