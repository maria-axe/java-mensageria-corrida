package blackout.race;

import blackout.events.Event;
import blackout.events.Publisher;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;

/** One race: your car and the bots, each bot in its own thread. */
public class Race implements AutoCloseable {
    public static final int LAPS = 3;
    private static final int STEP_MS = 16;
    private static final int STEPS_PER_TELEMETRY = 6; // about 10 per second
    private static final long PIT_WAIT_MS = 10_000;

    private volatile long startLine;
    private volatile boolean paused;     // written by the WebSocket thread, read by everyone
    private long pausedAt;
    private final String raceId = UUID.randomUUID().toString().substring(0, 8);
    private final Track track;
    private final int laps;
    private volatile boolean over;   // written by the winner, read by everyone
    private volatile List<Snapshot> result; // standings frozen at the end
    private volatile Publisher publisher = event -> true; // by default, nobody listens
    private int playerSteps;
    private volatile Pit pit; // with no pit, nobody stops
    private final AtomicInteger finishCount = new AtomicInteger();
    private final Competitor player;
    private final List<Competitor> competitors = new ArrayList<>();
    private final List<Thread> threads = new ArrayList<>();

    public Race(Track track, int bots, long countdownMs) {
        this(track, bots, countdownMs, LAPS);
    }

    Race(Track track, int bots, long countdownMs, int laps) {
        this.track = track;
        this.laps = laps;
        startLine = System.currentTimeMillis() + countdownMs;
        for (int i = 0; i < bots; i++) {
            // two-column grid, ahead of the player
            Car car = new Car(track, 30 + (i / 2) * 60, track.width() * (i % 2 == 0 ? -0.2 : 0.2));
            Competitor bot = new Competitor(i + 1, car);
            double speed = Bot.pace(i);
            double lane = (i % 3 - 1) * track.width() * 0.2;
            Thread thread = new Thread(() -> drive(bot, speed, lane), "bot-" + (i + 1));
            thread.setDaemon(true);
            competitors.add(bot);
            threads.add(thread);
        }
        player = new Competitor(0, new Car(City.RIO, track, 30 + ((bots + 1) / 2) * 60, 0));
        competitors.add(player);
        threads.forEach(Thread::start);
    }

    private void drive(Competitor bot, double speed, double lane) {
        int steps = 0;
        try {
            while (!Thread.currentThread().isInterrupted()) {
                if (moving()) {
                    Pit current = pit;
                    if (current == null || !bot.waitingForPit(current)) {
                        bump(bot);
                        if (bot.advance(Bot.decide(track, bot.snapshot(), speed * rubberBand(bot), lane), laps, finishCount)) {
                            over = true;
                        }
                        if (current != null) {
                            bot.afterMoving(current, raceId, laps, false, PIT_WAIT_MS);
                        }
                    }
                    if (++steps % STEPS_PER_TELEMETRY == 0) sendTelemetry(bot);
                }
                Thread.sleep(STEP_MS);
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }

    // Those far ahead of you ease off and those left behind push harder: the contest
    // goes on. It is a common trick in racing games.
    private double rubberBand(Competitor bot) {
        double lead = bot.snapshot().travelledDistance() - player.snapshot().travelledDistance();
        return 1 - Math.max(-0.15, Math.min(0.12, lead / 6_000));
    }

    public void usePit(Pit pit) {
        this.pit = pit;
    }

    /** Connects the race to whoever receives the cars' telemetry. */
    public void onPublish(Publisher destination) {
        this.publisher = destination;
    }

    private void sendTelemetry(Competitor car) {
        Snapshot f = car.snapshot();
        publisher.publish(new Event(Event.Kind.TELEMETRY, raceId, car.number(),
                f.x(), f.y(), f.speed(), f.laps(), f.travelledDistance(), System.currentTimeMillis(),
                Track.ALL.indexOf(track)));
    }

    // The list does not change after the start; snapshots are read without locks.
    private void bump(Competitor car) {
        for (Competitor other : competitors) car.collide(other.snapshot());
    }

    /** Always called by the same thread (the server clock). */
    public void movePlayer(Controls controls) {
        movePlayer(controls, List.of(), new Furniture());
    }

    void movePlayer(Controls controls, List<Vehicle> traffic, Furniture furniture) {
        if (moving()) {
            Pit current = pit;
            if (current == null || !player.waitingForPit(current)) {
                bump(player);
                traffic.forEach(player::collide);
                player.collide(furniture);
                if (player.advance(controls, laps, finishCount)) over = true;
                if (current != null) {
                    player.afterMoving(current, raceId, laps, controls.pit(), PIT_WAIT_MS);
                }
            }
            if (++playerSteps % STEPS_PER_TELEMETRY == 0) sendTelemetry(player);
        }
    }

    /** Where the player must return to the route, or null. Only for the thread that moves the player. */
    Track.Point back() {
        return player.back();
    }

    private boolean moving() {
        return !paused && !over && secondsToStart() == 0;
    }

    /** Freezes every car. The threads stay alive, they just stop moving. */
    public synchronized void pause() {
        if (paused) return;
        pausedAt = System.currentTimeMillis();
        paused = true;
    }

    /** Resumes where it stopped. The paused time does not count towards the start. */
    public synchronized void resume() {
        if (!paused) return;
        if (startLine > pausedAt) startLine += System.currentTimeMillis() - pausedAt;
        paused = false;
    }

    public Track track() {
        return track;
    }

    public boolean paused() {
        return paused;
    }

    /** Has the first car crossed the line? Then nobody moves any more. */
    public boolean over() {
        return over;
    }

    public int secondsToStart() {
        return (int) Math.max(0, (startLine - System.currentTimeMillis() + 999) / 1000);
    }

    /** Snapshots of everyone, from first to last place. */
    public List<Snapshot> standings() {
        if (result != null) return result;
        boolean end = over; // read before the snapshots, so the winner's is already there
        // Copies first, sorts later: the cars keep moving in the meantime.
        List<Snapshot> snapshots = new ArrayList<>(competitors.stream().map(Competitor::snapshot).toList());
        snapshots.sort(Comparator
                .comparingInt((Snapshot f) -> f.finishOrder() == 0 ? Integer.MAX_VALUE : f.finishOrder())
                .thenComparing(Snapshot::travelledDistance, Comparator.reverseOrder()));
        if (end) result = List.copyOf(snapshots);
        return snapshots;
    }

    @Override
    public void close() {
        threads.forEach(Thread::interrupt);
    }
}
