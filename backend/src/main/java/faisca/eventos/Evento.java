package faisca.eventos;

/**
 * Um aviso de que algo aconteceu. No Kafka viaja como texto, com os campos
 * separados por ponto e vírgula.
 */
public record Evento(Tipo tipo, String prova, int carro, double x, double y,
                     double velocidade, int volta, double percorrido, long instante) {

    public enum Tipo { TELEMETRIA, PIT_STOP, CHEGADA }

    public String paraTexto() {
        return String.join(";", tipo.name(), prova, String.valueOf(carro), String.valueOf(x),
                String.valueOf(y), String.valueOf(velocidade), String.valueOf(volta),
                String.valueOf(percorrido), String.valueOf(instante));
    }

    public static Evento deTexto(String texto) {
        String[] p = texto.split(";");
        return new Evento(Tipo.valueOf(p[0]), p[1], Integer.parseInt(p[2]),
                Double.parseDouble(p[3]), Double.parseDouble(p[4]), Double.parseDouble(p[5]),
                Integer.parseInt(p[6]), Double.parseDouble(p[7]), Long.parseLong(p[8]));
    }
}
