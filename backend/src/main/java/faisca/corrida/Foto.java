package faisca.corrida;

/**
 * Como um carro estava em um instante. Não muda depois de criada, por isso pode
 * passar de uma thread para outra sem risco. "chegada" é 0 enquanto corre.
 * "deslize" é o ângulo entre para onde o carro aponta e para onde ele vai.
 */
public record Foto(int numero, double x, double y, double angulo, double velocidade,
                   int voltas, double percorrido, int chegada,
                   double desgaste, boolean noBox, boolean boxPedido,
                   double deslize, boolean derrapando, double nitro, boolean nitroLigado,
                   double impacto) { }
