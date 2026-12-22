package faisca.boxes;

import com.rabbitmq.client.Channel;
import java.io.IOException;
import java.util.Map;

/** Os nomes das filas. Quem envia e quem consome declaram do mesmo jeito. */
public final class Filas {
    private Filas() { }

    public static final String SERVIDOR = "localhost";
    public static final String PEDIDOS = "corrida.boxes";
    public static final String PRONTOS = "corrida.boxes.prontos";
    public static final String MORTAS = "corrida.boxes.mortas";

    public static void declarar(Channel canal) throws IOException {
        // "true" logo após o nome = fila durável
        canal.queueDeclare(MORTAS, true, false, false, null);
        canal.queueDeclare(PRONTOS, true, false, false, null);
        // o que for recusado de vez na fila de pedidos vai para a fila de mortas
        canal.queueDeclare(PEDIDOS, true, false, false,
                Map.of("x-dead-letter-exchange", "", "x-dead-letter-routing-key", MORTAS));
    }
}
