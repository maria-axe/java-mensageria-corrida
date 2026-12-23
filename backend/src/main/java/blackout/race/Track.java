package blackout.race;

import java.util.ArrayList;
import java.util.List;

/**
 * The route of a race through the city streets: a closed centre line. Everything up to half
 * a width from that line is road. Straights connect the corners, and each corner is rounded.
 */
public final class Track implements Ground {
    public static final double ASPHALT_WIDTH = 220;
    /** How much sidewalk there is between the road and the buildings. */
    public static final double RUNOFF = 45;
    public static final int WIDTH = 4200, HEIGHT = 2600;

    public record Point(double x, double y) { }

    /** Where a place is in relation to the track. */
    public record Position(double distanceToLine, double progress) { }

    // the first two follow the streets of the City; the start is always on a straight that points right
    /** The whole beach avenue, from end to end, and back through the streets behind it. */
    public static final Track SHORE = new Track("Shore Circuit", new Point(1300, 2200), new double[][] {
        {4720, 2200}, {4720, 1665}, {3100, 1665}, {3100, 1130}, {1680, 1130}, {1680, 1665},
        {-600, 1665}, {-600, 2200}});
    /** Between the tall buildings, with the longest straight. */
    public static final Track UPTOWN = new Track("Uptown Circuit", new Point(1300, -475), new double[][] {
        {4720, -475}, {4720, -1545}, {2390, -1545}, {2390, -1010}, {920, -1010}, {920, -1545},
        {-600, -1545}, {-600, -475}});
    /** A one-way expressway north of the city: six lanes, long bends and a wall on each side. */
    public static final Track EXPRESSWAY = new Track("Neon Expressway", new Point(1300, -2400), new double[][] {
        {2100, -2400}, {2600, -2650}, {3200, -2650}, {3650, -2400}, {4800, -2400}, {4800, -3700},
        {3500, -3700}, {2900, -3250}, {2100, -3250}, {1500, -3700}, {-700, -3700}, {-700, -2400}}, 300, -14, 600);
    public static final List<Track> ALL = List.of(SHORE, UPTOWN, EXPRESSWAY);

    private final String name;
    private final Point startLine;
    private final List<Point> line;
    private final double[] accumulated;
    private final double width, limit;

    private Track(String name, Point startLine, double[][] corners) {
        this(name, startLine, corners, ASPHALT_WIDTH, RUNOFF, 220);
    }

    private Track(String name, Point startLine, double[][] corners, double width, double runoff, double widestBend) {
        this.width = width;
        limit = width / 2 + runoff;
        this.name = name;
        this.startLine = startLine;
        line = draw(startLine, corners, widestBend);
        accumulated = new double[line.size() + 1];
        for (int i = 0; i < line.size(); i++) {
            Point a = line.get(i), b = line.get((i + 1) % line.size());
            accumulated[i + 1] = accumulated[i] + Math.hypot(b.x() - a.x(), b.y() - a.y());
        }
    }

    public String name() { return name; }
    public List<Point> line() { return line; }
    public Point startLine() { return startLine; }
    public double width() { return width; }
    /** Further than this from the centre line, a car has left the route. */
    double limit() { return limit; }
    public double length() { return accumulated[line.size()]; }

    @Override
    public boolean onAsphalt(double x, double y) {
        return position(x, y).distanceToLine() <= width / 2;
    }

    /** Looks for the closest stretch of the centre line. */
    public Position position(double x, double y) {
        double smallest = Double.MAX_VALUE, progress = 0;
        for (int i = 0; i < line.size(); i++) {
            Point a = line.get(i), b = line.get((i + 1) % line.size());
            double dx = b.x() - a.x(), dy = b.y() - a.y();
            double size = dx * dx + dy * dy;
            if (size == 0) continue;
            double t = Math.max(0, Math.min(1, ((x - a.x()) * dx + (y - a.y()) * dy) / size));
            double distance = Math.hypot(x - a.x() - t * dx, y - a.y() - t * dy);
            if (distance < smallest) {
                smallest = distance;
                progress = accumulated[i] + t * Math.sqrt(size);
            }
        }
        return new Position(smallest, progress);
    }

    /** The point on the centre line after moving "progress" from the start. */
    public Point pointAt(double progress) {
        double rest = ((progress % length()) + length()) % length();
        int i = 0;
        while (accumulated[i + 1] < rest) i++;
        Point a = line.get(i), b = line.get((i + 1) % line.size());
        double t = (rest - accumulated[i]) / (accumulated[i + 1] - accumulated[i]);
        return new Point(a.x() + (b.x() - a.x()) * t, a.y() + (b.y() - a.y()) * t);
    }

    @Override
    public Wall wall(double x, double y) {
        Position position = position(x, y);
        if (position.distanceToLine() <= limit) return null;
        Point center = pointAt(position.progress());
        double nx = (x - center.x()) / position.distanceToLine();
        double ny = (y - center.y()) / position.distanceToLine();
        return new Wall(center.x() + nx * limit, center.y() + ny * limit, nx, ny);
    }

    private static List<Point> draw(Point startLine, double[][] corners, double widestBend) {
        List<Point> points = new ArrayList<>();
        points.add(startLine);
        for (int i = 0; i < corners.length; i++) {
            double[] before = corners[(i + corners.length - 1) % corners.length];
            double[] corner = corners[i];
            double[] after = corners[(i + 1) % corners.length];
            double radius = Math.min(widestBend, 0.45 * Math.min(distance(before, corner), distance(corner, after)));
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
