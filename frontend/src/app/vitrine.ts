import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Modelos, criarCarro } from './carro';
import { GARAGEM } from './garagem';

/** Um pequeno estúdio: fotografa cada carro 3D uma vez, para a lista de escolha. */
export function fotografar(modelos: Modelos): string[] {
  const maquina = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  maquina.setSize(360, 150, false);
  maquina.toneMapping = THREE.ACESFilmicToneMapping;
  maquina.toneMappingExposure = 1.25;
  const estudio = new THREE.Scene(), gerador = new THREE.PMREMGenerator(maquina);
  estudio.environment = gerador.fromScene(new RoomEnvironment()).texture;
  const luz = new THREE.DirectionalLight(0xffffff, 2.5);
  luz.position.set(3, 8, 6);
  estudio.add(luz);
  const camera = new THREE.PerspectiveCamera(9.2, 360 / 150, 1, 400);
  camera.position.set(66, 24, 86);
  camera.lookAt(0, 4.9, 0);

  const fotos = GARAGEM.map((projeto) => {
    const { grupo } = criarCarro(modelos, projeto.cor, false, projeto);
    grupo.traverse((o) => { // sem os clarões e sombras do chão
      if (o instanceof THREE.Sprite || (o instanceof THREE.Mesh && o.material instanceof THREE.MeshBasicMaterial)) o.visible = false;
    });
    estudio.add(grupo);
    maquina.render(estudio, camera);
    estudio.remove(grupo);
    return maquina.domElement.toDataURL('image/webp', 0.9);
  });
  gerador.dispose();
  maquina.dispose();
  maquina.forceContextLoss(); // devolve a memória da placa de vídeo
  return fotos;
}
