package blackout.race;

/** How a bot decides what to do: follow its lane and brake before the bends. */
public final class Bot {
    private static final int STRETCH = 20;
    private static final double[] SAFE_SPEED = computeSpeeds();

    private Bot() { }

    /** The speed each bot aims for on the straights: some are faster than others. */
    public static double pace(int number) {
        return 8 + (number % 5) * 0.25;
    }

    public static Controls decide(Snapshot car, double targetSpeed, double lane) {
        double here = Track.position(car.x(), car.y()).progress();
        double lookAhead = 60 + Math.abs(car.speed()) * 7; // the faster it goes, the further it looks
        Track.Point target = Track.pointAt(here + lookAhead);
        double heading = headingAt(here + lookAhead);
        // the lane moves the target to the side of the centre line
        double targetX = target.x() - Math.sin(heading) * lane;
        double targetY = target.y() + Math.cos(heading) * lane;

        double error = Math.IEEEremainder(
                Math.atan2(targetY - car.y(), targetX - car.x()) - car.angle(), 2 * Math.PI);
        double wantedSpeed = Math.min(targetSpeed, SAFE_SPEED[(int) (here / STRETCH) % SAFE_SPEED.length]);
        if (Math.abs(error) > 0.6) wantedSpeed = Math.min(wantedSpeed, 3); // hit something and ended up crooked
        // those who need to catch up use nitro on the straights
        boolean nitro = targetSpeed > Car.TOP_SPEED && wantedSpeed >= Car.TOP_SPEED - 0.1;
        return new Controls(nitro || car.speed() < wantedSpeed,
                !nitro && car.speed() > wantedSpeed + 0.3,
                error < -0.03, error > 0.03, false, nitro, false);
    }

    private static double headingAt(double progress) {
        Track.Point a = Track.pointAt(progress - 20), b = Track.pointAt(progress + 20);
        return Math.atan2(b.y() - a.y(), b.x() - a.x());
    }

    /** For each stretch of the track, the highest speed that still allows what comes ahead. */
    private static double[] computeSpeeds() {
        double[] safeSpeed = new double[(int) (Track.length() / STRETCH) + 1];
        for (int i = 0; i < safeSpeed.length; i++) {
            double bend = Math.abs(Math.IEEEremainder(
                    headingAt(i * STRETCH + 40) - headingAt(i * STRETCH - 40), 2 * Math.PI)) / 80;
            double innerBend = bend / Math.max(0.3, 1 - bend * 40); // the inner lane is tighter
            double v = Car.TOP_SPEED;
            while (v > 2.5 && v * innerBend > Car.maxTurn(v) * 0.95) v -= 0.1;
            safeSpeed[i] = v;
        }
        // from back to front, twice because it is a circuit: there is time to brake
        for (int i = safeSpeed.length * 2 - 1; i >= 0; i--) {
            double after = safeSpeed[(i + 1) % safeSpeed.length];
            int here = i % safeSpeed.length;
            safeSpeed[here] = Math.min(safeSpeed[here], Math.sqrt(after * after + 2 * 0.16 * STRETCH));
        }
        return safeSpeed;
    }
}
