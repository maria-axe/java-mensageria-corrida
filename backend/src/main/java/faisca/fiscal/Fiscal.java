package faisca.fiscal;

import faisca.eventos.Evento;
import faisca.mensageria.Retornos;
import faisca.mensageria.Topicos;
import java.time.Duration;
import java.util.List;
import java.util.Properties;
import org.apache.kafka.clients.consumer.KafkaConsumer;
import org.apache.kafka.common.serialization.StringDeserializer;

/**
 * Segundo consumidor do mesmo tópico, em outro grupo. Grava o offset: ao reabrir,
 * continua de onde parou. Argumento "uma-vez": termina quando não houver novidade.
 */
public class Fiscal {
    public static void main(String[] args) {
        boolean umaVez = args.length > 0 && args[0].equals("uma-vez");
        Properties p = new Properties();
        p.put("bootstrap.servers", Topicos.SERVIDOR);
        p.put("group.id", "fiscal");
        p.put("enable.auto.commit", "false");
        p.put("auto.offset.reset", "earliest");

        Regras regras = new Regras();
        long analisados = 0;
        int semNovidade = 0;
        try (var consumidor = new KafkaConsumer<>(p, new StringDeserializer(), new StringDeserializer());
             var retornos = new Retornos()) {
            consumidor.subscribe(List.of(Topicos.TELEMETRIA));
            System.out.println("Fiscal de olho na prova... (Ctrl+C para sair)");
            while (!umaVez || semNovidade < 10) {
                var registros = consumidor.poll(Duration.ofMillis(500));
                semNovidade = registros.isEmpty() ? semNovidade + 1 : 0;
                for (var r : registros) {
                    Evento e = Evento.deTexto(r.value());
                    if (e.prova().startsWith("sim-")) continue; // o simulador não tem posição
                    analisados++;
                    regras.analisar(e).forEach(falta -> System.out.println("FALTA  " + falta));
                    retornos.avisarSeMarcado("Fiscal", r);
                }
                if (!registros.isEmpty()) consumidor.commitSync(); // só depois de analisar
            }
            System.out.println("Eventos analisados nesta execução: " + analisados);
        }
    }
}
