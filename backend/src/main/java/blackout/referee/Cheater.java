package blackout.referee;

import blackout.race.Track;
import blackout.events.Event;
import blackout.messaging.KafkaPublisher;

/** Sends fake events, to see the Referee at work. */
public class Cheater {
    public static void main(String[] args) {
        String raceId = "cheat-" + System.currentTimeMillis() % 100000;
        long now = System.currentTimeMillis();
        Track.Point startLine = Track.SHORE.startLine();
        try (KafkaPublisher kafka = new KafkaPublisher()) {
            // car 1: too fast
            kafka.publish(new Event(Event.Kind.TELEMETRY, raceId, 1, startLine.x(), startLine.y(),
                    20, 0, 0, now));
            // car 2: shows up far ahead in a tenth of a second
            kafka.publish(new Event(Event.Kind.TELEMETRY, raceId, 2, startLine.x(), startLine.y(),
                    4, 0, 0, now));
            kafka.publish(new Event(Event.Kind.TELEMETRY, raceId, 2, startLine.x() + 600,
                    startLine.y(), 4, 0, 600, now + 100));
        }
        System.out.println("Cheating events sent in race " + raceId);
    }
}
