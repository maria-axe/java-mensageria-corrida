package blackout.standings;

import blackout.events.Event;
import blackout.messaging.Receipts;
import blackout.messaging.Topics;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.Properties;
import java.util.TreeMap;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.apache.kafka.clients.consumer.KafkaConsumer;
import org.apache.kafka.common.TopicPartition;
import org.apache.kafka.common.serialization.StringDeserializer;

/**
 * Consumer program. It does not commit offsets on purpose: on every start it reads the topic
 * again from the beginning and rebuilds the standings.
 * Argument "once": reads what already exists, shows it and ends.
 */
public class Standings {
    public static void main(String[] args) {
        boolean once = args.length > 0 && args[0].equals("once");
        Properties p = new Properties();
        p.put("bootstrap.servers", Topics.SERVER);
        p.put("group.id", "standings");
        p.put("enable.auto.commit", "false");
        p.put("auto.offset.reset", "earliest");

        StandingsTable table = new StandingsTable();
        Map<Integer, Long> perPartition = new TreeMap<>();
        try (var consumer = new KafkaConsumer<>(p, new StringDeserializer(), new StringDeserializer());
             var receipts = new Receipts()) {
            // reads every partition, always from the beginning
            List<TopicPartition> partitions = consumer.partitionsFor(Topics.TELEMETRY).stream()
                    .map(i -> new TopicPartition(i.topic(), i.partition())).toList();
            consumer.assign(partitions);
            consumer.seekToBeginning(partitions);
            Map<TopicPartition, Long> end = consumer.endOffsets(partitions);

            long nextPrint = 0;
            while (true) {
                for (ConsumerRecord<String, String> r : consumer.poll(Duration.ofMillis(500))) {
                    if (once && r.offset() >= end.get(new TopicPartition(r.topic(), r.partition()))) {
                        continue;
                    }
                    table.apply(Event.fromText(r.value()));
                    receipts.notifyIfMarked("Standings", r);
                    perPartition.merge(r.partition(), 1L, Long::sum);
                }
                boolean finished = once
                        && partitions.stream().allMatch(t -> consumer.position(t) >= end.get(t));
                if (finished || (!once && System.currentTimeMillis() >= nextPrint)) {
                    show(table, perPartition);
                    nextPrint = System.currentTimeMillis() + 2000;
                }
                if (finished) return;
            }
        }
    }

    private static void show(StandingsTable table, Map<Integer, Long> perPartition) {
        String raceId = table.latestRace();
        System.out.println("\nEvents read per partition: " + perPartition);
        if (raceId == null) {
            System.out.println("No events yet.");
            return;
        }
        System.out.println("Race " + raceId);
        List<Event> ranking = table.ranking(raceId);
        for (int i = 0; i < Math.min(11, ranking.size()); i++) {
            Event e = ranking.get(i);
            String name = e.car() == 0 ? "You" : "Car " + e.car();
            System.out.printf("%2d. %-10s lap %d  distance %.0f%n",
                    i + 1, name, e.lap(), e.travelledDistance());
        }
    }
}
