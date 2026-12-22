package blackout.simulator;

import blackout.events.Event;
import blackout.events.Publisher;
import blackout.messaging.SendQueue;
import blackout.messaging.KafkaPublisher;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ThreadLocalRandom;
import java.util.concurrent.atomic.LongAccumulator;
import java.util.concurrent.atomic.LongAdder;

/** Creates fake cars that only send telemetry, and measures how the system copes. */
public class Simulator {

    public record Result(long sent, long lost, long averageWaitMs, long longestWaitMs) { }

    public static Result run(Publisher system, int cars, long durationMs, long intervalMs)
            throws InterruptedException {
        LongAdder sent = new LongAdder();
        LongAdder lost = new LongAdder();
        LongAdder totalWait = new LongAdder();
        LongAccumulator longestWait = new LongAccumulator(Math::max, 0);
        long end = System.currentTimeMillis() + durationMs;
        String raceId = "sim-" + System.currentTimeMillis();

        List<Thread> threads = new ArrayList<>();
        for (int i = 1; i <= cars; i++) {
            int number = i;
            Thread thread = new Thread(() -> {
                try {
                    // they do not all start at the same instant
                    Thread.sleep(ThreadLocalRandom.current().nextLong(intervalMs));
                    double travelledDistance = 0;
                    while (System.currentTimeMillis() < end) {
                        travelledDistance += 24 + number % 7; // each car at its own pace
                        long start = System.nanoTime();
                        boolean arrived = system.publish(new Event(Event.Kind.TELEMETRY,
                                raceId, number, 0, 0, 4, 0, travelledDistance, System.currentTimeMillis()));
                        long waitTime = (System.nanoTime() - start) / 1_000_000;
                        sent.increment();
                        if (!arrived) lost.increment();
                        totalWait.add(waitTime);
                        longestWait.accumulate(waitTime);
                        Thread.sleep(intervalMs);
                    }
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                }
            });
            threads.add(thread);
            thread.start();
        }
        for (Thread thread : threads) thread.join();

        long total = sent.sum();
        return new Result(total, lost.sum(),
                total == 0 ? 0 : totalWait.sum() / total, longestWait.get());
    }

    /** Argument: "simple" (no queue), "kafka", or none (queue and simple system). */
    public static void main(String[] args) throws Exception {
        String mode = args.length == 0 ? "queue" : args[0];
        System.out.println("  cars |     sent |     lost |   stored | average wait");
        for (int cars : new int[] {10, 50, 100, 500, 1000, 5000}) {
            SimpleSystem simple = new SimpleSystem(1, 500);
            KafkaPublisher kafka = mode.equals("kafka") ? new KafkaPublisher() : null;
            Publisher destination = kafka != null ? kafka : simple;
            SendQueue queue = mode.equals("simple") ? null : new SendQueue(1000, 1, destination);
            Result r = run(queue != null ? queue : destination, cars, 10_000, 100);
            long stored = kafka != null ? kafka.confirmed() : simple.processed();
            System.out.printf("%6d | %8d | %8d | %8d | %9d ms%n", cars,
                    r.sent(), r.lost(), stored, r.averageWaitMs());
            if (queue != null) queue.close();
            if (kafka != null) kafka.close();
        }
    }
}
