package faisca.mensageria;

/** Endereço do Kafka e nomes dos tópicos, usados por quem escreve e por quem lê. */
public final class Topicos {
    private Topicos() { }

    public static final String SERVIDOR = "localhost:9092";
    public static final String TELEMETRIA = "corrida.telemetria";
    public static final String RETORNOS = "corrida.retornos";
}
