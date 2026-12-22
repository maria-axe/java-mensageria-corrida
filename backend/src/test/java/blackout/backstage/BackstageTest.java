package blackout.backstage;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import blackout.events.Event;
import org.junit.jupiter.api.Test;

class BackstageTest {
    private static Event event(int car, long instant) {
        return new Event(Event.Kind.TELEMETRY, "p", car, 0, 0, 0, 0, 0, instant);
    }

    @Test
    void followsOnlyYourCarFromTimeToTime() {
        Backstage b = new Backstage();
        assertFalse(b.choose(event(3, 10_000)));
        assertTrue(b.choose(event(0, 10_000)));
        assertFalse(b.choose(event(0, 11_000)));
        assertTrue(b.choose(event(0, 13_000)));
        assertTrue(b.isMarked("p@10000"));
    }

    @Test
    void returnsOnlyNewStepsAndKeepsAtMost200() {
        Backstage b = new Backstage();
        for (int i = 0; i < 250; i++) b.log("Queue", "a", "t", "e");
        assertEquals(200, b.since(0).size());
        assertEquals(2, b.since(248).size());
    }
}
