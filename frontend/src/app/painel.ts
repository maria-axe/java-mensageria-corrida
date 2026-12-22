// Os desenhos do painel da corrida, calculados uma vez só.

// ---- conta-giros: 0 a 8 mil rotações em 220 graus; embaixo fica a velocidade ----

const INICIO = 160, VOLTA = 220;
const noCirculo = (raio: number, graus: number) => {
  const a = (graus * Math.PI) / 180;
  return { x: +(140 + Math.cos(a) * raio).toFixed(1), y: +(140 + Math.sin(a) * raio).toFixed(1) };
};
const arco = (raio: number, de: number, ate: number) => {
  const a = noCirculo(raio, de), b = noCirculo(raio, ate);
  return `M${a.x} ${a.y} A${raio} ${raio} 0 ${Math.abs(ate - de) > 180 ? 1 : 0} ${ate > de ? 1 : 0} ${b.x} ${b.y}`;
};
export const ARCOS = {
  pneu: arco(121, 152, 306), nitro: arco(121, 494, 322), // o do nitro enche de baixo para cima
  anel: arco(105, INICIO, INICIO + VOLTA * 0.86), corte: arco(105, INICIO + VOLTA * 0.87, INICIO + VOLTA),
};
export const MARCAS = Array.from({ length: 17 }, (_, i) => {
  const graus = INICIO + (i / 16) * VOLTA, inteiro = i % 2 === 0;
  const fora = noCirculo(110, graus), dentro = noCirculo(inteiro ? 98 : 101, graus), texto = noCirculo(83, graus);
  return { x1: fora.x, y1: fora.y, x2: dentro.x, y2: dentro.y, tx: texto.x, ty: texto.y, numero: inteiro ? String(i / 2) : '' };
});
/** Para onde o ponteiro gira, de 0 a 100% da rotação. */
export const ponteiro = (rotacao: number) => `rotate(${(INICIO + 90 - 360 + (rotacao / 100) * VOLTA).toFixed(1)}deg)`;

// ---- visor digital: cada algarismo acende alguns dos sete traços ----

export const TRACOS = ['M3 0H17L14 3H6Z', 'M18 1V15L15 13V4Z', 'M18 17V31L15 28V19Z', 'M3 32H17L14 29H6Z',
  'M2 17V31L5 28V19Z', 'M2 1V15L5 13V4Z', 'M4 16L6 14.5H14L16 16L14 17.5H6Z'];
const ACESOS = ['012345', '12', '01346', '01236', '1256', '02356', '023456', '012', '0123456', '012356'];

/** Três casas; as da esquerda ficam apagadas quando não são usadas. */
export function digitos(numero: number): boolean[][] {
  return String(numero).padStart(3, ' ').split('')
    .map((d) => TRACOS.map((_, i) => d !== ' ' && ACESOS[+d].includes(String(i))));
}
