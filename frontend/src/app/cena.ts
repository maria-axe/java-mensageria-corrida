import * as THREE from 'three';
import { carregarModelos, criarCarro, estacionar, Modelos, Veiculo } from './carro';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { Cenario, criarCenario } from './cenario';
import { sorteio, textura } from './formas';
import { LuzesProximas } from './luzes';
import { Efeitos } from './efeitos';
import { fotografar } from './vitrine';
import { GARAGEM } from './garagem';

export interface Medidas {
  largura: number; altura: number; larguraAsfalto: number;
  linha: { x: number; y: number }[];
}

export interface Foto {
  numero: number; x: number; y: number; angulo: number; velocidade: number;
  voltas: number; chegada: number; percorrido: number;
  desgaste: number; noBox: boolean; boxPedido: boolean;
  deslize: number; derrapando: boolean; nitro: number; nitroLigado: boolean; impacto: number;
}

export interface Estado {
  contagem: number; voltasDaProva: number; encerrada: boolean; carros: Foto[];
}

// cores de carro de verdade
export const CORES = [0x12b3a4, 0xb0101c, 0xe0a100, 0x1446c4, 0x5b1fa3, 0x8f97a1,
  0x1c8a40, 0xdf4f08, 0xe6e7ea, 0x7a1230, 0x2f7fd6];

/** O mundo em 3D. O plano (x, y) do Java vira o chão (x, z) daqui. */
export class Cena {
  private readonly cena = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(55, 1, 10, 14000);
  private readonly renderizador: THREE.WebGLRenderer;
  private readonly carros = new Map<number, Veiculo>();
  private readonly sol = new THREE.DirectionalLight(0x9db4e0, 0.7); // a lua
  private readonly direcaoDoSol = new THREE.Vector3(0.75, 0.6, 0.45).normalize();
  private readonly cenario: Cenario;
  private readonly luzesProximas: LuzesProximas;
  private readonly farol = new THREE.SpotLight(0xf2f6ff, 420, 620, 0.5, 0.7, 1.1);
  private readonly composicao: EffectComposer;
  private readonly brilho = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.3, 0.5, 1);
  private readonly efeitos = new Efeitos(this.cena);
  private modelos!: Modelos;
  private mostrarEstacionados!: (x: number, z: number) => void;
  private escolhido = 0;
  private nitidez = 1;
  private ritmo = 16;         // média do tempo entre quadros, em ms
  private lentos = 0;
  limite = 23;                // acima disso, em ms, o quadro é lento
  private antes = 0;
  private rumo?: number;      // para onde a câmera olha
  private abertura = 55;
  private distancia = 78;

  /** Carrega os carros antes de mostrar qualquer coisa. */
  static async criar(canvas: HTMLCanvasElement, medidas: Medidas): Promise<Cena> {
    const cena = new Cena(canvas, medidas);
    cena.modelos = await carregarModelos();
    cena.mostrarEstacionados = estacionar(cena.cena, cena.modelos, cena.cenario.vagas);
    return cena;
  }

  /**
   * Pede todos os shaders de uma vez, e a placa de vídeo os compila ao mesmo tempo.
   * Sem isto, o primeiro quadro pediria um por um, com a tela travada.
   */
  async preparar(): Promise<void> {
    this.renderizador.setRenderTarget(this.composicao.renderTarget1); // o mesmo destino do jogo
    const pronto = this.renderizador.compileAsync(this.cena, this.camera);
    this.renderizador.setRenderTarget(null);
    await pronto;

    // o primeiro desenho dá trabalho para a placa de vídeo; enquanto ela o faz,
    // o processador monta as latarias, e trocar de carro no menu fica instantâneo
    this.posicionarVitrine(0);
    this.renderizador.setRenderTarget(this.composicao.renderTarget1);
    this.renderizador.render(this.cena, this.camera);
    this.renderizador.setRenderTarget(null);
    this.renderizador.getContext().flush();
    for (const projeto of GARAGEM) {
      for (const meu of [true, false]) criarCarro(this.modelos, projeto.cor, meu, projeto);
    }
  }

  fotografarCarros(): Promise<Blob[]> {
    return fotografar(this.modelos);
  }

  private constructor(canvas: HTMLCanvasElement, private readonly medidas: Medidas) {
    this.renderizador = new THREE.WebGLRenderer({ canvas });
    this.renderizador.debug.checkShaderErrors = false; // conferir cada um trava a tela; ligue se mexer em shader
    this.renderizador.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderizador.toneMappingExposure = 1.05;
    this.renderizador.shadowMap.enabled = true;
    this.renderizador.shadowMap.type = THREE.PCFShadowMap;

    this.sol.castShadow = true;
    this.sol.shadow.mapSize.set(2048, 2048);
    this.sol.shadow.bias = -0.0004;
    this.sol.shadow.normalBias = 0.3;
    const area = this.sol.shadow.camera;
    area.left = area.bottom = -420;
    area.right = area.top = 420;
    area.far = 2200;
    this.cena.add(this.sol, this.sol.target);
    this.cenario = criarCenario(this.cena, medidas);
    this.luzesProximas = new LuzesProximas(this.cena, this.cenario.postes);
    this.criarCeu();
    // o clarão que sobe da cidade
    this.cena.add(new THREE.HemisphereLight(0x5b6c9c, 0xff9c55, 0.55), this.farol, this.farol.target);

    // a imagem passa por um filtro que faz as luzes fortes brilharem em volta
    const tela = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
    this.composicao = new EffectComposer(this.renderizador, tela);
    this.composicao.addPass(new RenderPass(this.cena, this.camera));
    this.composicao.addPass(this.brilho);
    this.composicao.addPass(new OutputPass());
  }

  /** Céu desenhado: azul profundo, estrelas, lua e o clarão da cidade no horizonte. */
  private criarCeu(): void {
    const ceu = textura(4096, 2048, (c) => {
      const degrade = c.createLinearGradient(0, 0, 0, 1024);
      [[0, '#02040b'], [0.5, '#050b1d'], [0.8, '#0d1a38'], [0.93, '#24294a'], [1, '#4a3a4a']]
        .forEach(([t, cor]) => degrade.addColorStop(t as number, cor as string));
      c.fillStyle = degrade;
      c.fillRect(0, 0, 4096, 1024);
      c.fillStyle = '#0b1122';
      c.fillRect(0, 1024, 4096, 1024);
      for (let i = 0; i < 1500; i++) {
        const y = sorteio(i + 0.2) * 900;
        c.fillStyle = `rgba(225,232,255,${sorteio(i + 0.6) ** 3 * (1 - y / 1000)})`;
        c.beginPath();
        c.arc(sorteio(i) * 4096, y, 0.6 + sorteio(i + 0.4) * 1.1, 0, Math.PI * 2);
        c.fill();
      }
      const lx = 2048 + 4096 * 0.075, ly = 1024 - 2048 * 0.115; // sobre o mar, à direita da reta
      const halo = c.createRadialGradient(lx, ly, 10, lx, ly, 190);
      halo.addColorStop(0, 'rgba(190,208,255,.5)');
      halo.addColorStop(0.25, 'rgba(120,145,210,.16)');
      halo.addColorStop(1, 'rgba(90,110,180,0)');
      c.fillStyle = halo;
      c.fillRect(lx - 190, ly - 190, 380, 380);
      c.fillStyle = '#f6f3e6';
      c.beginPath();
      c.arc(lx, ly, 19, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = 'rgba(150,150,150,.35)'; // manchas
      for (const [x, y, r] of [[-6, -5, 5], [5, 2, 4], [-3, 7, 3.5]]) {
        c.beginPath();
        c.arc(lx + x, ly + y, r, 0, Math.PI * 2);
        c.fill();
      }
    });
    ceu.generateMipmaps = false; // o céu é sempre visto de perto: cópias menores só atrasariam a carga
    ceu.minFilter = THREE.LinearFilter;
    ceu.mapping = THREE.EquirectangularReflectionMapping;
    this.cena.background = ceu;
    this.cena.fog = new THREE.Fog(0x10172b, 900, 9000);

    // o reflexo dos carros vem de luzes de rua, montadas em uma cena à parte
    const rua = new THREE.Scene();
    rua.background = new THREE.Color(0x0a0f1e);
    const luz = (cor: number, forca: number, x: number, y: number, z: number, l: number, a: number, f: number) => {
      const mat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
      mat.color.setHex(cor).multiplyScalar(forca);
      const malha = new THREE.Mesh(new THREE.BoxGeometry(l, a, f), mat);
      malha.position.set(x, y, z);
      rua.add(malha);
    };
    for (let i = -3; i <= 3; i++) {
      luz(0xffb765, 26, i * 9, 12, 7, 3, 0.4, 1); // fileiras de postes
      luz(0xffe2bd, 22, i * 9 + 4, 12, -7, 3, 0.4, 1);
      for (const z of [-20, 20]) luz(i % 2 ? 0xffc890 : 0x9fc0ff, 1.3, i * 9, 5, z, 6, 9, 1); // prédios
    }
    const gerador = new THREE.PMREMGenerator(this.renderizador);
    this.cena.environment = gerador.fromScene(rua, 0.015).texture;
    this.cena.environmentIntensity = 0.5;
    gerador.dispose();
  }

  // as sombras só são calculadas perto de onde a câmera olha
  private iluminar(x: number, z: number): void {
    this.sol.target.position.set(x, 0, z);
    this.sol.position.set(x, 0, z).addScaledVector(this.direcaoDoSol, 1000);
  }

  desenhar(estado: Estado, agoraMs: number): void {
    this.aliviar(agoraMs - this.antes);
    const segundos = Math.min(agoraMs - this.antes, 50) / 1000;
    this.antes = agoraMs;
    const passos = segundos / 0.016;
    for (const foto of estado.carros) {
      let carro = this.carros.get(foto.numero);
      if (!carro) {
        carro = criarCarro(this.modelos, CORES[foto.numero % CORES.length], foto.numero === 0,
          GARAGEM[foto.numero === 0 ? this.escolhido : foto.numero % GARAGEM.length]);
        this.carros.set(foto.numero, carro);
        this.cena.add(carro.grupo);
      }
      carro.grupo.visible = true;
      const x = foto.x - this.medidas.largura / 2, z = foto.y - this.medidas.altura / 2;
      carro.mover(x, z, foto, passos);
      this.soltarEfeitos(foto, x, z);
    }
    this.efeitos.animar(segundos);

    const eu = estado.carros.find((foto) => foto.numero === 0);
    if (!eu) return;
    this.seguir(eu, passos);
    this.brilho.strength = 0.24;
    this.cenario.animar(agoraMs);
    this.composicao.render();
  }

  /** Computador não dá conta? Diminui a nitidez aos poucos, em vez de engasgar. */
  private aliviar(intervalo: number): void {
    if (intervalo > 200) return; // a aba estava escondida
    this.ritmo += (intervalo - this.ritmo) * 0.05;
    this.lentos = this.ritmo > this.limite ? this.lentos + 1 : 0;
    if (this.lentos < 60 || this.nitidez <= 0.6) return;
    this.lentos = 0;
    this.nitidez = Math.max(0.6, this.nitidez * 0.85);
    const tamanho = this.renderizador.getSize(new THREE.Vector2());
    this.renderizador.setPixelRatio(this.nitidez);
    this.redimensionar(tamanho.x, tamanho.y);
  }

  /** Gráficos leves: sem a sombra da lua (fica a mancha embaixo do carro) e com menos nitidez. */
  ajustar(leve: boolean): void {
    this.sol.castShadow = !leve;
    this.nitidez = Math.min(window.devicePixelRatio, 1.25) * (leve ? 0.75 : 1);
    this.lentos = 0;
    this.ritmo = 16;
    this.renderizador.setPixelRatio(this.nitidez);
  }

  /** Volta para a vitrine: some com os robôs e limpa a rua. */
  reiniciar(): void {
    this.carros.forEach((carro, numero) => (carro.grupo.visible = numero === 0));
    this.efeitos.limpar();
    this.rumo = undefined;
    this.escolher(this.escolhido);
  }

  private soltarEfeitos(foto: Foto, x: number, z: number): void {
    const c = Math.cos(foto.angulo), s = Math.sin(foto.angulo);
    if (Math.abs(foto.deslize) > 0.14 && foto.velocidade > 2.5) {
      for (const lado of [-7.8, 7.8]) { // as duas rodas de trás
        const rx = x - c * 10.5 - s * lado, rz = z - s * 10.5 + c * lado;
        this.efeitos.marcar(`${foto.numero}:${lado}`, rx, rz);
        if (Math.random() < 0.7) this.efeitos.soltarFumaca(rx, rz);
      }
    }
    if (foto.impacto > 0.35) for (let i = 0; i < 3; i++) this.efeitos.soltarFaisca(x + c * 12, z + s * 12);
  }

  // A câmera olha para onde o carro vai, não para onde aponta: na derrapagem ele
  // aparece de lado. Com velocidade ela se afasta e abre, e o nitro abre mais.
  private seguir(eu: Foto, passos: number): void {
    const x = eu.x - this.medidas.largura / 2, z = eu.y - this.medidas.altura / 2;
    const suave = (quanto: number) => 1 - Math.pow(1 - quanto, passos);
    const alvo = eu.angulo + eu.deslize * 0.8;
    this.rumo ??= alvo;
    this.rumo += Math.atan2(Math.sin(alvo - this.rumo), Math.cos(alvo - this.rumo)) * suave(0.13);
    const rapidez = Math.min(Math.abs(eu.velocidade) / 9, 1.33);
    this.abertura += (54 + 14 * rapidez * rapidez + (eu.nitroLigado ? 9 : 0) - this.abertura) * suave(0.06);
    this.distancia += (66 + 8 * rapidez + (eu.nitroLigado ? 8 : 0) - this.distancia) * suave(0.06);
    if (Math.abs(this.camera.fov - this.abertura) > 0.01) {
      this.camera.fov = this.abertura;
      this.camera.updateProjectionMatrix();
    }
    const tremor = Math.max(0, rapidez - 0.85) * 0.5 + (eu.nitroLigado ? 0.25 : 0) + eu.impacto * 2.5;
    const sacudir = () => (Math.random() - 0.5) * tremor;
    const fx = Math.cos(this.rumo), fz = Math.sin(this.rumo);
    this.camera.position.set(x - fx * this.distancia + sacudir(), 23 - 3 * rapidez + sacudir(),
      z - fz * this.distancia + sacudir());
    this.camera.lookAt(x + fx * 60, 9, z + fz * 60);
    this.mostrarEstacionados(x + fx * 700, z + fz * 700);
    this.iluminar(x + fx * 200, z + fz * 200);
    this.luzesProximas.seguir(x + fx * 60, z + fz * 60);
    const c = Math.cos(eu.angulo), s = Math.sin(eu.angulo);
    this.farol.position.set(x + c * 14, 9, z + s * 14);
    this.farol.target.position.set(x + c * 220, -6, z + s * 220);
  }

  /** Troca o carro da vitrine, que é também o que você vai dirigir. */
  escolher(qual: number): void {
    this.escolhido = qual;
    const antigo = this.carros.get(0);
    if (antigo) this.cena.remove(antigo.grupo);
    this.carros.set(0, criarCarro(this.modelos, GARAGEM[qual].cor, true, GARAGEM[qual]));
    this.cena.add(this.carros.get(0)!.grupo);
  }

  /** Tela inicial: a câmera passeia em volta do carro, na avenida da praia. */
  mostrarCarro(tempoMs: number): void {
    this.posicionarVitrine(tempoMs);
    this.brilho.strength = 0.12; // de perto, o clarão esconderia o carro
    this.cenario.animar(tempoMs);
    this.composicao.render();
  }

  private posicionarVitrine(tempoMs: number): void {
    const x = -760, z = this.medidas.linha[0].y - this.medidas.altura / 2;
    const carro = this.carros.get(0);
    if (!carro) return;
    carro.grupo.position.set(x, 0, z);
    const frente = 2; // de três quartos para a câmera
    carro.grupo.rotation.y = -frente;
    const giro = 2.75 + Math.sin(tempoMs / 6000) * 0.35;
    this.camera.fov = 50;
    this.camera.updateProjectionMatrix();
    this.camera.position.set(x + Math.cos(giro) * 53, 13, z + Math.sin(giro) * 53);
    // olhar para baixo do carro o deixa acima da faixa de escolha
    const lado = this.camera.aspect > 1.2 ? 9 : 0; // a ficha ocupa a direita
    this.camera.lookAt(x + Math.sin(giro) * lado, 1.5, z - Math.cos(giro) * lado);
    this.mostrarEstacionados(x, z);
    this.iluminar(x, z);
    this.luzesProximas.iluminarVitrine(x, z, this.camera.position);
    this.farol.position.set(x + Math.cos(frente) * 14, 9, z + Math.sin(frente) * 14);
    this.farol.target.position.set(x + Math.cos(frente) * 220, -6, z + Math.sin(frente) * 220);
  }

  redimensionar(largura: number, altura: number): void {
    this.renderizador.setSize(largura, altura, false);
    this.composicao.setPixelRatio(this.renderizador.getPixelRatio());
    this.composicao.setSize(largura, altura);
    this.camera.aspect = largura / altura;
    this.camera.updateProjectionMatrix();
  }

  destruir(): void {
    this.renderizador.dispose();
  }
}
