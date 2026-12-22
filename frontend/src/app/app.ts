import { Component, ElementRef, OnDestroy, afterNextRender, signal, viewChild } from '@angular/core';
import { CORES, Cena, Estado, Medidas } from './cena';

const TECLAS: Record<string, 'acelerar' | 'frear' | 'esquerda' | 'direita' | 'box'> = {
  KeyB: 'box',
  ArrowUp: 'acelerar', KeyW: 'acelerar',
  ArrowDown: 'frear', KeyS: 'frear',
  ArrowLeft: 'esquerda', KeyA: 'esquerda',
  ArrowRight: 'direita', KeyD: 'direita',
};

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
  private readonly comandos = { acelerar: false, frear: false, esquerda: false, direita: false, box: false };
  private cena?: Cena;
  private socket?: WebSocket;
  private ultimoEstado?: Estado;
  private quadro = 0;

  // signals: o Angular só atualiza o texto quando o valor muda
  readonly voltas = signal(0);
  readonly posicao = signal('');
  readonly pneu = signal(100);
  readonly avisoBox = signal('');
  readonly painelAberto = signal(false);
  readonly pausado = signal(false);
  readonly passos = signal<Passo[]>([]);
  private ultimoPasso = 0;
  private buscando = false;
  private readonly relogio = setInterval(() => void this.buscarPassos(), 500);
  readonly destaque = signal('');
  readonly podio = signal<{ lugar: number; nome: string; cor: string }[]>([]);
  readonly velocidade = signal(0);
  readonly aviso = signal('Conectando...');

  constructor() {
    afterNextRender(() => void this.iniciar());
  }

  private async iniciar(): Promise<void> {
    try {
      const resposta = await fetch('/api/pista');
      if (!resposta.ok) throw new Error(String(resposta.status));
      const medidas: Medidas = await resposta.json();
      this.cena = new Cena(this.canvas().nativeElement, medidas);
      this.redimensionar();
      this.conectar();
    } catch {
      this.aviso.set('Servidor fora do ar. Suba o back e recarregue a página.');
    }
  }

  private conectar(): void {
    this.socket = new WebSocket(`ws://${location.host}/ws/corrida`);
    this.socket.onopen = () => this.aviso.set('');
    this.socket.onclose = () => this.aviso.set('Conexão perdida. Recarregue a página.');
    this.socket.onmessage = (mensagem) => {
      const estado: Estado = JSON.parse(mensagem.data);
      // só guarda o mais recente: se o desenho atrasar, os antigos são descartados
      this.ultimoEstado = estado;
      this.quadro ||= requestAnimationFrame(() => this.desenhar());
      const indice = estado.carros.findIndex((foto) => foto.numero === 0);
      const eu = estado.carros[indice];
      this.voltas.set(Math.min(eu.voltas, estado.voltasDaProva));
      this.velocidade.set(Math.round(Math.abs(eu.velocidade) * 30));
      this.pneu.set(Math.round((1 - eu.desgaste) * 100));
      this.avisoBox.set(eu.noBox ? 'No box: trocando pneus...'
        : eu.boxPedido ? 'Box chamado: pare ao fechar a volta' : '');
      this.posicao.set(`${indice + 1}º de ${estado.carros.length}`);
      if (estado.contagem > 0) this.destaque.set(String(estado.contagem));
      else this.destaque.set('');
      // o resultado não muda depois do fim: basta montar o pódio uma vez
      if (estado.encerrada && this.podio().length === 0) {
        this.podio.set(estado.carros.slice(0, 3).map((foto, i) => ({
          lugar: i + 1,
          nome: foto.numero === 0 ? 'Você' : `Robô ${foto.numero}`,
          cor: '#' + CORES[foto.numero % CORES.length].toString(16).padStart(6, '0'),
        })));
      }
    };
  }

  private desenhar(): void {
    this.quadro = 0;
    if (this.ultimoEstado) this.cena?.desenhar(this.ultimoEstado);
  }

  tecla(evento: Event, apertada: boolean): void {
    const comando = TECLAS[(evento as KeyboardEvent).code];
    if (!comando) return;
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
    this.comandos.acelerar = this.comandos.frear = false;
    this.comandos.esquerda = this.comandos.direita = this.comandos.box = false;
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
