package blackout.race;

import java.util.ArrayList;
import java.util.List;

/** The open world: a grid of side streets, the wider avenues of two races and the expressway of the third. */
public final class City implements Ground {
    /** From one point to another, in a straight line. */
    public record Street(double x1, double y1, double x2, double y2) { }

    public static final double STREET_WIDTH = 180;
    // the car stops at the curb, before the parked cars
    private static final double STREET_LIMIT = STREET_WIDTH / 2 - 12;

    /** Where the streets are. Every vertical one crosses every horizontal one. */
    static final double[] VERTICAL = {-600, 160, 920, 1680, 2390, 3100, 3960, 4720};
    static final double[] HORIZONTAL = {-1545, -1010, -475, 60, 595, 1130, 1665, 2200};

    /** The streets that lead up to the expressway. */
    private static final double[] RAMPS = {160, 1680, 3960};

    public static final City RIO = new City();

    private final List<Street> streets = new ArrayList<>(), ramps = new ArrayList<>(), all = new ArrayList<>();

    private City() {
        double left = VERTICAL[0], right = VERTICAL[VERTICAL.length - 1];
        double top = HORIZONTAL[0], bottom = HORIZONTAL[HORIZONTAL.length - 1];
        for (double x : VERTICAL) streets.add(new Street(x, top, x, bottom));
        for (double y : HORIZONTAL) streets.add(new Street(left, y, right, y));
        for (double x : RAMPS) ramps.add(new Street(x, Track.EXPRESSWAY.startLine().y(), x, top));
        all.addAll(streets);
        all.addAll(ramps);
    }

    public List<Street> streets() { return List.copyOf(streets); }
    public List<Street> ramps() { return List.copyOf(ramps); }

    @Override
    public boolean onAsphalt(double x, double y) {
        for (Street s : all) if (distance(s, x, y) <= STREET_WIDTH / 2) return true;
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
        for (Street s : all) {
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
