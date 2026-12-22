package blackout.race;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;

class PitStopTest {
    private static final class FakePit implements Pit {
        String request;
        boolean ready;
        @Override public void requestStop(String p) { request = p; }
        @Override public boolean ready(String p) { return ready; }
    }

    private static Competitor untilThePit(FakePit pit, long waitMs) {
        Competitor c = new Competitor(1, new Car(Track.SHORE, 30, 0));
        AtomicInteger finishCount = new AtomicInteger();
        for (int i = 0; i < 5000 && pit.request == null; i++) {
            c.advance(Bot.decide(Track.SHORE, c.snapshot(), 7, 0), 3, finishCount);
            c.afterMoving(pit, "p", 3, false, waitMs);
        }
        assertTrue(c.snapshot().inPit());
        return c;
    }

    @Test
    void waitsForTheMechanicAndLeavesWithNewTyres() {
        FakePit pit = new FakePit();
        Competitor c = untilThePit(pit, 60_000);
        assertTrue(c.waitingForPit(pit));
        pit.ready = true;
        assertFalse(c.waitingForPit(pit));
        assertEquals(0, c.snapshot().wear());
    }

    @Test
    void withoutAReplyItLeavesWithOldTyres() {
        FakePit pit = new FakePit();
        Competitor c = untilThePit(pit, 0);
        assertFalse(c.waitingForPit(pit));
        assertTrue(c.snapshot().wear() > 0.5);
    }
}
