package blackout.simulator;

import blackout.events.Event;
import blackout.events.Publisher;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.LongAccumulator;
import java.util.concurrent.atomic.LongAdder;
import java.util.concurrent.locks.ReentrantLock;

/**
 * Version without queues, on purpose: it serves one event at a time, and the sender keeps
 * waiting.
 */
public class SimpleSystem implements Publisher {
    private final ReentrantLock lock = new ReentrantLock(true); // in order of arrival
    private final Map<Integer, Event> lastOfEachCar = new HashMap<>(); // protected by the lock
    private final LongAdder processed = new LongAdder();
    private final LongAdder lost = new LongAdder();
    private final LongAccumulator oldestAge = new LongAccumulator(Math::max, 0);
    private final long writeMs;
    private final long patienceMs;

    public SimpleSystem(long writeMs, long patienceMs) {
        this.writeMs = writeMs;
        this.patienceMs = patienceMs;
    }

    @Override
    public boolean publish(Event event) {
        try {
            if (!lock.tryLock(patienceMs, TimeUnit.MILLISECONDS)) {
                lost.increment(); // got tired of waiting
                return false;
            }
            try {
                lastOfEachCar.put(event.car(), event);
                Thread.sleep(writeMs); // pretends to write to disk
                processed.increment();
                oldestAge.accumulate(System.currentTimeMillis() - event.instant());
                return true;
            } finally {
                lock.unlock();
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return false;
        }
    }

    public long processed() { return processed.sum(); }
    public long lost() { return lost.sum(); }
    /** How long the most delayed event took from being sent to being stored. */
    public long oldestAgeMs() { return oldestAge.get(); }
}
