package blackout.backstage;

import blackout.events.Event;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

/**
 * Logs where the messages go, to show it on screen. Several threads
 * write here, so the methods are "synchronized": one at a time.
 */
public class Backstage {
    public record Step(long number, long time, String tool, String subject,
                        String title, String explanation) { }

    private static final int LIMIT = 200;
    private static final long SAMPLE_INTERVAL_MS = 3000;

    private final Deque<Step> steps = new ArrayDeque<>();
    private final Set<String> marked = new LinkedHashSet<>();
    private long number;
    private long lastSample;

    public synchronized void log(String tool, String subject, String title, String explanation) {
        steps.addLast(new Step(++number, System.currentTimeMillis(), tool, subject,
                title, explanation));
        if (steps.size() > LIMIT) steps.removeFirst();
    }

    public synchronized List<Step> since(long lastSeen) {
        return steps.stream().filter(p -> p.number() > lastSeen).toList();
    }

    /** There is too much telemetry to show it all: follows one of your events from time to time. */
    public synchronized boolean choose(Event e) {
        if (e.car() != 0 || e.instant() - lastSample < SAMPLE_INTERVAL_MS) return false;
        lastSample = e.instant();
        marked.add(mark(e));
        if (marked.size() > LIMIT) marked.remove(marked.iterator().next());
        return true;
    }

    public synchronized boolean isMarked(String mark) {
        return marked.contains(mark);
    }

    public static String mark(Event e) {
        return e.raceId() + "@" + e.instant();
    }
}
