package blackout.standings;

import blackout.events.Event;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/** Builds the standings from the events. It does not know that Kafka exists. */
public class StandingsTable {
    private final Map<String, Map<Integer, Event>> races = new HashMap<>();
    private String latestRace;
    private long latestInstant;

    public void apply(Event e) {
        // keeps the newest event of each car, even if it arrives out of order
        races.computeIfAbsent(e.raceId(), p -> new HashMap<>())
                .merge(e.car(), e, (old, fresh) -> fresh.instant() >= old.instant() ? fresh : old);
        if (e.instant() > latestInstant) {
            latestInstant = e.instant();
            latestRace = e.raceId();
        }
    }

    public String latestRace() { return latestRace; }

    /** From first to last, by distance travelled. */
    public List<Event> ranking(String raceId) {
        return races.getOrDefault(raceId, Map.of()).values().stream()
                .sorted(Comparator.comparingDouble(Event::travelledDistance).reversed()
                        .thenComparingInt(Event::car))
                .toList();
    }
}
