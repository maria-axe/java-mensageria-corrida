package faisca.corrida;

/** O que o piloto pede neste instante, seja ele você ou um robô. */
public record Comandos(boolean acelerar, boolean frear, boolean esquerda, boolean direita,
                       boolean box) {
    public Comandos(boolean acelerar, boolean frear, boolean esquerda, boolean direita) {
        this(acelerar, frear, esquerda, direita, false);
    }
}
