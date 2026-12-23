package blackout.race;

/**
 * One vehicle of the city traffic. It runs along a path like a train on rails: a lane from one
 * corner to the next, then a curve inside the crossing. A hit takes it off the rails for a while.
 */
final class Vehicle {
    enum Kind {
        CAR(17), TAXI(18), POLICE(18), BUS(40);

        final double halfLength;

        Kind(double halfLength) {
            this.halfLength = halfLength;
        }
    }

    /** What the browser draws. "blink" is the indicator: -1 left, 1 right. */
    public record View(int number, Kind kind, double x, double y, double angle, double speed,
                       boolean braking, int blink, boolean honking) { }

    // directions: 0 east, 1 south, 2 west, 3 north; adding 1 turns right
    static final int[] DX = {1, 0, -1, 0}, DY = {0, 1, 0, -1};
    /** From the middle of the street to the middle of the lane; traffic keeps to the right. */
    static final double LANE = 40;
    /** From the middle of a crossing to where the vehicles wait. */
    static final double STOP = 158;
    private static final int SHAKEN = 150;
    private static final double GENTLE = 1;

    final int number;
    final Kind kind;
    final double cruise;

    /** The crossing ahead (or the one it is in), and the way it arrives there. */
    int column, row, direction;
    /** The way it leaves the crossing. */
    int exit;
    /** Allowed to cross: the place is taken until it leaves. */
    boolean cleared;
    boolean inCrossing;
    double along;          // position on the current stretch
    double speed;
    boolean braking;
    int waiting;           // steps standing at a green light, or behind the player
    int honk;
    private double offX, offY, pushX, pushY; // how far a hit moved it from its lane
    private int shaken;
    private double x, y, angle;

    Vehicle(int number, Kind kind, double cruise) {
        this.number = number;
        this.kind = kind;
        this.cruise = cruise;
    }

    double x() { return x + offX; }
    double y() { return y + offY; }
    double angle() { return angle; }
    double speed() { return speed; }
    double halfLength() { return kind.halfLength; }
    boolean shaken() { return shaken > 0; }

    /** 0 = straight on, 1 = right, 3 = left. */
    int turn() { return (exit - direction + 4) % 4; }

    /** Length of the lane that leads to the crossing ahead. */
    double laneLength() {
        double[] line = DX[direction] != 0 ? City.VERTICAL : City.HORIZONTAL;
        int to = DX[direction] != 0 ? column : row, from = to - DX[direction] - DY[direction];
        return Math.abs(line[to] - line[from]) - 2 * STOP;
    }

    double crossingLength() {
        return switch (turn()) {
            case 0 -> 2 * STOP;
            case 1 -> (STOP - LANE) * 1.623; // length of the curve below, with two equal sides
            default -> (STOP + LANE) * 1.623;
        };
    }

    /** Point of the path a certain distance ahead: {x, y, angle}. */
    double[] ahead(double distance) {
        double s = along + distance;
        if (!inCrossing) {
            double left = s - laneLength();
            if (left < 0) return arriving(left);
            s = left;
        }
        double over = s - crossingLength();
        if (over > 0) return leaving(over);
        if (turn() == 0) return arriving(s);
        double[] a = arriving(0), c = leaving(0);
        double bx = DX[direction] != 0 ? c[0] : a[0], by = DX[direction] != 0 ? a[1] : c[1]; // the corner
        double t = s / crossingLength(), u = 1 - t;
        double tx = u * (bx - a[0]) + t * (c[0] - bx), ty = u * (by - a[1]) + t * (c[1] - by);
        return new double[] {u * u * a[0] + 2 * u * t * bx + t * t * c[0],
            u * u * a[1] + 2 * u * t * by + t * t * c[1], Math.atan2(ty, tx)};
    }

    private double[] arriving(double s) {
        return onLane(direction, s - STOP);
    }

    private double[] leaving(double s) {
        return onLane(exit, s + STOP);
    }

    private double[] onLane(int d, double fromTheMiddle) {
        return new double[] {City.VERTICAL[column] + DX[d] * fromTheMiddle - DY[d] * LANE,
            City.HORIZONTAL[row] + DY[d] * fromTheMiddle + DX[d] * LANE, Math.atan2(DY[d], DX[d])};
    }

    /** Puts the vehicle where the path says, plus what a hit moved it. */
    void place() {
        place(ahead(0));
    }

    /** The same, on a path that somebody else decides: {x, y, angle}. */
    void place(double[] p) {
        x = p[0];
        y = p[1];
        angle = p[2];
        offX += pushX;
        offY += pushY;
        pushX *= 0.9;
        pushY *= 0.9;
        double distance = Math.hypot(offX, offY);
        double keep = distance > 40 ? 40 / distance : speed > 0.4 ? 0.97 : 1; // drives back to its lane
        offX *= keep;
        offY *= keep;
        if (shaken > 0) shaken--;
    }

    /** Hit by the player's car. A bus hardly moves. */
    void shove(Car.Hit hit) {
        double lightness = kind == Kind.BUS ? 0.15 : 1;
        offX -= hit.nx() * hit.overlap() / 2 * lightness;
        offY -= hit.ny() * hit.overlap() / 2 * lightness;
        if (hit.closing() > -GENTLE) return; // just leaning on it: it can still drive away
        double force = Math.min(4, -hit.closing() * 0.5) * lightness;
        pushX = -hit.nx() * force;
        pushY = -hit.ny() * force;
        speed = 0;
        shaken = SHAKEN;
    }

    void settle() {
        offX = offY = pushX = pushY = speed = 0;
        shaken = waiting = honk = 0;
        cleared = inCrossing = false;
    }

    View view() {
        int blink = turn() == 1 ? 1 : turn() == 3 ? -1 : 0;
        if (shaken()) blink = 2; // hazard lights
        return new View(number, kind, round(x(), 10), round(y(), 10), round(angle, 1000), round(speed, 100),
                braking, blink, honk > 0);
    }

    private static double round(double v, double places) {
        return Math.round(v * places) / places;
    }
}
