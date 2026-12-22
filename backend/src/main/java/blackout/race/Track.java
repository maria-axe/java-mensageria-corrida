package blackout.race;

import java.util.ArrayList;
import java.util.List;

/**
 * The route through the city streets: a closed centre line. Everything up to half a
 * width from that line is road. Straights connect the corners, and each corner is rounded.
 */
public final class Track {
    public static final double ASPHALT_WIDTH = 160;
    /** How much sidewalk there is between the road and the buildings. */
    public static final double RUNOFF = 45;
    public static final int WIDTH = 4200, HEIGHT = 2600;

    public record Point(double x, double y) { }

    /** Where a place is in relation to the track. */
    public record Position(double distanceToLine, double progress) { }

    private static final Point START_LINE = new Point(1300, 2200);
    // city corners; the bottom avenue runs along the beach
    private static final double[][] CORNERS = {
        {3800, 2200}, {3800, 1250}, {3000, 1250}, {3000, 300}, {1700, 300}, {1700, 1250},
        {1000, 1250}, {1000, 300}, {300, 300}, {300, 2200}};

    private static final List<Point> LINE = draw();
    private static final double[] ACCUMULATED = new double[LINE.size() + 1];
    static {
        for (int i = 0; i < LINE.size(); i++) {
            Point a = LINE.get(i), b = LINE.get((i + 1) % LINE.size());
            ACCUMULATED[i + 1] = ACCUMULATED[i] + Math.hypot(b.x() - a.x(), b.y() - a.y());
        }
    }

    private Track() { }

    public static List<Point> line() { return LINE; }
    public static Point startLine() { return START_LINE; }
    public static double length() { return ACCUMULATED[LINE.size()]; }

    public static boolean onAsphalt(double x, double y) {
        return position(x, y).distanceToLine() <= ASPHALT_WIDTH / 2;
    }

    /** Looks for the closest stretch of the centre line. */
    public static Position position(double x, double y) {
        double smallest = Double.MAX_VALUE, progress = 0;
        for (int i = 0; i < LINE.size(); i++) {
            Point a = LINE.get(i), b = LINE.get((i + 1) % LINE.size());
            double dx = b.x() - a.x(), dy = b.y() - a.y();
            double size = dx * dx + dy * dy;
            if (size == 0) continue;
            double t = Math.max(0, Math.min(1, ((x - a.x()) * dx + (y - a.y()) * dy) / size));
            double distance = Math.hypot(x - a.x() - t * dx, y - a.y() - t * dy);
            if (distance < smallest) {
                smallest = distance;
                progress = ACCUMULATED[i] + t * Math.sqrt(size);
            }
        }
        return new Position(smallest, progress);
    }

    /** The point on the centre line after moving "progress" from the start. */
    public static Point pointAt(double progress) {
        double rest = ((progress % length()) + length()) % length();
        int i = 0;
        while (ACCUMULATED[i + 1] < rest) i++;
        Point a = LINE.get(i), b = LINE.get((i + 1) % LINE.size());
        double t = (rest - ACCUMULATED[i]) / (ACCUMULATED[i + 1] - ACCUMULATED[i]);
        return new Point(a.x() + (b.x() - a.x()) * t, a.y() + (b.y() - a.y()) * t);
    }

    private static List<Point> draw() {
        List<Point> points = new ArrayList<>();
        points.add(START_LINE);
        for (int i = 0; i < CORNERS.length; i++) {
            double[] before = CORNERS[(i + CORNERS.length - 1) % CORNERS.length];
            double[] corner = CORNERS[i];
            double[] after = CORNERS[(i + 1) % CORNERS.length];
            double radius = Math.min(220, 0.45 * Math.min(distance(before, corner), distance(corner, after)));
            Point entry = heading(corner, before, radius), exit = heading(corner, after, radius);
            // Bézier curve: leaves the entry, is pulled by the corner and arrives at the exit
            for (int step = 0; step <= 16; step++) {
                double t = step / 16.0, u = 1 - t;
                points.add(new Point(
                        u * u * entry.x() + 2 * u * t * corner[0] + t * t * exit.x(),
                        u * u * entry.y() + 2 * u * t * corner[1] + t * t * exit.y()));
            }
        }
        return List.copyOf(points);
    }

    private static double distance(double[] a, double[] b) {
        return Math.hypot(b[0] - a[0], b[1] - a[1]);
    }

    private static Point heading(double[] from, double[] to, double howMuch) {
        double f = howMuch / distance(from, to);
        return new Point(from[0] + (to[0] - from[0]) * f, from[1] + (to[1] - from[1]) * f);
    }
}
