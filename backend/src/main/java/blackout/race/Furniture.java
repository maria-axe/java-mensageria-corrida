package blackout.race;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;

/**
 * What the player can hit on the sidewalks. The plan is the same for everyone, but each player has
 * their own list of lampposts on the ground. They stand again when nobody is near to see it.
 */
public final class Furniture {
    /** "angle" is the way it fell. */
    public record Fallen(int id, double angle) { }

    private static final double OUT_OF_SIGHT = 2500;
    private static final int MOST = 60;

    private final List<Fallen> fallen = new ArrayList<>();

    /** Called by the thread that owns the car, after it moves. */
    void touch(Car car) {
        List<CityPlan.Prop> all = City.RIO.props();
        fallen.removeIf(f -> Math.hypot(all.get(f.id()).x() - car.x(), all.get(f.id()).y() - car.y()) > OUT_OF_SIGHT);
        for (CityPlan.Prop p : City.RIO.propsNear(car.x(), car.y())) {
            if (p.kind().car()) {
                car.collide(p.x(), p.y(), -p.spin(), 0, 17);
            } else if (p.kind() != CityPlan.Kind.LAMPPOST) {
                car.hitPost(p.x(), p.y(), p.kind().radius);
            } else if (fallen.stream().noneMatch(f -> f.id() == p.id()) && car.knockDown(p.x(), p.y(), p.kind().radius)) {
                fallen.add(new Fallen(p.id(), car.course()));
                if (fallen.size() > MOST) fallen.remove(0);
            }
        }
    }

    List<Fallen> fallen() {
        return fallen.stream().sorted(Comparator.comparingInt(Fallen::id)).toList();
    }
}
