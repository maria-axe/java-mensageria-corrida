package blackout.referee;

import blackout.race.Track;
import blackout.events.Event;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/** The Referee's rules. They compare each event with the previous one from the same car. */
public class Rules {
    private static final double MAX_PER_STEP = blackout.race.Car.TOP_SPEED_WITH_NITRO + 0.01;
    private static final double MAX_PER_SECOND = 1400; // with nitro, the car does about 750
    private static final double SHORTCUT_SLACK = 150;

    private static final class Car {
        Event previous;
        boolean outside;
        double leftAt, distanceOffTrack;
    }

    private final Map<String, Car> cars = new HashMap<>();

    /** Returns the irregularities this event revealed. */
    public List<String> analyze(Event e) {
        List<String> fouls = new ArrayList<>();
        Car c = cars.computeIfAbsent(e.raceId() + "-" + e.car(), k -> new Car());
        String who = "race " + e.raceId() + ", car " + e.car();

        if (Math.abs(e.speed()) > MAX_PER_STEP) {
            fouls.add(who + ": impossible speed (" + Math.round(e.speed() * 30) + ")");
        }

        double travelled = 0;
        if (c.previous != null) {
            travelled = Math.hypot(e.x() - c.previous.x(), e.y() - c.previous.y());
            // at least 50 ms: events may leave almost together
            double seconds = Math.max(50, e.instant() - c.previous.instant()) / 1000.0;
            if (travelled / seconds > MAX_PER_SECOND) {
                fouls.add(who + ": jumped " + Math.round(travelled) + " at once");
            }
        }

        Track track = Track.ALL.get(e.track());
        Track.Position position = track.position(e.x(), e.y());
        boolean outside = position.distanceToLine() > Track.ASPHALT_WIDTH / 2;
        if (outside && !c.outside) {
            c.leftAt = c.previous == null ? position.progress()
                    : track.position(c.previous.x(), c.previous.y()).progress();
            c.distanceOffTrack = 0;
        }
        if (outside || c.outside) c.distanceOffTrack += travelled;
        if (!outside && c.outside) {
            // distance along the track between leaving and coming back, always in race direction
            double lap = track.length();
            double gain = ((position.progress() - c.leftAt) % lap + lap) % lap;
            // going backwards also gives a "gain" of nearly one lap: it is not a shortcut
            double explainable = c.distanceOffTrack + SHORTCUT_SLACK;
            if (gain > explainable && gain < lap - explainable) {
                fouls.add(who + ": shortcut over the sidewalk");
            }
        }
        c.outside = outside;
        c.previous = e;
        return fouls;
    }
}
