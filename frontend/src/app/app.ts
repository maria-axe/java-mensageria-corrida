import { Component, ElementRef, OnDestroy, afterNextRender, computed, signal, viewChild } from '@angular/core';
import { CORES, Cena, Estado, Medidas } from './cena';
import { GARAGEM } from './garagem';
import { ARCOS, MARCAS, TRACOS, digitos } from './painel';
import { Reproducao } from './reproducao';

const SOLTOS = { acelerar: false, frear: false, esquerda: false, direita: false,
  freioDeMao: false, nitro: false, box: false };
const TROCAS = [0, 45, 90, 135, 185, 235]; // a velocidade em que entra cada marcha

const TECLAS: Record<string, keyof typeof SOLTOS> = {
  Space: 'freioDeMao', ShiftLeft: 'nitro', ShiftRight: 'nitro', KeyN: 'nitro',
  KeyB: 'box',
  ArrowUp: 'acelerar', KeyW: 'acelerar',
  ArrowDown: 'frear', KeyS: 'frear',
  ArrowLeft: 'esquerda', KeyA: 'esquerda',
  ArrowRight: 'direita', KeyD: 'direita',
};

const hex = (cor: number) => '#' + cor.toString(16).padStart(6, '0');

interface Colocado { numero: number; lugar: number; nome: string; cor: string; distancia: string }

interface Passo {
  numero: number; hora: number; ferramenta: string; assunto: string;
  titulo: string; explicacao: string;
}

@Component({
  selector: 'app-root',
  templateUrl: './app.html',
  styleUrl: './app.css',
  host: {
    '(window:keydown)': 'tecla($event, true)',
    '(window:keyup)': 'tecla($event, false)',
    '(window:blur)': 'soltarTudo()',
    '(window:resize)': 'redimensionar()',
  },
})
export class App implements OnDestroy {
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('tela');
  private readonly comandos = { ...SOLTOS };
  private cena?: Cena;
  private socket?: WebSocket;
  private readonly reproducao = new Reproducao();
  private ultimoQuadro = -Infinity;
  private quadro = 0;

  // signals: o Angular só atualiza o texto quando o valor muda
  readonly garagem = GARAGEM;
  readonly carro = signal(0);
  readonly largou = signal(false);
  readonly pronto = signal(false);
  readonly tracado = signal('');
  readonly cores = GARAGEM.map((p) => hex(p.cor));
  readonly miniaturas = signal<string[]>([]);
  readonly tracos = TRACOS;
  readonly visor = computed(() => digitos(this.velocidade()));
  readonly arcos = ARCOS;
  readonly marcas = MARCAS;
  readonly largada = signal({ x: 0, y: 0 });
  readonly giroDoMapa = signal('');
  readonly voltaAtual = signal(1);
  readonly voltasDaProva = signal(3);
  readonly tempo = signal('0:00.0');
  readonly rivais = signal<Colocado[]>([]);
  private comecou = 0;
  readonly noMapa = signal<{ numero: number; x: number; y: number; cor: string }[]>([]);
  readonly colocado = signal(0);
  readonly total = signal(0);
  private mensagens = 0;
  readonly pneu = signal(100);
  readonly avisoBox = signal('');
  readonly painelAberto = signal(false);
  readonly pausado = signal(false);
  readonly passos = signal<Passo[]>([]);
  private ultimoPasso = 0;
  private buscando = false;
  private readonly relogio = setInterval(() => void this.buscarPassos(), 500);
  readonly destaque = signal('');
  readonly podio = signal<Colocado[]>([]);
  readonly velocidade = signal(0);
  readonly marcha = signal('N');
  readonly rotacao = signal(0);
  readonly nitro = signal(0);
  readonly nitroLigado = signal(false);
  readonly derrapando = signal(false);
  readonly aviso = signal('Conectando...');

  constructor() {
    afterNextRender(() => void this.iniciar());
  }

  private async iniciar(): Promise<void> {
    try {
      const resposta = await fetch('/api/pista');
      if (!resposta.ok) throw new Error(String(resposta.status));
      const medidas: Medidas = await resposta.json();
      this.aviso.set('Carregando a pista...');
      this.cena = await Cena.criar(this.canvas().nativeElement, medidas);
      this.miniaturas.set(this.cena.miniaturas);
      this.cena.escolher(0);
      this.redimensionar();
      this.tracado.set(medidas.linha.map((p) => `${p.x},${p.y}`).join(' '));
      this.largada.set(medidas.linha[0]);
      this.pronto.set(true);
      this.aviso.set('');
      this.apresentar(0);
    } catch {
      this.aviso.set('Servidor fora do ar. Suba o back e recarregue a página.');
    }
  }

  /** Telas de 144 ou 165 Hz pedem quadros demais; pular alguns poupa a placa de vídeo. */
  private horaDeDesenhar(agoraMs: number, intervalo: number): boolean {
    if (agoraMs - this.ultimoQuadro < intervalo) return false;
    this.ultimoQuadro = agoraMs;
    return true;
  }

  private apresentar(tempo: number): void {
    if (this.horaDeDesenhar(tempo, 28)) this.cena?.mostrarCarro(tempo);
    this.quadro = requestAnimationFrame((t) => this.apresentar(t));
  }

  private corDe(numero: number): string {
    return numero === 0 ? this.cores[this.carro()] : hex(CORES[numero % CORES.length]);
  }

  /** A lista de colocados, com a distância até você em metros (8 unidades = 1 metro). */
  private colocados(estado: Estado): Colocado[] {
    const eu = estado.carros.find((f) => f.numero === 0)!;
    return estado.carros.map((f, i) => {
      const metros = Math.round((f.percorrido - eu.percorrido) / 8);
      return { numero: f.numero, lugar: i + 1, cor: this.corDe(f.numero),
        nome: f.numero === 0 ? 'Você' : `Robô ${f.numero}`,
        distancia: f.numero === 0 ? '' : `${metros > 0 ? '+' : ''}${metros} m` };
    });
  }

  /** Passa para o próximo carro (1) ou para o anterior (-1). */
  trocarCarro(passo: number): void {
    if (this.largou() || !this.pronto()) return;
    this.carro.update((c) => (c + passo + GARAGEM.length) % GARAGEM.length);
    this.cena?.escolher(this.carro());
  }

  /** A corrida (e a contagem) só começa quando a pessoa clica em Largar. */
  largar(): void {
    if (this.largou() || !this.pronto()) return;
    this.largou.set(true);
    cancelAnimationFrame(this.quadro);
    this.quadro = requestAnimationFrame((t) => this.desenhar(t));
    this.aviso.set('Conectando...');
    this.conectar();
  }

  private conectar(): void {
    this.socket = new WebSocket(`ws://${location.host}/ws/corrida`);
    this.socket.onopen = () => this.aviso.set('');
    this.socket.onclose = () => this.aviso.set('Conexão perdida. Recarregue a página.');
    this.socket.onmessage = (mensagem) => {
      const estado: Estado = JSON.parse(mensagem.data);
      this.reproducao.receber(estado);
      const indice = estado.carros.findIndex((foto) => foto.numero === 0);
      const eu = estado.carros[indice];
      const mudouDeLugar = this.colocado() !== indice + 1;
      this.colocado.set(indice + 1);
      this.total.set(estado.carros.length);
      if (this.mensagens % 2 === 0) { // o mapa gira com o carro, sempre com a frente para cima
        const graus = -90 - (eu.angulo * 180) / Math.PI;
        this.giroDoMapa.set(`rotate(${graus.toFixed(1)}) translate(${-eu.x.toFixed(0)} ${-eu.y.toFixed(0)})`);
        this.noMapa.set(estado.carros.filter((f) => f.numero !== 0)
          .map((f) => ({ numero: f.numero, x: Math.round(f.x), y: Math.round(f.y), cor: this.corDe(f.numero) })));
      }
      if (this.mensagens++ % 12 === 0 || mudouDeLugar) { // cinco linhas, sempre com você no meio delas
        const de = Math.max(0, Math.min(indice - 2, estado.carros.length - 5));
        this.rivais.set(this.colocados(estado).slice(de, de + 5));
      }
      this.voltasDaProva.set(estado.voltasDaProva);
      this.voltaAtual.set(Math.min(eu.voltas + 1, estado.voltasDaProva));
      if (estado.contagem === 0 && !estado.encerrada) {
        this.comecou ||= performance.now();
        const s = (performance.now() - this.comecou) / 1000;
        this.tempo.set(`${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`);
      }
      const kmh = Math.round(Math.abs(eu.velocidade) * 30);
      this.velocidade.set(kmh);
      const marcha = TROCAS.filter((v) => kmh >= v).length;
      this.marcha.set(eu.velocidade < -0.1 ? 'R' : kmh === 0 ? 'N' : String(marcha));
      const de = TROCAS[marcha - 1], ate = TROCAS[marcha] ?? 360;
      this.rotacao.set(kmh === 0 ? 8 : Math.round(25 + ((kmh - de) / (ate - de)) * 75));
      this.nitro.set(Math.round(eu.nitro * 100));
      this.nitroLigado.set(eu.nitroLigado);
      this.derrapando.set(eu.derrapando);
      this.pneu.set(Math.round((1 - eu.desgaste) * 100));
      this.avisoBox.set(eu.noBox ? 'No box: trocando pneus...'
        : eu.boxPedido ? 'Box chamado: pare ao fechar a volta' : '');
      if (estado.contagem > 0) this.destaque.set(String(estado.contagem));
      else this.destaque.set(!estado.encerrada && performance.now() - this.comecou < 900 ? 'Vai!' : '');
      // o resultado não muda depois do fim: basta montar a lista uma vez
      if (estado.encerrada && this.podio().length === 0) {
        this.podio.set(this.colocados(estado));
      }
    };
  }

  private desenhar(agoraMs: number): void {
    if (this.horaDeDesenhar(agoraMs, 13)) {
      const estado = this.reproducao.em(agoraMs);
      if (estado) this.cena?.desenhar(estado, agoraMs);
    }
    this.quadro = requestAnimationFrame((t) => this.desenhar(t));
  }

  tecla(evento: Event, apertada: boolean): void {
    if (apertada && (evento as KeyboardEvent).code === 'Enter') this.largar();
    const comando = TECLAS[(evento as KeyboardEvent).code];
    if (!comando) return;
    if (!this.largou()) { // antes da largada, as setas escolhem o carro
      if (apertada && comando === 'esquerda') this.trocarCarro(-1);
      if (apertada && comando === 'direita') this.trocarCarro(1);
      return;
    }
    evento.preventDefault();
    if (this.comandos[comando] !== apertada) {
      this.comandos[comando] = apertada;
      this.enviar();
    }
  }

  alternarPainel(botao: HTMLElement): void {
    this.painelAberto.update((aberto) => !aberto);
    botao.blur(); // devolve o teclado para a corrida
  }

  alternarPausa(botao: HTMLElement): void {
    this.pausado.update((p) => !p);
    botao.blur();
  }

  private async buscarPassos(): Promise<void> {
    if (!this.painelAberto() || this.pausado() || this.buscando) return;
    this.buscando = true;
    try {
      const resposta = await fetch(`/api/bastidores?desde=${this.ultimoPasso}`);
      const novos: Passo[] = resposta.ok ? await resposta.json() : [];
      if (novos.length && !this.pausado()) {
        this.ultimoPasso = novos[novos.length - 1].numero;
        // o mais novo em cima
        this.passos.update((antigos) => [...novos.reverse(), ...antigos].slice(0, 40));
      }
    } catch {
      // servidor fora: o aviso de conexão já aparece na tela
    } finally {
      this.buscando = false;
    }
  }

  correrDeNovo(): void {
    location.reload();
  }

  soltarTudo(): void {
    Object.assign(this.comandos, SOLTOS);
    this.enviar();
  }

  redimensionar(): void {
    this.cena?.redimensionar(window.innerWidth, window.innerHeight);
  }

  private enviar(): void {
    if (this.socket?.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify(this.comandos));
    }
  }

  ngOnDestroy(): void {
    clearInterval(this.relogio);
    cancelAnimationFrame(this.quadro);
    this.socket?.close();
    this.cena?.destruir();
  }
}
