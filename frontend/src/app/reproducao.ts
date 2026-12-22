import { Estado, Foto } from './cena';

const PASSO_MS = 16; // o servidor manda um estado a cada passo

/**
 * As mensagens chegam em intervalos irregulares e a tela tem o seu próprio ritmo.
 * Guardamos os últimos estados e desenhamos um instante atrás, entre dois deles.
 */
export class Reproducao {
  private readonly estados: Estado[] = [];
  private primeiro = 0; // o número do estado que está em estados[0]
  private posicao = 0;
  private antes = 0;

  limpar(): void {
    this.estados.length = 0;
    this.primeiro = this.posicao = 0;
  }

  receber(estado: Estado): void {
    this.estados.push(estado);
    if (this.estados.length > 30) {
      this.estados.shift();
      this.primeiro++;
    }
  }

  em(agoraMs: number): Estado | undefined {
    if (!this.estados.length) return undefined;
    const ultimo = this.primeiro + this.estados.length - 1;
    this.posicao += Math.min(agoraMs - this.antes, 100) / PASSO_MS;
    this.antes = agoraMs;
    const ideal = ultimo - 2; // corrige aos poucos para não dar tranco
    this.posicao += (ideal - this.posicao) * (Math.abs(ideal - this.posicao) > 8 ? 1 : 0.05);
    this.posicao = Math.max(this.primeiro, Math.min(this.posicao, ultimo));

    const i = Math.floor(this.posicao) - this.primeiro;
    const a = this.estados[i], b = this.estados[Math.min(i + 1, this.estados.length - 1)];
    const t = this.posicao % 1;
    return { ...b, carros: b.carros.map((foto) => entre(a.carros.find((f) => f.numero === foto.numero) ?? foto, foto, t)) };
  }
}

function entre(a: Foto, b: Foto, t: number): Foto {
  const vira = Math.atan2(Math.sin(b.angulo - a.angulo), Math.cos(b.angulo - a.angulo));
  return {
    ...b, x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t,
    angulo: a.angulo + vira * t, deslize: a.deslize + (b.deslize - a.deslize) * t,
  };
}
