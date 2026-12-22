package faisca.mensageria;

import java.nio.charset.StandardCharsets;
import java.util.Properties;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.apache.kafka.clients.producer.KafkaProducer;
import org.apache.kafka.clients.producer.ProducerRecord;
import org.apache.kafka.common.header.Header;
import org.apache.kafka.common.serialization.StringSerializer;

/** Os leitores avisam que leram um evento marcado, para o painel de bastidores. */
public class Retornos implements AutoCloseable {
    public static final String CABECALHO = "bastidores";

    private KafkaProducer<String, String> produtor;

    /** Texto do retorno: leitor;marca;partição;offset */
    public void avisarSeMarcado(String leitor, ConsumerRecord<String, String> registro) {
        Header marca = registro.headers().lastHeader(CABECALHO);
        if (marca == null) return;
        if (produtor == null) {
            Properties p = new Properties();
            p.put("bootstrap.servers", Topicos.SERVIDOR);
            produtor = new KafkaProducer<>(p, new StringSerializer(), new StringSerializer());
        }
        produtor.send(new ProducerRecord<>(Topicos.RETORNOS, String.join(";", leitor,
                new String(marca.value(), StandardCharsets.UTF_8),
                String.valueOf(registro.partition()), String.valueOf(registro.offset()))));
    }

    @Override
    public void close() {
        if (produtor != null) produtor.close();
    }
}
