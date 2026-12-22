package blackout.race;

/** Where a car drives: the closed route of a race, or the whole city. */
public interface Ground {
    /** Limit reached: the closest allowed place, and the direction that points outwards. */
    record Wall(double x, double y, double nx, double ny) { }

    boolean onAsphalt(double x, double y);

    /** Null while the car is inside the limits. */
    Wall wall(double x, double y);
}
