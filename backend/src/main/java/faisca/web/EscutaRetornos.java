package faisca.web;

import faisca.bastidores.Bastidores;
import faisca.mensageria.Topicos;
import jakarta.annotation.PreDestroy;
import java.time.Duration;
import java.util.List;
import java.util.Properties;
import java.util.UUID;
import org.apache.kafka.clients.consumer.KafkaConsumer;
import org.apache.kafka.common.errors.WakeupException;
import org.apache.kafka.common.serialization.StringDeserializer;
import org.springframework.stereotype.Component;

/** Uma thread que lê as respostas dos leitores e as anota nos bastidores. */
@Component
public class EscutaRetornos {
    private final KafkaConsumer<String, String> consumidor;

    public EscutaRetornos(Bastidores bastidores) {
        Properties p = new Properties();
        p.put("bootstrap.servers", Topicos.SERVIDOR);
        p.put("group.id", "bastidores-" + UUID.randomUUID()); // só interessa o que chegar agora
        p.put("auto.offset.reset", "latest");
        consumidor = new KafkaConsumer<>(p, new StringDeserializer(), new StringDeserializer());
        Thread thread = new Thread(() -> escutar(bastidores), "retornos");
        thread.setDaemon(true);
        thread.start();
    }

    // o consumidor do Kafka só pode ser usado por uma thread: esta
    private void escutar(Bastidores bastidores) {
        try (consumidor) {
            consumidor.subscribe(List.of(Topicos.RETORNOS));
            while (true) {
                for (var r : consumidor.poll(Duration.ofMillis(500))) {
                    String[] v = r.value().split(";");
                    if (v.length == 4 && bastidores.marcado(v[1])) {
                        bastidores.anotar("Kafka", "Telemetria", v[0] + " leu o aviso",
                                "Partição " + v[2] + ", offset " + v[3]
                                        + ". Ler não apaga: cada grupo lê por conta própria.");
                    }
                }
            }
        } catch (WakeupException fim) {
            // encerrando o servidor
        }
    }

    @PreDestroy
    void desligar() {
        consumidor.wakeup();
    }
}
