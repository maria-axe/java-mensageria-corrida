package blackout.messaging;

import blackout.backstage.Backstage;
import blackout.events.Event;
import java.nio.charset.StandardCharsets;
import blackout.events.Publisher;
import java.time.Duration;
import java.util.Properties;
import java.util.concurrent.atomic.LongAdder;
import org.apache.kafka.clients.producer.KafkaProducer;
import org.apache.kafka.clients.producer.ProducerRecord;
import org.apache.kafka.common.serialization.StringSerializer;

/**
 * Writes the events to Kafka. With the server down, sending may take a while,
 * so it should sit behind a SendQueue.
 */
public class KafkaPublisher implements Publisher, AutoCloseable {
    private final KafkaProducer<String, String> producer;
    private final LongAdder confirmed = new LongAdder();
    private final LongAdder failures = new LongAdder();

    private final Backstage backstage;

    public KafkaPublisher() {
        this(new Backstage()); // nobody is watching
    }

    public KafkaPublisher(Backstage backstage) {
        this.backstage = backstage;
        Properties p = new Properties();
        p.put("bootstrap.servers", Topics.SERVER);
        p.put("max.block.ms", "1000");        // how long send may wait
        p.put("delivery.timeout.ms", "10000"); // after this, it counts as a failure
        p.put("request.timeout.ms", "5000");
        p.put("linger.ms", "5");              // groups events into batches
        producer = new KafkaProducer<>(p, new StringSerializer(), new StringSerializer());
    }

    @Override
    public boolean publish(Event event) {
        // same key, same partition: the events of a car stay in order
        String key = event.raceId() + "-" + event.car();
        var record = new ProducerRecord<>(Topics.TELEMETRY, key, event.toText());
        String mark = Backstage.mark(event);
        boolean followed = event.car() == 0 && backstage.isMarked(mark);
        if (followed) {
            record.headers().add(Receipts.HEADER, mark.getBytes(StandardCharsets.UTF_8));
        }
        try {
            producer.send(record, (metadata, error) -> {
                if (error == null) confirmed.increment();
                else failures.increment();
                if (!followed) return;
                if (error == null) {
                    backstage.log("Kafka", "Telemetry", "Kafka stored the notice",
                            "Partition " + metadata.partition() + ", offset " + metadata.offset()
                                    + ". It stays in the history.");
                } else {
                    backstage.log("Kafka", "Telemetry", "The notice was not stored",
                            "Kafka did not answer. The race goes on anyway.");
                }
            });
            return true;
        } catch (RuntimeException e) {
            failures.increment();
            if (followed) {
                backstage.log("Kafka", "Telemetry", "The notice was not sent",
                        "Kafka is down. The race goes on anyway.");
            }
            return false;
        }
    }

    public long confirmed() { return confirmed.sum(); }
    public long failures() { return failures.sum(); }

    @Override
    public void close() {
        producer.close(Duration.ofSeconds(5));
    }
}
