package blackout.race;

import java.util.ArrayList;
import java.util.List;
import java.util.Random;

/**
 * The city's traffic: cars, taxis, buses and police on patrol. Unlike the race bots, which have a
 * thread each, a single thread moves all of these: they are many, and each one does very little.
 */
final class Traffic {
    static final int VEHICLES = 240;
    private static final int POLICE = 12, BUSES = 16, TAXIS = 40;
    private static final double SIGHT = 1700; // vehicles beyond this are not sent to the browser
    private static final double BRAKES = 0.05, ENGINE = 0.022, TURN_SPEED = 1.25;
    private static final double SPACE = 9;    // between two vehicles in a queue
    // the traffic light, in steps of 16 ms: one street opens, then the other
    private static final int GREEN = 440, YELLOW = 90, CLOSED = 70, HALF_CYCLE = GREEN + YELLOW + CLOSED;

    private final Random random;
    private final List<Vehicle> vehicles = new ArrayList<>();
    private final Expressway expressway;
    private int clock;
    private Track race; // its route is left free, or null

    Traffic(int howMany, long seed) {
        random = new Random(seed);
        for (int i = 0; i < howMany; i++) {
            Vehicle.Kind kind = i < POLICE ? Vehicle.Kind.POLICE : i < POLICE + BUSES ? Vehicle.Kind.BUS
                    : i < POLICE + BUSES + TAXIS ? Vehicle.Kind.TAXI : Vehicle.Kind.CAR;
            Vehicle v = new Vehicle(i, kind, (kind == Vehicle.Kind.BUS ? 1.7 : 2) + random.nextDouble() * 0.7);
            relocate(v, Double.NaN, Double.NaN);
            vehicles.add(v);
        }
        expressway = new Expressway(howMany / 4, howMany, seed);
    }

    List<Vehicle> vehicles() {
        List<Vehicle> all = new ArrayList<>(vehicles);
        all.addAll(expressway.vehicles());
        return all;
    }

    /** One step for everyone. "player" is an obstacle like any other. */
    void step(Snapshot player) {
        clock++;
        for (Vehicle v : vehicles) drive(v, player);
        expressway.step(player);
    }

    /** During a race, the traffic uses every other street and waits before crossing the route. */
    void leaveFree(Track route) {
        race = route;
        expressway.open(route != Track.EXPRESSWAY);
        for (Vehicle v : vehicles) if (onRoute(v)) relocate(v, Double.NaN, Double.NaN);
    }

    private boolean onRoute(Vehicle v) {
        return race != null && (v.cleared && closed(v.column, v.row)
                || race.position(v.x(), v.y()).distanceToLine() < race.width() / 2 + v.halfLength() + 10);
    }

    /** A crossing on the route of the race. */
    private boolean closed(int column, int row) {
        return race != null && race.onAsphalt(City.VERTICAL[column], City.HORIZONTAL[row]);
    }

    /** Opens room around a car that has just appeared in the street. */
    void makeRoom(double x, double y) {
        for (Vehicle v : vehicles) if (Math.hypot(v.x() - x, v.y() - y) < 420) relocate(v, x, y);
        expressway.makeRoom(x, y);
    }

    /** The ones close enough to be seen, and the police wherever they are: they show on the map. */
    List<Vehicle.View> near(double x, double y) {
        List<Vehicle.View> seen = new ArrayList<>();
        for (Vehicle v : vehicles) {
            if (v.kind == Vehicle.Kind.POLICE || Math.hypot(v.x() - x, v.y() - y) < SIGHT) seen.add(v.view());
        }
        for (Vehicle v : expressway.vehicles()) if (Math.hypot(v.x() - x, v.y() - y) < 2 * SIGHT) seen.add(v.view());
        return seen;
    }

    /**
     * One digit for each crossing, row by row. Horizontal street: 0 green, 1 yellow.
     * Vertical street: 3 green, 4 yellow. 2 = red for both. 5 = a race passes here.
     */
    String lights() {
        StringBuilder text = new StringBuilder();
        for (int row = 0; row < City.HORIZONTAL.length; row++) {
            for (int column = 0; column < City.VERTICAL.length; column++) text.append(closed(column, row) ? 5 : light(column, row));
        }
        return text.toString();
    }

    private int light(int column, int row) {
        int t = (clock + (column * 5 + row * 3) % 8 * (HALF_CYCLE / 4)) % (2 * HALF_CYCLE);
        int phase = t % HALF_CYCLE < GREEN ? 0 : t % HALF_CYCLE < GREEN + YELLOW ? 1 : 2;
        return phase == 2 ? 2 : phase + (t < HALF_CYCLE ? 0 : 3);
    }

    private boolean green(Vehicle v) {
        return light(v.column, v.row) == (v.direction % 2 == 0 ? 0 : 3);
    }

    private void drive(Vehicle v, Snapshot player) {
        double before = v.speed, allowed = v.cruise;
        double toLine = v.inCrossing ? 0 : v.laneLength() - v.along; // to the start of the crossing
        if (!v.inCrossing && !v.cleared) {
            double stop = toLine - v.halfLength();
            if (stop < before * before / (2 * BRAKES) + 15) v.cleared = mayCross(v, stop);
            if (!v.cleared) allowed = Math.min(allowed, speedToStopIn(stop));
        }
        if (v.turn() != 0) {
            allowed = Math.min(allowed, Math.sqrt(TURN_SPEED * TURN_SPEED + 2 * BRAKES * Math.max(0, toLine)));
        }
        allowed = Math.min(allowed, speedToStopIn(spaceAhead(v)));
        boolean blocked = false;
        for (double d = 0; player != null && d < 100; d += 10) {
            double[] p = v.ahead(d + v.halfLength());
            if (Math.hypot(p[0] - player.x(), p[1] - player.y()) < 24) {
                allowed = Math.min(allowed, speedToStopIn(d - 14));
                blocked = true;
                break;
            }
        }
        if (v.shaken()) allowed = 0;

        v.speed = Math.max(0, Math.min(allowed, before + ENGINE));
        v.speed = Math.max(v.speed, before - 0.14); // even an emergency stop takes a moment
        v.braking = v.speed < before - 0.004 || v.speed < 0.05;
        impatience(v, blocked);
        v.along += v.speed;
        if (!v.inCrossing && v.along >= v.laneLength()) {
            v.along -= v.laneLength();
            v.inCrossing = true;
        } else if (v.inCrossing && v.along >= v.crossingLength()) {
            v.along -= v.crossingLength();
            v.inCrossing = v.cleared = false;
            v.direction = v.exit;
            v.column += Vehicle.DX[v.exit];
            v.row += Vehicle.DY[v.exit];
            chooseExit(v);
        }
        v.place();
    }

    static double speedToStopIn(double distance) {
        return distance <= 0 ? 0 : Math.sqrt(2 * BRAKES * distance);
    }

    /** Free path until the vehicle ahead, on this lane, in the crossing or on the lane after it. */
    private double spaceAhead(Vehicle v) {
        double smallest = Double.MAX_VALUE;
        for (Vehicle o : vehicles) {
            if (o == v) continue;
            double distance;
            boolean sameLane = o.column == v.column && o.row == v.row && o.direction == v.direction;
            if (sameLane && o.inCrossing == v.inCrossing) distance = o.along - v.along;
            else if (sameLane && o.inCrossing) distance = v.laneLength() - v.along + o.along;
            else if (v.cleared && onExitLane(v, o)) {
                distance = (v.inCrossing ? 0 : v.laneLength()) + v.crossingLength() - v.along + o.along;
            } else continue;
            if (distance < 0 || distance == 0 && o.number > v.number) continue;
            smallest = Math.min(smallest, distance - v.halfLength() - o.halfLength() - SPACE);
        }
        return smallest;
    }

    private static boolean onExitLane(Vehicle v, Vehicle o) {
        return !o.inCrossing && o.direction == v.exit
                && o.column == v.column + Vehicle.DX[v.exit] && o.row == v.row + Vehicle.DY[v.exit];
    }

    /** Green light, nobody in the way and room on the other side, so the crossing never jams. */
    private boolean mayCross(Vehicle v, double stop) {
        if (stop < -1 || !green(v) || closed(v.column, v.row)) return false;
        double room = exitLength(v) - length(v); // on the street it is going to, if everyone there stops
        for (Vehicle o : vehicles) {
            if (o == v) continue;
            boolean sameCrossing = o.column == v.column && o.row == v.row;
            if (onExitLane(v, o) || sameCrossing && o.cleared && o.exit == v.exit) room -= length(o);
            if (!sameCrossing || o.direction == v.direction) continue;
            boolean opposite = (o.direction + 2) % 4 == v.direction;
            boolean pathsMeet = !opposite || v.turn() == 3 || o.turn() == 3;
            if (o.cleared && pathsMeet) return false;
            // turning left gives way to whoever comes from the other side
            if (opposite && v.turn() == 3 && o.turn() != 3 && !o.inCrossing && !o.shaken()
                    && o.laneLength() - o.along < 230) return false;
        }
        return room >= 0;
    }

    /** What a vehicle takes up in a queue. */
    private static double length(Vehicle v) {
        return 2 * v.halfLength() + SPACE;
    }

    private static double exitLength(Vehicle v) {
        double[] line = Vehicle.DX[v.exit] != 0 ? City.VERTICAL : City.HORIZONTAL;
        int from = Vehicle.DX[v.exit] != 0 ? v.column : v.row, to = from + Vehicle.DX[v.exit] + Vehicle.DY[v.exit];
        return Math.abs(line[to] - line[from]) - 2 * Vehicle.STOP;
    }

    private void impatience(Vehicle v, boolean blocked) {
        if (v.honk > 0) v.honk--;
        boolean atGreen = !v.inCrossing && !v.cleared && green(v) && v.laneLength() - v.along < v.halfLength() + 20;
        v.waiting = v.speed < 0.05 && !v.shaken() && (blocked || atGreen) ? v.waiting + 1 : 0;
        if (blocked && v.waiting % 260 == 130) v.honk = 24;
        if (!blocked && v.waiting > 300 && v.turn() == 3) { // gave up turning left
            chooseExit(v);
            v.waiting = 0;
        }
    }

    /** Mostly straight on. There is always a way: every crossing has at least two streets. */
    private void chooseExit(Vehicle v) {
        for (int attempt = 0; ; attempt++) {
            int luck = random.nextInt(10);
            v.exit = (v.direction + (luck < 5 ? 0 : luck < 8 ? 1 : 3)) % 4;
            int column = v.column + Vehicle.DX[v.exit], row = v.row + Vehicle.DY[v.exit];
            // avoids the route of the race, unless there is no other way
            if (exists(column, row) && (attempt > 20 || !closed(column, row))) return;
        }
    }

    private static boolean exists(int column, int row) {
        return column >= 0 && row >= 0 && column < City.VERTICAL.length && row < City.HORIZONTAL.length;
    }

    /** Somewhere free, far from the given point. */
    private void relocate(Vehicle v, double x, double y) {
        v.settle();
        for (int attempt = 0; attempt < 500; attempt++) {
            v.column = random.nextInt(City.VERTICAL.length);
            v.row = random.nextInt(City.HORIZONTAL.length);
            v.direction = random.nextInt(4);
            if (!exists(v.column - Vehicle.DX[v.direction], v.row - Vehicle.DY[v.direction])) continue;
            chooseExit(v);
            v.along = v.halfLength() + random.nextDouble() * (v.laneLength() - 2 * v.halfLength() - 10);
            v.place();
            boolean free = vehicles.stream().allMatch(o -> o == v
                    || Math.hypot(o.x() - v.x(), o.y() - v.y()) > v.halfLength() + o.halfLength() + 30);
            if (free && !onRoute(v) && !(Math.hypot(v.x() - x, v.y() - y) < 500)) return; // NaN = anywhere
        }
    }
}
