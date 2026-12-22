import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Models, createCar } from './car';
import { GARAGE } from './garage';

/** A small studio: photographs each 3D car once, for the selection list. */
export async function photograph(models: Models): Promise<Blob[]> {
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  renderer.debug.checkShaderErrors = false;
  renderer.setSize(640, 267, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.95;
  const studio = new THREE.Scene(), generator = new THREE.PMREMGenerator(renderer);
  studio.environment = generator.fromScene(new RoomEnvironment()).texture;
  const lamp = new THREE.DirectionalLight(0xffffff, 2.5);
  lamp.position.set(3, 8, 6);
  studio.add(lamp);
  const camera = new THREE.PerspectiveCamera(9.2, 360 / 150, 1, 400);
  camera.position.set(66, 24, 86);
  camera.lookAt(0, 4.9, 0);

  const cars = GARAGE.map((design) => {
    const { group } = createCar(models, design.color, false, design);
    group.traverse((o) => { // without the glows and ground shadows
      if (o instanceof THREE.Sprite || (o instanceof THREE.Mesh && o.material instanceof THREE.MeshBasicMaterial)) o.visible = false;
    });
    studio.add(group);
    return group;
  });
  await renderer.compileAsync(studio, camera);

  const photos: Blob[] = [];
  for (const car of cars) {
    for (const other of cars) other.visible = other === car;
    renderer.render(studio, camera);
    const photo = await new Promise<Blob | null>((resolve) => renderer.domElement.toBlob(resolve, 'image/webp', 0.9));
    if (photo) photos.push(photo);
  }
  generator.dispose();
  renderer.dispose();
  renderer.forceContextLoss(); // gives the graphics card memory back
  return photos;
}
