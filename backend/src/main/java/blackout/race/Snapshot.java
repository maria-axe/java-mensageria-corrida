package blackout.race;

/**
 * How a car was at one instant. It never changes once created, so it can
 * go from one thread to another safely. "finishOrder" is 0 while racing.
 * "slip" is the angle between where the car points and where it is going.
 * "hits" counts the hard ones; the angle tells which side of the car took the last one (0 = the front).
 */
public record Snapshot(int number, double x, double y, double angle, double speed,
                   int laps, double travelledDistance, int finishOrder,
                   double wear, boolean inPit, boolean pitRequested,
                   double slip, boolean drifting, double nitro, boolean nitroOn,
                   double impact, int hits, double hitAngle, double hitForce) { }
