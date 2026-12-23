package blackout.race;

import blackout.events.Publisher;
import java.util.List;
import java.util.Queue;
import java.util.concurrent.ConcurrentLinkedQueue;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * One player's game: drives freely around the city and enters races at their starting points.
 * The orders arrive from the network thread and wait in a queue; only the clock thread, the
 * owner of everything else here, carries them out. That is why nothing needs a lock.
 */
public final class Session implements AutoCloseable {
    /** How close to the starting point the car must be to enter a race. */
    public static final double REACH = 170;
    private static final int BOTS = 10;
    private static final int COUNTDOWN_MS = 3000;

    /**
     * What the browser needs to draw. "race" and "near" are positions in the list of tracks,
     * or -1. "stage" changes when the car is moved to another place at once. "back" is where
     * the player must return to the route of the race, or null. "fallen" are the lampposts on the ground.
     */
    public record State(int stage, int race, int near, int countdown, int raceLaps, boolean over,
                        List<Snapshot> cars, List<Vehicle.View> traffic, String lights,
                        Track.Point back, List<Furniture.Fallen> fallen) { }

    private final Queue<String> orders = new ConcurrentLinkedQueue<>();
    private final Publisher publisher;
    private final Pit pit;
    private final Traffic traffic;
    private final Furniture furniture = new Furniture();
    private Competitor roamer;
    private Race race; // null in free roam
    private int stage;
    private boolean paused;

    public Session(Publisher publisher, Pit pit) {
        this(publisher, pit, new Traffic(Traffic.VEHICLES, System.nanoTime()));
    }

    Session(Publisher publisher, Pit pit, Traffic traffic) {
        this.publisher = publisher;
        this.pit = pit;
        this.traffic = traffic;
        roam(700, Track.SHORE.startLine().y() + Vehicle.LANE, 0);
    }

    /** "race 1", "roam", "pause" or "resume". Called from any thread. */
    public void order(String order) {
        orders.add(order);
    }

    /** One step of the clock. Returns null when nothing changed. */
    public State step(Controls controls) {
        for (String order = orders.poll(); order != null; order = orders.poll()) carryOut(order);
        if (paused) return null;
        if (race == null) {
            traffic.step(roamer.snapshot());
            traffic.vehicles().forEach(roamer::collide);
            roamer.collide(furniture);
            roamer.advance(controls, Integer.MAX_VALUE, new AtomicInteger());
            Snapshot car = roamer.snapshot();
            return new State(stage, -1, near(car), 0, 0, false, List.of(car),
                    traffic.near(car.x(), car.y()), traffic.lights(), null, furniture.fallen());
        }
        traffic.step(player());
        race.movePlayer(controls, traffic.vehicles(), furniture);
        boolean over = race.over(); // before the standings
        Snapshot car = player();
        return new State(stage, Track.ALL.indexOf(race.track()), -1, race.secondsToStart(), Race.LAPS,
                over, race.standings(), traffic.near(car.x(), car.y()), traffic.lights(), race.back(), furniture.fallen());
    }

    private Snapshot player() {
        return race.standings().stream().filter(f -> f.number() == 0).findFirst().orElseThrow();
    }

    private void carryOut(String order) {
        if (order.equals("pause") || order.equals("resume")) {
            paused = order.equals("pause");
            if (race != null && paused) race.pause();
            if (race != null && !paused) race.resume();
        } else if (order.equals("roam") && race != null) {
            Snapshot car = player();
            race.close();
            race = null;
            roam(car.x(), car.y(), car.angle());
        } else if (order.startsWith("race ")) {
            enter(trackNumber(order.substring(5)));
        }
    }

    /** What comes from the network may be anything: -1 if it is not one of the tracks. */
    private static int trackNumber(String text) {
        try {
            int which = Integer.parseInt(text);
            return which >= 0 && which < Track.ALL.size() ? which : -1;
        } catch (NumberFormatException e) {
            return -1;
        }
    }

    /** From the street, only at the starting point; from inside a race, it starts again. */
    private void enter(int which) {
        if (which < 0) return;
        boolean again = race != null && Track.ALL.indexOf(race.track()) == which;
        if (!again && (race != null || near(roamer.snapshot()) != which)) return;
        close();
        paused = false;
        race = new Race(Track.ALL.get(which), BOTS, COUNTDOWN_MS);
        race.onPublish(publisher);
        race.usePit(pit);
        traffic.leaveFree(race.track());
        stage++;
    }

    private void roam(double x, double y, double angle) {
        roamer = new Competitor(0, new Car(City.RIO, x, y, angle));
        traffic.leaveFree(null);
        traffic.makeRoom(x, y);
        paused = false;
        stage++;
    }

    private static int near(Snapshot car) {
        for (int i = 0; i < Track.ALL.size(); i++) {
            Track.Point start = Track.ALL.get(i).startLine();
            if (Math.hypot(car.x() - start.x(), car.y() - start.y()) < REACH) return i;
        }
        return -1;
    }

    @Override
    public void close() {
        if (race != null) race.close(); // ends the bot threads
    }
}
