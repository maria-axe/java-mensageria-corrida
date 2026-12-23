package blackout.race;

import java.util.ArrayList;
import java.util.List;

/** The open world: streets, sidewalks, the gaps between the buildings and the beach. Only what is built stops a car. */
public final class City implements Ground {
    /** From one point to another, in a straight line. */
    public record Street(double x1, double y1, double x2, double y2) { }

    public static final double STREET_WIDTH = 180;
    // on a ramp, the car stops at the low wall
    private static final double STREET_LIMIT = STREET_WIDTH / 2 - 12;

    /** Where the streets are. Every vertical one crosses every horizontal one. */
    static final double[] VERTICAL = {-600, 160, 920, 1680, 2390, 3100, 3960, 4720};
    static final double[] HORIZONTAL = {-1545, -1010, -475, 60, 595, 1130, 1665, 2200};

    /** The streets that lead up to the expressway. */
    private static final double[] RAMPS = {160, 1680, 3960};

    /** The sand between the promenade and the sea. It is open along its whole length. */
    public record Beach(double x1, double y1, double x2, double y2) { }

    public static final Beach BEACH = new Beach(-560, 2440, 4680, 2700);

    /** How close the circles of a car get to a wall. */
    static final double WALL_GAP = 11;

    /** Open ground: a car may go anywhere inside one of these, except through what is built there. */
    private record Area(double x1, double y1, double x2, double y2) { }

    private static final List<Area> OPEN = List.of(
            new Area(-1500, -1700, 5300, BEACH.y1()),
            // overlaps the promenade, so there is no gap; and the nose of the car may go past the edge of the water
            new Area(BEACH.x1(), BEACH.y1() - 40, BEACH.x2(), BEACH.y2() + 9));

    public static final City RIO = new City();

    private final List<Street> streets = new ArrayList<>(), ramps = new ArrayList<>(), all = new ArrayList<>();
    private final CityPlan plan;

    private City() {
        double left = VERTICAL[0], right = VERTICAL[VERTICAL.length - 1];
        double top = HORIZONTAL[0], bottom = HORIZONTAL[HORIZONTAL.length - 1];
        for (double x : VERTICAL) streets.add(new Street(x, top, x, bottom));
        for (double y : HORIZONTAL) streets.add(new Street(left, y, right, y));
        for (double x : RAMPS) ramps.add(new Street(x, Track.EXPRESSWAY.startLine().y(), x, top));
        all.addAll(streets);
        all.addAll(ramps);
        plan = new CityPlan(streets, ramps);
    }

    public List<Street> streets() { return List.copyOf(streets); }
    public List<Street> ramps() { return List.copyOf(ramps); }

    public List<CityPlan.Building> buildings() { return plan.buildings(); }
    public List<CityPlan.Prop> props() { return plan.props(); }
    List<CityPlan.Prop> propsNear(double x, double y) { return plan.propsNear(x, y); }

    @Override
    public boolean firm(double x, double y) {
        return y < BEACH.y1();
    }

    @Override
    public boolean onAsphalt(double x, double y) {
        for (Street s : all) if (distance(s, x, y) <= STREET_WIDTH / 2) return true;
        for (Track t : Track.ALL) if (t.onAsphalt(x, y)) return true;
        return false;
    }

    @Override
    public Wall wall(double x, double y) {
        Wall edge = edge(x, y);
        return edge != null ? edge : building(x, y);
    }

    /** The end of the open ground. Its pieces overlap: being inside one of them is enough. */
    private Wall edge(double x, double y) {
        Wall closest = null;
        double smallest = Double.MAX_VALUE;
        for (Area a : OPEN) {
            double cx = closest(x, a.x1(), a.x2()), cy = closest(y, a.y1(), a.y2());
            double excess = Math.hypot(x - cx, y - cy);
            if (excess == 0) return null;
            if (excess < smallest) {
                smallest = excess;
                closest = new Wall(cx, cy, (x - cx) / excess, (y - cy) / excess);
            }
        }
        for (Street s : ramps) {
            double distance = distance(s, x, y), excess = distance - STREET_LIMIT;
            if (excess <= 0) return null;
            if (excess < smallest) {
                smallest = excess;
                double cx = closest(x, s.x1(), s.x2()), cy = closest(y, s.y1(), s.y2());
                double nx = (x - cx) / distance, ny = (y - cy) / distance;
                closest = new Wall(cx + nx * STREET_LIMIT, cy + ny * STREET_LIMIT, nx, ny);
            }
        }
        Wall wall = Track.EXPRESSWAY.wall(x, y); // the avenues are inside the open ground
        if (wall == null || Math.hypot(x - wall.x(), y - wall.y()) < smallest) return wall;
        return closest;
    }

    private Wall building(double x, double y) {
        for (CityPlan.Building b : plan.buildingsNear(x, y)) {
            double w = b.halfWidth(), d = b.halfDepth();
            double cx = closest(x, b.x() - w, b.x() + w), cy = closest(y, b.y() - d, b.y() + d);
            double away = Math.hypot(x - cx, y - cy);
            if (away >= WALL_GAP - 1e-6) continue;
            if (away > 0) {
                double nx = (cx - x) / away, ny = (cy - y) / away;
                return new Wall(cx - nx * WALL_GAP, cy - ny * WALL_GAP, nx, ny);
            }
            // already inside: out through the closest face
            double sideX = Math.signum(x - b.x() + 1e-9), sideY = Math.signum(y - b.y() + 1e-9);
            return w - Math.abs(x - b.x()) < d - Math.abs(y - b.y())
                    ? new Wall(b.x() + sideX * (w + WALL_GAP), y, -sideX, 0)
                    : new Wall(x, b.y() + sideY * (d + WALL_GAP), 0, -sideY);
        }
        return null;
    }

    private static double distance(Street s, double x, double y) {
        return Math.hypot(x - closest(x, s.x1(), s.x2()), y - closest(y, s.y1(), s.y2()));
    }

    // every street is horizontal or vertical, so each axis can be solved on its own
    private static double closest(double v, double from, double until) {
        return Math.max(from, Math.min(until, v));
    }
}
