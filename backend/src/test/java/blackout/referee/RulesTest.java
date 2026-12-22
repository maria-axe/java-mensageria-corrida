package blackout.referee;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import blackout.race.Track;
import blackout.events.Event;
import org.junit.jupiter.api.Test;

class RulesTest {
    private static Event event(double x, double y, double speed, long instant) {
        return new Event(Event.Kind.TELEMETRY, "p", 1, x, y, speed, 0, 0, instant);
    }

    @Test
    void drivingOnTheTrackIsNotAFoul() {
        Rules rules = new Rules();
        for (int i = 0; i < 20; i++) {
            Track.Point p = Track.pointAt(i * 36);
            assertTrue(rules.analyze(event(p.x(), p.y(), 6, i * 96)).isEmpty());
        }
    }

    @Test
    void flagsImpossibleSpeedsAndJumps() {
        Rules rules = new Rules();
        assertEquals(1, rules.analyze(event(900, 1400, 20, 0)).size());
        assertEquals(1, rules.analyze(event(1500, 1400, 4, 100)).size());
    }

    @Test
    void flagsShortcutsOffTheRoad() {
        Rules rules = new Rules();
        Track.Point from = Track.startLine();
        Track.Point until = Track.pointAt(Track.length() * 0.7); // far on the other side
        int steps = (int) Math.ceil(Math.hypot(until.x() - from.x(), until.y() - from.y()) / 200);
        int fouls = 0;
        for (int i = 0; i <= steps; i++) { // in a straight line, off the asphalt
            double f = (double) i / steps;
            fouls += rules.analyze(event(from.x() + (until.x() - from.x()) * f,
                    from.y() + (until.y() - from.y()) * f, 2, i * 1000L)).size();
        }
        assertEquals(1, fouls);
    }
}
