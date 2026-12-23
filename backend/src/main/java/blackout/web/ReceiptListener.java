package blackout.web;

import blackout.backstage.Backstage;
import blackout.messaging.Topics;
import jakarta.annotation.PreDestroy;
import java.time.Duration;
import java.util.List;
import java.util.Properties;
import java.util.UUID;
import org.apache.kafka.clients.consumer.KafkaConsumer;
import org.apache.kafka.common.errors.WakeupException;
import org.apache.kafka.common.serialization.StringDeserializer;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

/** A thread that reads the readers' receipts and logs them backstage. */
@Component
public class ReceiptListener {
    private static final Logger LOG = LoggerFactory.getLogger(ReceiptListener.class);
    private final KafkaConsumer<String, String> consumer;

    public ReceiptListener(Backstage backstage) {
        Properties p = new Properties();
        p.put("bootstrap.servers", Topics.SERVER);
        p.put("group.id", "backstage-" + UUID.randomUUID()); // only what arrives from now on matters
        p.put("auto.offset.reset", "latest");
        consumer = new KafkaConsumer<>(p, new StringDeserializer(), new StringDeserializer());
        Thread thread = new Thread(() -> listen(backstage), "receipts");
        thread.setDaemon(true);
        thread.start();
    }

    // a Kafka consumer can only be used by one thread: this one
    private void listen(Backstage backstage) {
        try (consumer) {
            consumer.subscribe(List.of(Topics.RECEIPTS));
            while (true) {
                for (var r : consumer.poll(Duration.ofMillis(500))) {
                    String[] v = r.value().split(";");
                    if (v.length == 4 && backstage.isMarked(v[1])) {
                        backstage.log("Kafka", "Telemetry", v[0] + " read the notice",
                                "Partition " + v[2] + ", offset " + v[3]
                                        + ". Reading does not erase: each group reads on its own.");
                    }
                }
            }
        } catch (WakeupException end) {
            // shutting the server down
        } catch (RuntimeException e) {
            LOG.error("Receipts are no longer shown backstage", e);
        }
    }

    @PreDestroy
    void disconnect() {
        consumer.wakeup();
    }
}
