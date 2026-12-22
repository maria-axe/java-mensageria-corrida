package blackout.referee;

import blackout.events.Event;
import blackout.messaging.Receipts;
import blackout.messaging.Topics;
import java.time.Duration;
import java.util.List;
import java.util.Properties;
import org.apache.kafka.clients.consumer.KafkaConsumer;
import org.apache.kafka.common.serialization.StringDeserializer;

/**
 * Second consumer of the same topic, in another group. It commits the offset: when reopened,
 * it continues where it stopped. Argument "once": ends when there is nothing new.
 */
public class Referee {
    public static void main(String[] args) {
        boolean once = args.length > 0 && args[0].equals("once");
        Properties p = new Properties();
        p.put("bootstrap.servers", Topics.SERVER);
        p.put("group.id", "referee");
        p.put("enable.auto.commit", "false");
        p.put("auto.offset.reset", "earliest");

        Rules rules = new Rules();
        long analyzed = 0;
        int nothingNew = 0;
        try (var consumer = new KafkaConsumer<>(p, new StringDeserializer(), new StringDeserializer());
             var receipts = new Receipts()) {
            consumer.subscribe(List.of(Topics.TELEMETRY));
            System.out.println("Referee watching the race... (Ctrl+C to quit)");
            while (!once || nothingNew < 10) {
                var records = consumer.poll(Duration.ofMillis(500));
                nothingNew = records.isEmpty() ? nothingNew + 1 : 0;
                for (var r : records) {
                    Event e = Event.fromText(r.value());
                    if (e.raceId().startsWith("sim-")) continue; // the simulator has no position
                    analyzed++;
                    rules.analyze(e).forEach(foul -> System.out.println("FOUL  " + foul));
                    receipts.notifyIfMarked("Referee", r);
                }
                if (!records.isEmpty()) consumer.commitSync(); // only after analyzing
            }
            System.out.println("Events analyzed in this run: " + analyzed);
        }
    }
}
