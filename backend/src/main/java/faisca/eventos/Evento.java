package faisca.eventos;

/** Um aviso de que algo aconteceu na corrida. Será usado a partir da T4. */
public record Evento(Tipo tipo, int carro, double x, double y, double velocidade,
                     int volta, long instante) {

    public enum Tipo { TELEMETRIA, PIT_STOP, CHEGADA }
}
