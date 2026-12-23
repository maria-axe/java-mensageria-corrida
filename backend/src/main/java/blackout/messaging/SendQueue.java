package blackout.messaging;

import blackout.events.Event;
import blackout.events.Publisher;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.atomic.LongAdder;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Producer and consumer: whoever publishes just leaves the event in the queue and moves on.
 * The queue threads deliver each event to its destination.
 */
public class SendQueue implements Publisher, AutoCloseable {
    private static final Logger LOG = LoggerFactory.getLogger(SendQueue.class);
    private final BlockingQueue<Event> queue;
    private final Publisher destination;
    private final LongAdder dropped = new LongAdder();
    private final List<Thread> threads = new ArrayList<>();

    public SendQueue(int capacity, int workers, Publisher destination) {
        this.queue = new ArrayBlockingQueue<>(capacity);
        this.destination = destination;
        for (int i = 0; i < workers; i++) {
            Thread thread = new Thread(this::consume, "send-queue-" + (i + 1));
            thread.setDaemon(true); // does not keep the program from closing
            threads.add(thread);
            thread.start();
        }
    }

    /** Never waits: returns false if the queue is full. */
    @Override
    public boolean publish(Event event) {
        boolean fits = queue.offer(event);
        if (!fits) dropped.increment();
        return fits;
    }

    public long dropped() {
        return dropped.sum();
    }

    public int pending() {
        return queue.size();
    }

    private void consume() {
        while (!Thread.currentThread().isInterrupted()) {
            try {
                destination.publish(queue.take()); // sleeps until an event arrives
            } catch (InterruptedException e) {
                return;
            } catch (RuntimeException e) {
                LOG.warn("Failed to deliver an event", e); // the thread goes on
            }
        }
    }

    @Override
    public void close() {
        threads.forEach(Thread::interrupt);
    }
}
