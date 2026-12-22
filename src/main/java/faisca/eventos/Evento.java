package faisca.eventos;

/** Um aviso de que algo aconteceu em uma partida. */
public record Evento(Tipo tipo, String jogador, int fase, int pontos, long instante) {

    public enum Tipo { ENGRENAGEM, BESOURO, VIDA_PERDIDA, FASE_CONCLUIDA, FIM_DE_JOGO }
}
