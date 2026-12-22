import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Modelos, criarCarro } from './carro';
import { GARAGEM } from './garagem';

/** Um pequeno estúdio: fotografa cada carro 3D uma vez, para a lista de escolha. */
export async function fotografar(modelos: Modelos): Promise<Blob[]> {
  const maquina = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  maquina.debug.checkShaderErrors = false;
  maquina.setSize(640, 267, false);
  maquina.toneMapping = THREE.ACESFilmicToneMapping;
  maquina.toneMappingExposure = 0.95;
  const estudio = new THREE.Scene(), gerador = new THREE.PMREMGenerator(maquina);
  estudio.environment = gerador.fromScene(new RoomEnvironment()).texture;
  const luz = new THREE.DirectionalLight(0xffffff, 2.5);
  luz.position.set(3, 8, 6);
  estudio.add(luz);
  const camera = new THREE.PerspectiveCamera(9.2, 360 / 150, 1, 400);
  camera.position.set(66, 24, 86);
  camera.lookAt(0, 4.9, 0);

  const carros = GARAGEM.map((projeto) => {
    const { grupo } = criarCarro(modelos, projeto.cor, false, projeto);
    grupo.traverse((o) => { // sem os clarões e sombras do chão
      if (o instanceof THREE.Sprite || (o instanceof THREE.Mesh && o.material instanceof THREE.MeshBasicMaterial)) o.visible = false;
    });
    estudio.add(grupo);
    return grupo;
  });
  await maquina.compileAsync(estudio, camera);

  const fotos: Blob[] = [];
  for (const carro of carros) {
    for (const outro of carros) outro.visible = outro === carro;
    maquina.render(estudio, camera);
    const foto = await new Promise<Blob | null>((pronta) => maquina.domElement.toBlob(pronta, 'image/webp', 0.9));
    if (foto) fotos.push(foto);
  }
  gerador.dispose();
  maquina.dispose();
  maquina.forceContextLoss(); // devolve a memória da placa de vídeo
  return fotos;
}
