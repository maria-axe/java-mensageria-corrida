package faisca.jogo;

/** O que o jogador está pedindo neste instante, sem depender do teclado. */
public record Comandos(boolean esquerda, boolean direita, boolean pular) { }
