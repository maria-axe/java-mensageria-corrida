package blackout.race;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.Test;

class TrackTest {
    @Test
    void theStartIsOnTheAsphaltAndNowhereIsNot() {
        assertTrue(Track.onAsphalt(Track.startLine().x(), Track.startLine().y()));
        assertFalse(Track.onAsphalt(2000, 1500));
    }

    @Test
    void differentStretchesDoNotTouch() {
        double total = Track.length();
        for (double a = 0; a < total; a += 20) {
            for (double b = a + 450; b < total; b += 20) {
                if (total - (b - a) < 450) continue; // neighbours through the seam
                Track.Point p = Track.pointAt(a), q = Track.pointAt(b);
                assertTrue(Math.hypot(p.x() - q.x(), p.y() - q.y()) > Track.ASPHALT_WIDTH,
                        "crossing between " + a + " e " + b);
            }
        }
    }
}
