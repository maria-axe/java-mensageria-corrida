package faisca.mensageria;

import faisca.bastidores.Bastidores;
import faisca.eventos.Evento;
import java.nio.charset.StandardCharsets;
import faisca.eventos.Publicador;
import java.time.Duration;
import java.util.Properties;
import java.util.concurrent.atomic.LongAdder;
import org.apache.kafka.clients.producer.KafkaProducer;
import org.apache.kafka.clients.producer.ProducerRecord;
import org.apache.kafka.common.serialization.StringSerializer;

/**
 * Escreve os eventos no Kafka. Com o servidor fora do ar o envio pode demorar,
 * por isso deve ficar atrás de uma FilaDeEnvio.
 */
public class PublicadorKafka implements Publicador, AutoCloseable {
    private final KafkaProducer<String, String> produtor;
    private final LongAdder confirmados = new LongAdder();
    private final LongAdder falhas = new LongAdder();

    private final Bastidores bastidores;

    public PublicadorKafka() {
        this(new Bastidores()); // ninguém olhando
    }

    public PublicadorKafka(Bastidores bastidores) {
        this.bastidores = bastidores;
        Properties p = new Properties();
        p.put("bootstrap.servers", Topicos.SERVIDOR);
        p.put("max.block.ms", "1000");        // quanto o send pode esperar
        p.put("delivery.timeout.ms", "10000"); // depois disso, conta como falha
        p.put("request.timeout.ms", "5000");
        p.put("linger.ms", "5");              // junta eventos em lotes
        produtor = new KafkaProducer<>(p, new StringSerializer(), new StringSerializer());
    }

    @Override
    public boolean publicar(Evento evento) {
        // mesma chave, mesma partição: os eventos de um carro ficam em ordem
        String chave = evento.prova() + "-" + evento.carro();
        var registro = new ProducerRecord<>(Topicos.TELEMETRIA, chave, evento.paraTexto());
        String marca = Bastidores.marca(evento);
        boolean acompanhar = evento.carro() == 0 && bastidores.marcado(marca);
        if (acompanhar) {
            registro.headers().add(Retornos.CABECALHO, marca.getBytes(StandardCharsets.UTF_8));
        }
        try {
            produtor.send(registro, (metadados, erro) -> {
                if (erro == null) confirmados.increment();
                else falhas.increment();
                if (!acompanhar) return;
                if (erro == null) {
                    bastidores.anotar("Kafka", "Telemetria", "Kafka gravou o aviso",
                            "Partição " + metadados.partition() + ", offset " + metadados.offset()
                                    + ". Fica guardado no histórico.");
                } else {
                    bastidores.anotar("Kafka", "Telemetria", "O aviso não foi gravado",
                            "O Kafka não respondeu. A corrida continua mesmo assim.");
                }
            });
            return true;
        } catch (RuntimeException e) {
            falhas.increment();
            if (acompanhar) {
                bastidores.anotar("Kafka", "Telemetria", "O aviso não saiu",
                        "O Kafka está fora do ar. A corrida continua mesmo assim.");
            }
            return false;
        }
    }

    public long confirmados() { return confirmados.sum(); }
    public long falhas() { return falhas.sum(); }

    @Override
    public void close() {
        produtor.close(Duration.ofSeconds(5));
    }
}
