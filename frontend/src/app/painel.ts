// Os desenhos do painel da corrida, calculados uma vez só.

// ---- conta-giros: 0 a 8 mil rotações em 270 graus, começando embaixo à esquerda ----

const noCirculo = (raio: number, graus: number) => {
  const a = (graus * Math.PI) / 180;
  return { x: +(140 + Math.cos(a) * raio).toFixed(1), y: +(140 + Math.sin(a) * raio).toFixed(1) };
};
const arco = (raio: number, de: number, ate: number) => {
  const a = noCirculo(raio, de), b = noCirculo(raio, ate);
  return `M${a.x} ${a.y} A${raio} ${raio} 0 ${ate - de > 180 ? 1 : 0} 1 ${b.x} ${b.y}`;
};
export const ARCOS = {
  nitro: arco(130, 137, 266), pneu: arco(130, 274, 403), anel: arco(110, 135, 370), corte: arco(110, 371, 405),
};
export const MARCAS = Array.from({ length: 33 }, (_, i) => {
  const graus = 135 + (i / 32) * 270, inteiro = i % 4 === 0;
  const fora = noCirculo(116, graus), dentro = noCirculo(inteiro ? 101 : 107, graus), texto = noCirculo(84, graus);
  return { x1: fora.x, y1: fora.y, x2: dentro.x, y2: dentro.y, tx: texto.x, ty: texto.y, numero: inteiro ? String(i / 4) : '' };
});

// ---- visor digital: cada algarismo acende alguns dos sete traços ----

export const TRACOS = ['M3 0H17L14 3H6Z', 'M18 1V15L15 13V4Z', 'M18 17V31L15 28V19Z', 'M3 32H17L14 29H6Z',
  'M2 17V31L5 28V19Z', 'M2 1V15L5 13V4Z', 'M4 16L6 14.5H14L16 16L14 17.5H6Z'];
const ACESOS = ['012345', '12', '01346', '01236', '1256', '02356', '023456', '012', '0123456', '012356'];

/** Três casas; as da esquerda ficam apagadas quando não são usadas. */
export function digitos(numero: number): boolean[][] {
  return String(numero).padStart(3, ' ').split('')
    .map((d) => TRACOS.map((_, i) => d !== ' ' && ACESOS[+d].includes(String(i))));
}
