package blackout.race;

/**
 * An arcade style car. Its velocity is a vector, separate from where the car points:
 * the tyre pulls one towards the other, and when it lets go (handbrake) the car drifts.
 * Speeds are per 16 ms step; times 30 gives the number on the dashboard.
 */
public class Car {
    public static final double TOP_SPEED = 9;
    public static final double TOP_SPEED_WITH_NITRO = 12;
    private static final double TOP_SPEED_OFF_ROAD = 3.5;
    private static final double TOP_REVERSE_SPEED = 2;
    private static final double ENGINE = 0.085, ENGINE_WITH_NITRO = 0.16;
    private static final double BRAKE = 0.2;
    private static final double FRICTION = 0.02;
    private static final double GRIP = 0.3;      // how much of the slip the tyre removes per step
    private static final double LOOSE_GRIP = 0.07;
    private static final double MAX_SLIP = 0.75; // beyond this, the car stops rotating
    private static final double NITRO_USE = 0.0055; // a full tank lasts about 3 s
    private static final double RADIUS = 9;             // in a collision the car becomes two circles

    private final Ground ground;
    private final Track track; // null in free roam
    private double x, y, angle;
    private double vx, vy;     // where the car is actually going
    private double spin;       // how much the car turns per step
    private boolean drifting, nitroOn;
    private double nitro = 0.5;
    private double impact;    // strength of the last hit, fading away
    private int hits;         // how many were hard enough to leave a mark
    private double hitAngle, hitForce; // the last one: which side of the car, and how hard
    private int calm;         // steps since then
    private double progress;   // last valid position on the centre line
    private double travelledDistance; // how far it has gone since the start
    private double away;   // how far it has driven since it left the route
    private boolean offRoute;
    private int laps;
    private double freeX, freeY, freeAngle; // the last place where it touched no wall
    private double wear;   // 0 = new tyre, 1 = worn out

    /** Grid spot: how far behind the line and how far from the middle of the track. */
    public Car(Track track, double delay, double lateral) {
        this(track, track, delay, lateral);
    }

    /** The same, but free to leave the route: "ground" is where it can drive. */
    Car(Ground ground, Track track, double delay, double lateral) {
        this.ground = ground;
        this.track = track;
        x = track.startLine().x() - delay;
        y = track.startLine().y() + lateral;
        progress = track.position(x, y).progress();
        travelledDistance = -delay;
        freeX = x;
        freeY = y;
    }

    /** Free roam: no laps and no tyre wear. */
    public Car(City city, double x, double y, double angle) {
        ground = city;
        track = null;
        this.x = x;
        this.y = y;
        this.angle = angle;
        freeX = x;
        freeY = y;
        freeAngle = angle;
    }

    public double x() { return x; }
    public double y() { return y; }
    public double angle() { return angle; }
    /** Negative when reversing. */
    public double speed() { return Math.hypot(vx, vy) * (forward() < 0 ? -1 : 1); }
    public boolean drifting() { return drifting; }
    public double nitro() { return nitro; }
    public boolean nitroOn() { return nitroOn; }
    public double impact() { return impact; }
    public int hits() { return hits; }
    public double hitAngle() { return hitAngle; }
    public double hitForce() { return hitForce; }

    /** Angle between where the car points and where it is going. */
    public double slip() {
        return Math.hypot(vx, vy) < 1 || forward() < 0 ? 0 : Math.atan2(lateral(), forward());
    }

    private double forward() { return vx * Math.cos(angle) + vy * Math.sin(angle); }
    private double lateral() { return vy * Math.cos(angle) - vx * Math.sin(angle); }

    private void move(double forward, double lateral) {
        vx = forward * Math.cos(angle) - lateral * Math.sin(angle);
        vy = forward * Math.sin(angle) + lateral * Math.cos(angle);
    }
    public int laps() { return laps; }
    public double travelledDistance() { return travelledDistance; }
    public double wear() { return wear; }

    void stop() {
        vx = vy = spin = 0;
        drifting = nitroOn = false;
    }
    /** Where to go back to the route, or null if the car is on it. */
    Track.Point back() { return offRoute ? track.pointAt(progress) : null; }
    void changeTyres() { wear = 0; }

    /** How much the car can turn per step: the faster it is, the wider the turn. */
    static double maxTurn(double speed) {
        double speedRatio = Math.abs(speed);
        return 0.045 * Math.min(1, speedRatio / 2) / (1 + 0.5 * Math.pow(speedRatio / TOP_SPEED, 2));
    }

    /**
     * Reacts to a car touching this one. Each has a circle at the front and another
     * at the back. This car solves its half of the collision; the other solves its own.
     */
    public void collide(double otherX, double otherY, double otherAngle, double otherSpeed) {
        collide(otherX, otherY, otherAngle, otherSpeed, 2 * RADIUS);
    }

    /** What the other one needs to know to react: which way it was pushed, how deep and how hard. */
    record Hit(double nx, double ny, double overlap, double closing) { }

    /** A longer vehicle has more circles along its length. Returns null if they do not touch. */
    Hit collide(double otherX, double otherY, double otherAngle, double otherSpeed, double halfLength) {
        if (Math.hypot(x - otherX, y - otherY) > 2 * RADIUS + halfLength) return null;
        double reach = halfLength - RADIUS;
        int gaps = (int) Math.ceil(reach / RADIUS);
        double smallest = 2 * RADIUS, nx = 0, ny = 0, end = 0;
        for (int mine = -1; mine <= 1; mine += 2) {
            for (int k = 0; k <= gaps; k++) {
                double along = reach * (2.0 * k / gaps - 1);
                double dx = x + mine * RADIUS * Math.cos(angle) - otherX - along * Math.cos(otherAngle);
                double dy = y + mine * RADIUS * Math.sin(angle) - otherY - along * Math.sin(otherAngle);
                double distance = Math.hypot(dx, dy);
                if (distance > 0 && distance < smallest) {
                    smallest = distance;
                    nx = dx / distance;
                    ny = dy / distance;
                    end = mine; // which of my two circles was touched
                }
            }
        }
        if (smallest == 2 * RADIUS) return null;

        x += nx * (2 * RADIUS - smallest) / 2;
        y += ny * (2 * RADIUS - smallest) / 2;
        // only the part of the velocity in which one drives into the other changes
        double closing = (vx - otherSpeed * Math.cos(otherAngle)) * nx
                + (vy - otherSpeed * Math.sin(otherAngle)) * ny;
        if (closing < 0) {
            vx -= nx * closing * 0.6;
            vy -= ny * closing * 0.6;
            impact = Math.max(impact, Math.min(1, -closing / 5));
            // the place that was touched, seen from the middle of the car
            feel(end * Math.cos(angle) - nx, end * Math.sin(angle) - ny, -closing / 6);
        }
        return new Hit(nx, ny, 2 * RADIUS - smallest, closing);
    }

    public void refresh(Controls c) {
        boolean asphalt = ground.firm(x, y);
        int steering = (c.right() ? 1 : 0) - (c.left() ? 1 : 0);
        double forward = accelerate(c, asphalt, forward());
        double lateral = lateral();

        if (c.handbrake() && steering != 0 && forward > 3) drifting = true;
        else if (drifting && !c.handbrake() && (Math.abs(lateral) < 0.5 || forward < 2)) drifting = false;

        // the steering does not respond at once; in reverse it works the other way round
        double wantedTurn = steering * maxTurn(forward) * Math.signum(forward) * (drifting ? 1.55 : 1);
        boolean alreadySideways = Math.abs(Math.atan2(lateral, Math.abs(forward))) > MAX_SLIP;
        if (alreadySideways && wantedTurn * lateral < 0) wantedTurn = 0;
        spin += (wantedTurn - spin) * 0.2;

        // the car rotates but keeps going where it was going...
        move(forward, lateral);
        angle += spin;
        forward = forward();
        lateral = lateral();
        // ...until the tyre turns the slip into forward motion
        double before = Math.hypot(forward, lateral);
        lateral *= 1 - grip(asphalt, steering != 0 || c.handbrake());
        if (forward > 0) forward += (before - Math.hypot(forward, lateral)) * 0.7;
        double excess = Math.max(1, Math.hypot(forward, lateral) / TOP_SPEED_WITH_NITRO);
        move(forward / excess, lateral / excess);

        x += vx;
        y += vy;
        impact *= 0.9;
        calm++;
        holdAtBarrier();
        if (track == null) return;
        wear = Math.min(1, wear + Math.hypot(vx, vy) / (track.length() * 2.6)); // worn out after 2.6 laps
        countLap();
    }

    // one crash touches for several steps: it counts once
    private void feel(double nx, double ny, double force) {
        if (force < 0.18 || calm < 20) return;
        calm = 0;
        hits++;
        hitForce = Math.min(1, force);
        hitAngle = Math.IEEEremainder(Math.atan2(ny, nx) - angle, 2 * Math.PI);
    }

    /** Engine, nitro, brakes and friction. Returns the new forward speed. */
    private double accelerate(Controls c, boolean asphalt, double v) {
        // it needs a minimum in the tank to start; drifting fills it faster
        nitroOn = c.nitro() && c.accelerate() && v > 1 && nitro > (nitroOn ? 0 : 0.1);
        if (nitroOn) nitro = Math.max(0, nitro - NITRO_USE);
        else if (v > 1) nitro = Math.min(1, nitro + (drifting ? 0.005 : 0.0008));

        // a worn tyre loses speed: up to half worn it is not noticeable
        double topSpeed = (nitroOn ? TOP_SPEED_WITH_NITRO : TOP_SPEED) - 4 * Math.max(0, wear - 0.5);
        if (c.accelerate()) { // power drops near top speed, as in a real engine
            double slack = v < 0 ? 1 : Math.max(0, 1 - Math.pow(v / topSpeed, 2));
            v += (nitroOn ? ENGINE_WITH_NITRO : ENGINE) * slack;
        } else {
            v -= Math.signum(v) * Math.min(FRICTION, Math.abs(v));
        }
        if (v > topSpeed) v -= (v - topSpeed) * 0.02; // nitro is over: slows back down gradually
        if (c.handbrake()) v -= Math.signum(v) * Math.min(0.03, Math.abs(v));
        if (c.brake()) v -= BRAKE;
        if (!asphalt && v > TOP_SPEED_OFF_ROAD) v -= (v - TOP_SPEED_OFF_ROAD) * 0.05;
        return Math.max(-TOP_REVERSE_SPEED, v);
    }

    private double grip(boolean asphalt, boolean holdingTheDrift) {
        if (drifting) return holdingTheDrift ? LOOSE_GRIP : 2 * LOOSE_GRIP;
        return asphalt ? GRIP - 0.12 * wear : 0.12;
    }

    // Walls and barriers. The car is long, so its nose, its tail and its middle are checked. In a
    // corner, getting away from one wall may push it into another: it tries a few times.
    private void holdAtBarrier() {
        for (int attempt = 0; attempt < 4; attempt++) {
            boolean free = true;
            for (int end = 1; end >= -1; end--) {
                double px = x + end * RADIUS * Math.cos(angle), py = y + end * RADIUS * Math.sin(angle);
                Ground.Wall wall = ground.wall(px, py);
                if (wall == null) continue;
                free = false;
                x += wall.x() - px;
                y += wall.y() - py;
                scrape(wall.nx(), wall.ny());
            }
            if (free) {
                freeX = x;
                freeY = y;
                freeAngle = angle;
                return;
            }
        }
        // wedged: back to the last place where it fitted
        x = freeX;
        y = freeY;
        angle = freeAngle;
        vx = vy = spin = 0;
    }

    /** Something solid in the direction (nx, ny). Scraping it costs little; hitting it head-on, a lot. */
    private void scrape(double nx, double ny) {
        double closing = vx * nx + vy * ny;
        if (closing <= 0) return;
        vx -= nx * closing * 1.3; // removes the part going into the barrier and bounces a little
        vy -= ny * closing * 1.3;
        vx *= 0.985;             // scraping also slows the car
        vy *= 0.985;
        impact = Math.max(impact, Math.min(1, closing / 4));
        feel(nx, ny, closing / 7);
        // the nose slides along it, so the car does not get stuck
        double outward = Math.cos(angle) * nx + Math.sin(angle) * ny;
        double flank = Math.cos(angle) * ny - Math.sin(angle) * nx;
        if (outward > 0) angle -= Math.signum(flank) * 0.06 * outward;
    }

    /** The end of the car (1 = nose, -1 = tail) that touches a post, or 0. */
    private int endAt(double px, double py, double radius) {
        for (int end = 1; end >= -1; end -= 2) {
            if (Math.hypot(px - x - end * RADIUS * Math.cos(angle), py - y - end * RADIUS * Math.sin(angle)) < RADIUS + radius) return end;
        }
        return 0;
    }

    /** A tree, or a post that does not fall. */
    void hitPost(double px, double py, double radius) {
        int end = endAt(px, py, radius);
        if (end == 0) return;
        double dx = px - x - end * RADIUS * Math.cos(angle), dy = py - y - end * RADIUS * Math.sin(angle);
        double distance = Math.max(0.01, Math.hypot(dx, dy)), overlap = RADIUS + radius - distance;
        x -= dx / distance * overlap;
        y -= dy / distance * overlap;
        scrape(dx / distance, dy / distance);
    }

    /** A lamppost: with some speed it falls and the car goes on, a little slower. Returns whether it fell. */
    boolean knockDown(double px, double py, double radius) {
        double speed = Math.hypot(vx, vy);
        if (speed < 0.7) {
            hitPost(px, py, radius);
            return false;
        }
        int end = endAt(px, py, radius);
        if (end == 0) return false;
        vx *= 0.88;
        vy *= 0.88;
        impact = Math.max(impact, Math.min(0.7, speed / 9));
        feel(end * Math.cos(angle), end * Math.sin(angle), speed / 14);
        return true;
    }

    /** The way the car is going, wherever it points. */
    double course() { return Math.atan2(vy, vx); }

    // Every street is open, so a car can leave the route and come back further ahead. It counts
    // if it drove about as much as it skipped. Otherwise it is a shortcut: the car must go back
    // to the point where it left. Reversing is subtracted.
    private void countLap() {
        Track.Position now = track.position(x, y);
        double step = Math.IEEEremainder(now.progress() - progress, track.length());
        offRoute = now.distanceToLine() > track.limit() + 1 || Math.abs(step) > 100 + away;
        if (offRoute) {
            away += Math.hypot(vx, vy);
            return;
        }
        away = 0;
        progress = now.progress();
        travelledDistance += step;
        laps = Math.max(laps, (int) Math.floor(travelledDistance / track.length()));
    }
}
