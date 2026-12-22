package blackout.standings;

import static org.junit.jupiter.api.Assertions.assertEquals;

import blackout.events.Event;
import java.util.List;
import org.junit.jupiter.api.Test;

class StandingsTableTest {
    private static Event event(int car, double travelledDistance, long instant) {
        return new Event(Event.Kind.TELEMETRY, "p1", car, 1.5, 2, 4, 0, travelledDistance, instant);
    }

    @Test
    void anEventBecomesTextAndBackUnchanged() {
        Event e = event(3, 120.25, 99);
        assertEquals(e, Event.fromText(e.toText()));
    }

    @Test
    void arrivalOrderBetweenCarsDoesNotChangeTheResult() {
        List<Event> events = List.of(event(1, 10, 1), event(2, 30, 2), event(1, 50, 3));
        StandingsTable inOrder = new StandingsTable(), reversed = new StandingsTable();
        events.forEach(inOrder::apply);
        for (int i = events.size() - 1; i >= 0; i--) reversed.apply(events.get(i));
        assertEquals(inOrder.ranking("p1"), reversed.ranking("p1"));
        assertEquals(1, inOrder.ranking("p1").get(0).car());
    }
}
