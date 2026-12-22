package blackout.race;

import java.util.ArrayList;
import java.util.List;

/** The open world: a grid of side streets, plus the wider avenues where the races happen. */
public final class City implements Ground {
    /** From one point to another, in a straight line. */
    public record Street(double x1, double y1, double x2, double y2) { }

    public static final double STREET_WIDTH = 130;
    // the car stops at the curb, before the parked cars
    private static final double STREET_LIMIT = STREET_WIDTH / 2 - 12;

    /** Where the streets are. Every vertical one crosses every horizontal one. */
    static final double[] VERTICAL = {-400, 300, 1000, 1700, 2350, 3000, 3800, 4500};
    static final double[] HORIZONTAL = {-1125, -650, -175, 300, 775, 1250, 1725, 2200};

    public static final City RIO = new City();

    private final List<Street> streets = new ArrayList<>();

    private City() {
        double left = VERTICAL[0], right = VERTICAL[VERTICAL.length - 1];
        double top = HORIZONTAL[0], bottom = HORIZONTAL[HORIZONTAL.length - 1];
        for (double x : VERTICAL) streets.add(new Street(x, top, x, bottom));
        for (double y : HORIZONTAL) streets.add(new Street(left, y, right, y));
    }

    public List<Street> streets() { return List.copyOf(streets); }

    @Override
    public boolean onAsphalt(double x, double y) {
        for (Street s : streets) if (distance(s, x, y) <= STREET_WIDTH / 2) return true;
        for (Track t : Track.ALL) if (t.onAsphalt(x, y)) return true;
        return false;
    }

    /** Streets and avenues overlap: being inside one of them is enough. */
    @Override
    public Wall wall(double x, double y) {
        Wall closest = null;
        double smallest = Double.MAX_VALUE;
        for (Track t : Track.ALL) {
            Wall wall = t.wall(x, y);
            if (wall == null) return null;
            double excess = Math.hypot(x - wall.x(), y - wall.y());
            if (excess < smallest) {
                smallest = excess;
                closest = wall;
            }
        }
        for (Street s : streets) {
            double distance = distance(s, x, y), excess = distance - STREET_LIMIT;
            if (excess <= 0) return null;
            if (excess < smallest) {
                smallest = excess;
                double cx = closest(x, s.x1(), s.x2()), cy = closest(y, s.y1(), s.y2());
                double nx = (x - cx) / distance, ny = (y - cy) / distance;
                closest = new Wall(cx + nx * STREET_LIMIT, cy + ny * STREET_LIMIT, nx, ny);
            }
        }
        return closest;
    }

    private static double distance(Street s, double x, double y) {
        return Math.hypot(x - closest(x, s.x1(), s.x2()), y - closest(y, s.y1(), s.y2()));
    }

    // every street is horizontal or vertical, so each axis can be solved on its own
    private static double closest(double v, double from, double until) {
        return Math.max(from, Math.min(until, v));
    }
}
