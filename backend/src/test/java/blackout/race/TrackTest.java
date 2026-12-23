package blackout.race;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.Test;

class TrackTest {
    @Test
    void theStartIsOnTheAsphaltAndNowhereIsNot() {
        assertTrue(Track.SHORE.onAsphalt(Track.SHORE.startLine().x(), Track.SHORE.startLine().y()));
        assertFalse(Track.SHORE.onAsphalt(2000, 1500));
    }

    @Test
    void differentStretchesDoNotTouch() {
        for (Track track : Track.ALL) {
            double total = track.length();
            for (double a = 0; a < total; a += 20) {
                for (double b = a + 450; b < total; b += 20) {
                    if (total - (b - a) < 450) continue; // neighbours through the seam
                    Track.Point p = track.pointAt(a), q = track.pointAt(b);
                    assertTrue(Math.hypot(p.x() - q.x(), p.y() - q.y()) > track.width(),
                            track.name() + ": crossing between " + a + " and " + b);
                }
            }
        }
    }

    @Test
    void theCityRacesRunOnlyOnCityStreets() {
        for (Track track : java.util.List.of(Track.SHORE, Track.UPTOWN)) {
            for (double a = 0; a < track.length(); a += 20) {
                Track.Point p = track.pointAt(a);
                boolean street = City.RIO.streets().stream().anyMatch(s ->
                        Math.abs(s.x1() == s.x2() ? p.x() - s.x1() : p.y() - s.y1()) < 120);
                assertTrue(street, track.name() + " leaves the streets at " + a);
            }
        }
    }
}
