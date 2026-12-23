package blackout.race;

import java.util.ArrayList;
import java.util.List;
import java.util.Random;

/**
 * The traffic of the expressway. There are no crossings and everybody goes the same way, so each
 * vehicle keeps to its lane and only watches the one ahead. The lanes on the right are slower.
 */
final class Expressway {
    private static final Track ROAD = Track.EXPRESSWAY;
    private static final int LANES = 6;
    private static final double ENGINE = 0.025, SPACE = 50; // the inside of a bend is shorter: needs slack

    private final Random random;
    private final List<Vehicle> vehicles = new ArrayList<>();
    private boolean open = true;

    /** "first" is the number of the first vehicle: the ones before it are in the city. */
    Expressway(int howMany, int first, long seed) {
        random = new Random(seed);
        for (int i = 0; i < howMany; i++) {
            int lane = i % LANES;
            Vehicle.Kind kind = lane == LANES - 1 && i % 4 == 1 ? Vehicle.Kind.BUS : i % 5 == 2 ? Vehicle.Kind.TAXI : Vehicle.Kind.CAR;
            Vehicle v = new Vehicle(first + i, kind, 5.2 - lane * 0.35 + random.nextDouble() * 0.4);
            v.column = lane;
            vehicles.add(v);
            relocate(v, Double.NaN, Double.NaN);
        }
    }

    /** During a race on the expressway, nobody else uses it. */
    void open(boolean open) {
        this.open = open;
    }

    List<Vehicle> vehicles() {
        return open ? vehicles : List.of();
    }

    void step(Snapshot player) {
        if (open) for (Vehicle v : vehicles) drive(v, player);
    }

    void makeRoom(double x, double y) {
        for (Vehicle v : vehicles) if (Math.hypot(v.x() - x, v.y() - y) < 420) relocate(v, x, y);
    }

    private void drive(Vehicle v, Snapshot player) {
        double before = v.speed;
        double allowed = Math.min(v.cruise, Traffic.speedToStopIn(spaceAhead(v)));
        boolean blocked = false;
        for (double d = 0; player != null && d < 320; d += 12) {
            double[] p = pointAt(v, d + v.halfLength());
            if (Math.hypot(p[0] - player.x(), p[1] - player.y()) < 24) {
                // behind a moving car it only keeps the distance
                double itsSpeed = Math.max(0, player.speed() * Math.cos(player.angle() - p[2]));
                allowed = Math.min(allowed, itsSpeed + Traffic.speedToStopIn(d - 24));
                blocked = true;
                break;
            }
        }
        if (v.shaken()) allowed = 0;
        v.speed = Math.max(0, Math.max(Math.min(allowed, before + ENGINE), before - 0.14));
        v.braking = v.speed < before - 0.004 || v.speed < 0.05;
        if (v.honk > 0) v.honk--;
        v.waiting = blocked && v.speed < 0.05 ? v.waiting + 1 : 0;
        if (v.waiting % 260 == 130) v.honk = 24;
        v.along = (v.along + v.speed) % ROAD.length();
        v.place(pointAt(v, 0));
    }

    private double spaceAhead(Vehicle v) {
        double smallest = Double.MAX_VALUE;
        for (Vehicle o : vehicles) {
            if (o == v || o.column != v.column) continue;
            double distance = (o.along - v.along + ROAD.length()) % ROAD.length();
            smallest = Math.min(smallest, distance - v.halfLength() - o.halfLength() - SPACE);
        }
        return smallest;
    }

    /** {x, y, angle} on its lane, a certain distance ahead. */
    private static double[] pointAt(Vehicle v, double distance) {
        double here = v.along + distance;
        Track.Point p = ROAD.pointAt(here), before = ROAD.pointAt(here - 30), after = ROAD.pointAt(here + 30);
        double angle = Math.atan2(after.y() - before.y(), after.x() - before.x());
        double side = (v.column + 0.5 - LANES / 2.0) * ROAD.width() / LANES;
        return new double[] {p.x() - Math.sin(angle) * side, p.y() + Math.cos(angle) * side, angle};
    }

    private void relocate(Vehicle v, double x, double y) {
        v.settle();
        for (int attempt = 0; attempt < 200; attempt++) {
            v.along = random.nextDouble() * ROAD.length();
            v.place(pointAt(v, 0));
            boolean free = vehicles.stream().allMatch(o -> o == v || o.column != v.column
                    || Math.abs(Math.IEEEremainder(o.along - v.along, ROAD.length())) > v.halfLength() + o.halfLength() + 2 * SPACE);
            if (free && !(Math.hypot(v.x() - x, v.y() - y) < 600)) break; // NaN = anywhere
        }
        v.speed = v.cruise;
    }
}
