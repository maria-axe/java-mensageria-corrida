package blackout.race;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;

class RaceTest {
    @Test
    void everyBotProfileFinishesWithoutLeavingTheTrack() {
        for (Track track : Track.ALL) {
            AtomicInteger finishCount = new AtomicInteger();
            for (int i = 0; i < 15; i++) {
                double speed = Bot.pace(i), lane = (i % 3 - 1) * track.width() * 0.2;
                Competitor c = new Competitor(i + 1, new Car(track, 30, 0));
                for (int step = 0; step < 15_000 && c.snapshot().finishOrder() == 0; step++) {
                    c.advance(Bot.decide(track, c.snapshot(), speed, lane), Race.LAPS, finishCount);
                    assertTrue(track.onAsphalt(c.snapshot().x(), c.snapshot().y()),
                            track.name() + ": bot " + i + " went off");
                }
                assertEquals(i + 1, c.snapshot().finishOrder());
            }
        }
    }

    @Test
    void allTenBotsStillFinishWithCollisions() {
        AtomicInteger finishCount = new AtomicInteger();
        var bots = new java.util.ArrayList<Competitor>();
        for (int i = 0; i < 10; i++) {
            bots.add(new Competitor(i + 1,
                    new Car(Track.SHORE, 30 + (i / 2) * 60, i % 2 == 0 ? -35 : 35)));
        }
        for (int step = 0; step < 20_000 && finishCount.get() < 10; step++) {
            for (int i = 0; i < 10; i++) {
                Competitor c = bots.get(i);
                bots.forEach(other -> c.collide(other.snapshot()));
                c.advance(Bot.decide(Track.SHORE, c.snapshot(), Bot.pace(i), (i % 3 - 1) * 35),
                        Race.LAPS, finishCount);
            }
        }
        assertEquals(10, finishCount.get());
    }

    @Test
    void everythingStopsWhenTheFirstFinishes() throws InterruptedException {
        try (Race race = new Race(Track.SHORE, 3, 0, 0)) { // 0 laps: wins on the first step
            Thread.sleep(200);
            assertTrue(race.over());
            var result = race.standings();
            assertEquals(1, result.get(0).finishOrder());
            Thread.sleep(100);
            race.movePlayer(new Controls(true, false, false, false));
            assertEquals(result, race.standings());
        }
    }

    @Test
    void pauseFreezesTheCarsAndResumeReleasesThem() throws InterruptedException {
        try (Race race = new Race(Track.SHORE, 4, 0)) {
            Thread.sleep(200);
            race.pause();
            Thread.sleep(60); // whoever was in the middle of a step finishes it
            var parked = race.standings();
            Thread.sleep(200);
            race.movePlayer(new Controls(true, false, false, false));
            assertEquals(parked, race.standings());
            race.resume();
            Thread.sleep(200);
            assertTrue(race.standings().get(0).travelledDistance() > parked.get(0).travelledDistance());
        }
    }

    @Test
    void pausingTheCountdownDoesNotBringTheStartForward() throws InterruptedException {
        try (Race race = new Race(Track.SHORE, 1, 1_500)) {
            race.pause();
            Thread.sleep(1_700);
            race.resume();
            assertTrue(race.secondsToStart() > 0);
        }
    }

    @Test
    void botsOnlyMoveAfterTheStart() throws InterruptedException {
        try (Race race = new Race(Track.SHORE, 10, 400)) {
            double before = race.standings().get(0).travelledDistance();
            Thread.sleep(100);
            assertEquals(before, race.standings().get(0).travelledDistance());
            Thread.sleep(900);
            assertTrue(race.standings().get(0).travelledDistance() > before);
            assertEquals(11, race.standings().size());
            assertEquals(0, race.standings().get(10).number()); // you, stopped, in last place
        }
    }
}
