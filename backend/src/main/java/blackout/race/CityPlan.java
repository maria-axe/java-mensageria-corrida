package blackout.race;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * What stands in the city: buildings, lampposts, trees, parked cars. It is drawn by lot once, always
 * the same way. The server needs it for the collisions and the browser to draw: both use this list.
 */
public final class CityPlan {
    /** "poles" and "rows" are windows along the front and the side. "front" is 0, or 1 or -1: the side of the avenue it faces. */
    public record Building(double x, double y, double spin, int poles, int rows, int floors,
                           double seed, boolean shops, int front, int dice) {
        // on the plan every building is parallel to the streets
        private boolean sideways() { return Math.abs(Math.sin(spin)) > 0.5; }
        double halfWidth() { return (sideways() ? rows : poles) * WINDOW / 2; }
        double halfDepth() { return (sideways() ? poles : rows) * WINDOW / 2; }
    }

    /** A LAMPPOST falls when it is hit; the others hold. A LIGHT is the post of a traffic light, and a SIGN one of the two of a road sign. */
    public enum Kind {
        LAMPPOST(1.5), TREE(2.6), PALM(2.6), LIGHT(2), SIGN(2), PARKED(0), PATROL(0);

        final double radius;

        Kind(double radius) {
            this.radius = radius;
        }

        boolean car() { return this == PARKED || this == PATROL; }
    }

    /** "size" is the arm of a lamppost, the height of a palm, the scale of a tree or the crossing of a traffic light. */
    public record Prop(int id, Kind kind, double x, double y, double spin, double size, int color) { }

    /** From the asphalt to the line of lampposts and trees. */
    static final double CURB = 54;
    private static final double WINDOW = 28;
    private static final double FRONTAGE = 64; // minimum distance between the asphalt and a building
    private static final double HALF = Track.ASPHALT_WIDTH / 2, STREET = City.STREET_WIDTH / 2;
    private static final double SHORE = 2200 + HALF; // the lower edge of the avenue by the sea
    private static final List<Track> AVENUES = List.of(Track.SHORE, Track.UPTOWN);
    private static final Track.Point TOWER = new Track.Point(450, -3180);
    private static final double[][] VIADUCTS = {{2100, -2850, 3900, 58}, {2400, -4300, 58, 1400}}; // x, y and half of each side
    private static final int WARM = 0xffb765, COLD = 0xe4ecff;
    private static final int[] CAR_COLORS = {0x8d9096, 0x1c1e22, 0xb8b2a6, 0x5d1f1f, 0x26384f, 0xc9ccd0};
    private static final double RAMP_FOOT = -1640; // from there up, the lamps are those of the expressway (elevation.ts)
    private static final double CELL = 260;

    private final List<City.Street> streets, ramps, all;
    private List<Building> buildings = new ArrayList<>();
    private List<Prop> props = new ArrayList<>();
    // the city cut into squares: a car only asks about what is in its own
    private final Map<Long, List<Building>> buildingsAt = new HashMap<>();
    private final Map<Long, List<Prop>> propsAt = new HashMap<>();

    CityPlan(List<City.Street> streets, List<City.Street> ramps) {
        this.streets = streets;
        this.ramps = ramps;
        all = new ArrayList<>(streets);
        all.addAll(ramps);
        firstRow();
        restOfTheBlocks();
        lampposts();
        palms();
        trees();
        parkedCars();
        trafficLights();
        roadSigns();
        for (Building b : buildings) {
            spread(buildingsAt, b, b.x(), b.y(), b.halfWidth() + City.WALL_GAP, b.halfDepth() + City.WALL_GAP);
        }
        for (Prop p : props) spread(propsAt, p, p.x(), p.y(), 45, 45);
        buildings = List.copyOf(buildings); // from here on nothing changes, so every thread may read it
        props = List.copyOf(props);
    }

    List<Building> buildings() { return buildings; }
    List<Prop> props() { return props; }
    List<Building> buildingsNear(double x, double y) { return buildingsAt.getOrDefault(cell(x, y), List.of()); }
    List<Prop> propsNear(double x, double y) { return propsAt.getOrDefault(cell(x, y), List.of()); }

    private static long cell(double x, double y) {
        return (long) Math.floor(x / CELL) * 100_000 + (long) Math.floor(y / CELL);
    }

    private static <T> void spread(Map<Long, List<T>> map, T thing, double x, double y, double halfWidth, double halfDepth) {
        for (double i = Math.floor((x - halfWidth) / CELL); i <= Math.floor((x + halfWidth) / CELL); i++) {
            for (double j = Math.floor((y - halfDepth) / CELL); j <= Math.floor((y + halfDepth) / CELL); j++) {
                map.computeIfAbsent(cell((i + 0.5) * CELL, (j + 0.5) * CELL), k -> new ArrayList<>()).add(thing);
            }
        }
    }

    /** From 0 to 1, always the same for the same number. */
    static double lot(double i) {
        double x = StrictMath.sin(i * 127.1) * 43758.5453; // the same digits on every machine
        return x - Math.floor(x);
    }

    private static double toAvenues(double x, double y) {
        double smallest = Double.MAX_VALUE;
        for (Track t : AVENUES) smallest = Math.min(smallest, t.position(x, y).distanceToLine());
        return smallest;
    }

    // ---- buildings ----

    /** Facing the avenues, with shops below. */
    private void firstRow() {
        int n = 0;
        for (Track track : AVENUES) for (Stretch s : stretches(track)) {
            if (s.length < 200) continue; // on the corners they come from the filling below
            for (double along = -300; along < s.length + 300; along += 8) for (int side = -1; side <= 1; side += 2) {
                n++;
                double d = HALF + FRONTAGE + 2 * WINDOW + 2;
                Track.Point p = s.beside(along, d * side);
                build(new Building(p.x(), p.y(), -s.angle, lot(n) < 0.45 ? 4 : 8, 4,
                        4 + (int) (Math.pow(lot(n + 0.2), 1.5) * 10), lot(n + 0.8), true, side, n));
            }
        }
    }

    /** The large ones first, then smaller ones in the gaps. */
    private void restOfTheBlocks() {
        int n = 100_000;
        int[][] rounds = {{8, 60, 1}, {4, 40, 1}, {4, 90, 0}}; // windows, step, with shops
        for (int[] round : rounds) {
            for (double x = -1800; x <= 6000; x += round[1]) for (double y = -4400; y < SHORE; y += round[1]) {
                n++;
                boolean shops = round[2] == 1, near = Math.abs(x - 2100) < 3100 && y > -3900;
                if (shops != near) continue;
                int floors = 4 + (int) (Math.pow(lot(n + 0.2), 2) * 13)
                        + (y < -1850 ? 7 + (int) (lot(n + 0.4) * 12) : y < 0 ? 4 : 0);
                build(new Building(x, y, lot(n) < 0.5 ? 0 : Math.PI / 2, round[0], 4, floors, lot(n + 0.8), shops, 0, n));
            }
        }
    }

    private void build(Building b) {
        double w = b.halfWidth(), d = b.halfDepth(), r = Math.hypot(w, d);
        if (b.y() + d > SHORE - 150 || !clearOfStreets(b.x(), b.y(), w, d)) return;
        for (Building o : buildings) {
            if (Math.abs(o.x() - b.x()) < o.halfWidth() + w + 1 && Math.abs(o.y() - b.y()) < o.halfDepth() + d + 1) return;
        }
        if (Track.EXPRESSWAY.position(b.x(), b.y()).distanceToLine() < Track.EXPRESSWAY.width() / 2 + r + 26) return;
        if (Math.hypot(b.x() - TOWER.x(), b.y() - TOWER.y()) < 330) return;
        for (double[] v : VIADUCTS) if (Math.abs(b.x() - v[0]) < v[2] + r + 8 && Math.abs(b.y() - v[1]) < v[3] + r + 8) return;
        for (double i = -1; i <= 1; i++) for (double j = -1; j <= 1; j++) {
            if (toAvenues(b.x() + i * w, b.y() + j * d) < HALF + FRONTAGE - 4) return;
        }
        // at the end of the straight everything is low, so the hill with the statue shows
        int floors = b.x() > 3350 && b.y() > 1300 ? Math.min(b.floors(), 3) : b.floors();
        buildings.add(new Building(b.x(), b.y(), b.spin(), b.poles(), b.rows(), floors, b.seed(), b.shops(), b.front(), b.dice()));
    }

    private boolean clearOfStreets(double x, double y, double halfWidth, double halfDepth) {
        double gap = STREET + 22;
        for (City.Street s : all) {
            if (x + halfWidth > s.x1() - (vertical(s) ? gap : STREET) && x - halfWidth < s.x2() + (vertical(s) ? gap : STREET)
                    && y + halfDepth > Math.min(s.y1(), s.y2()) - (vertical(s) ? STREET : gap)
                    && y - halfDepth < Math.max(s.y1(), s.y2()) + (vertical(s) ? STREET : gap)) return false;
        }
        return true;
    }

    // ---- what stands on the sidewalks ----

    private void add(Kind kind, double x, double y, double spin, double size, int color) {
        props.add(new Prop(props.size(), kind, x, y, spin, size, color));
    }

    private void lampposts() {
        double along = 60;
        int side = 1;
        for (Track track : AVENUES) for (Stretch s : stretches(track)) {
            for (; along < s.length; along += 150) {
                Track.Point p = s.beside(along, (HALF + CURB) * side);
                if (toAvenues(p.x(), p.y()) > HALF + CURB - 3 && !onStreet(p.x(), p.y(), 4)) {
                    add(Kind.LAMPPOST, p.x(), p.y(), Math.atan2(Math.cos(s.angle) * side, Math.sin(s.angle) * side), 62,
                            lot(props.size()) < 0.8 ? WARM : COLD);
                }
                side = -side;
            }
            along -= s.length;
        }
        for (City.Street s : all) {
            boolean ramp = ramps.contains(s);
            int hand = 1;
            for (double a = ramp ? RAMP_FOOT : from(s) + 120; a < until(s) - 60; a += 170) {
                hand = -hand;
                double d = (STREET + 13) * hand, x = vertical(s) ? s.x1() + d : a, y = vertical(s) ? a : s.y1() + d;
                if (toAvenues(x, y) < HALF + CURB + 20 || crosses(x, y, s)) continue;
                double spin = vertical(s) ? (hand > 0 ? Math.PI : 0) : hand * Math.PI / 2;
                add(Kind.LAMPPOST, x, y, spin, 40, lot(props.size()) < 0.8 ? WARM : COLD);
            }
        }
        for (double x = -600; x < 4800; x += 210) add(Kind.LAMPPOST, x, SHORE + 122, -Math.PI / 2, 40, 0xeaf0ff); // turned to the sand
    }

    private void palms() {
        for (int i = 0; i < 70; i++) {
            add(Kind.PALM, -700 + i * 82 + lot(i) * 30, SHORE + (i % 2 == 1 ? 74 : 98) + lot(i + 99) * 14,
                    lot(i + 21) * Math.PI * 2, 70 + lot(i + 7) * 35, 0);
        }
    }

    private void trees() {
        int i = 0;
        for (Track track : AVENUES) for (Stretch s : stretches(track)) {
            int steps = (int) (s.length / 130);
            for (int k = 0; k < steps; k++) for (int side = -1; side <= 1; side += 2) {
                i++;
                Track.Point p = s.beside((k + 0.5) / steps * s.length, (HALF + CURB) * side);
                if (lot(i) < 0.35 || p.y() > SHORE - 20 || toAvenues(p.x(), p.y()) < HALF + CURB - 4 || onStreet(p.x(), p.y(), 14)) continue;
                if (props.stream().anyMatch(o -> Math.hypot(o.x() - p.x(), o.y() - p.y()) < 12)) continue; // a lamppost is there
                add(Kind.TREE, p.x(), p.y(), lot(i + 4) * 6, 0.75 + lot(i + 2) * 0.35, 0);
            }
        }
    }

    /** On the side streets, half on the sidewalk. Now and then, a police car watches a corner. */
    private void parkedCars() {
        double away = STREET + 4;
        int n = 0;
        for (City.Street s : all) {
            double spin = vertical(s) ? Math.PI / 2 : 0;
            for (Track track : AVENUES) {
                boolean inside = track.position(at(s, from(s))[0], at(s, from(s))[1]).distanceToLine() < HALF + CURB;
                for (double a = from(s) + 6; a <= until(s); a += 6) {
                    double[] p = at(s, a);
                    if (track.position(p[0], p[1]).distanceToLine() < HALF + CURB == inside) continue;
                    inside = !inside;
                    if (lot(++n) < 0.16) park(Kind.PATROL, s, a + (inside ? -45 : 45), away, spin, 0xffffff);
                }
            }
            if (ramps.contains(s)) continue;
            for (double a = from(s); a <= until(s); a += 30) {
                n++;
                double[] p = at(s, a);
                if (toAvenues(p[0], p[1]) < HALF + CURB + 40 || crosses(p[0], p[1], s) || lot(n) > 0.3) continue;
                double side = lot(n + 0.5) < 0.5 ? -away : away;
                park(Kind.PARKED, s, a, side, spin + (side > 0 ? Math.PI : 0), CAR_COLORS[n % CAR_COLORS.length]);
            }
        }
    }

    private void park(Kind kind, City.Street s, double along, double side, double spin, int color) {
        double[] p = at(s, along);
        double x = p[0] + (vertical(s) ? side : 0), y = p[1] + (vertical(s) ? 0 : side);
        // neither inside another parked car nor over a post
        for (Prop o : props) if (Math.hypot(o.x() - x, o.y() - y) < (o.kind().car() ? 40 : 22)) return;
        add(kind, x, y, spin, 1, color);
    }

    /** On the far side of the crossing, for each direction that arrives there. */
    private void trafficLights() {
        int crossing = -1;
        for (double row : City.HORIZONTAL) for (double column : City.VERTICAL) for (int d = 0; d < 4; d++) {
            if (d == 0) crossing++;
            int dx = Vehicle.DX[d], dy = Vehicle.DY[d];
            double x = column - dx * 200, y = row - dy * 200; // where the vehicles come from
            if (dx != 0 ? x < City.VERTICAL[0] || x > City.VERTICAL[City.VERTICAL.length - 1]
                    : y < City.HORIZONTAL[0] || y > City.HORIZONTAL[City.HORIZONTAL.length - 1]) continue;
            boolean avenue = toAvenues(column, row) < 60;
            boolean across = toAvenues(column + dy * 200, row + dx * 200) < 60 || toAvenues(column - dy * 200, row - dx * 200) < 60;
            double ahead = across ? 130 : 98, side = avenue ? 160 : 100;
            if (row + dy * ahead + dx * side > SHORE) side = -side;
            // where an avenue bends, the usual place is on the asphalt: farther to the side, then
            while (onRoad(column + dx * ahead - dy * side, row + dy * ahead + dx * side)) side += Math.signum(side) * 5;
            add(Kind.LIGHT, column + dx * ahead - dy * side, row + dy * ahead + dx * side, Math.atan2(dy, dx), crossing, 0);
        }
    }

    /** Two posts, one on each side, for the green signs that hang over the avenues. */
    private void roadSigns() {
        for (Track track : AVENUES) for (Stretch s : stretches(track)) {
            if (s.length < 480) continue;
            double along = s.length * 0.5 + 175;
            while (onRoad(s.beside(along, HALF + CURB)) || onRoad(s.beside(along, -HALF - CURB))) along += 5;
            for (int side = -1; side <= 1; side += 2) {
                Track.Point p = s.beside(along, (HALF + CURB) * side);
                add(Kind.SIGN, p.x(), p.y(), s.angle, 1, 0);
            }
        }
    }

    // ---- measures ----

    private record Stretch(Track.Point from, double length, double angle) {
        Track.Point beside(double along, double side) {
            return new Track.Point(from.x() + Math.cos(angle) * along - Math.sin(angle) * side,
                    from.y() + Math.sin(angle) * along + Math.cos(angle) * side);
        }
    }

    private static List<Stretch> stretches(Track track) {
        List<Stretch> list = new ArrayList<>();
        for (int i = 0; i < track.line().size(); i++) {
            Track.Point a = track.line().get(i), b = track.line().get((i + 1) % track.line().size());
            double length = Math.hypot(b.x() - a.x(), b.y() - a.y());
            if (length > 0) list.add(new Stretch(a, length, Math.atan2(b.y() - a.y(), b.x() - a.x())));
        }
        return list;
    }

    private static boolean vertical(City.Street s) { return s.x1() == s.x2(); }
    private static double from(City.Street s) { return vertical(s) ? s.y1() : s.x1(); }
    private static double until(City.Street s) { return vertical(s) ? s.y2() : s.x2(); }
    private static double[] at(City.Street s, double along) {
        return vertical(s) ? new double[] {s.x1(), along} : new double[] {along, s.y1()};
    }

    private boolean onStreet(double x, double y, double slack) {
        for (City.Street s : all) {
            double along = vertical(s) ? y : x, across = Math.abs(vertical(s) ? x - s.x1() : y - s.y1());
            if (across < STREET + slack && along > from(s) - STREET - slack && along < until(s) + STREET + slack) return true;
        }
        return false;
    }

    private boolean onRoad(Track.Point p) { return onRoad(p.x(), p.y()); }

    private boolean onRoad(double x, double y) {
        return toAvenues(x, y) < HALF + 12 || onStreet(x, y, 5);
    }

    /** Near a corner with another street. */
    private boolean crosses(double x, double y, City.Street mine) {
        for (City.Street s : streets) {
            if (vertical(s) != vertical(mine) && Math.abs(vertical(s) ? x - s.x1() : y - s.y1()) < STREET + 34) return true;
        }
        return false;
    }
}
