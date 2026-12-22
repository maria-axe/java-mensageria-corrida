package blackout.messaging;

import java.nio.charset.StandardCharsets;
import java.util.Properties;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.apache.kafka.clients.producer.KafkaProducer;
import org.apache.kafka.clients.producer.ProducerRecord;
import org.apache.kafka.common.header.Header;
import org.apache.kafka.common.serialization.StringSerializer;

/** The readers report that they read a marked event, for the backstage panel. */
public class Receipts implements AutoCloseable {
    public static final String HEADER = "backstage";

    private KafkaProducer<String, String> producer;

    /** Receipt text: reader;mark;partition;offset */
    public void notifyIfMarked(String reader, ConsumerRecord<String, String> record) {
        Header mark = record.headers().lastHeader(HEADER);
        if (mark == null) return;
        if (producer == null) {
            Properties p = new Properties();
            p.put("bootstrap.servers", Topics.SERVER);
            producer = new KafkaProducer<>(p, new StringSerializer(), new StringSerializer());
        }
        producer.send(new ProducerRecord<>(Topics.RECEIPTS, String.join(";", reader,
                new String(mark.value(), StandardCharsets.UTF_8),
                String.valueOf(record.partition()), String.valueOf(record.offset()))));
    }

    @Override
    public void close() {
        if (producer != null) producer.close();
    }
}
