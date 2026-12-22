package blackout.race;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.Test;

class SessionTest {
    private static final Controls STILL = new Controls(false, false, false, false);
    private static final Controls ACCELERATE = new Controls(true, false, false, false);

    private final Session session = new Session(event -> true, null, new Traffic(0, 1));

    private Session.State driveToTheFirstRace() {
        Session.State state = session.step(STILL);
        for (int i = 0; i < 1000 && state.near() < 0; i++) state = session.step(ACCELERATE);
        return state;
    }

    @Test
    void startsAloneInTheCityAwayFromTheRaces() {
        Session.State state = session.step(STILL);
        assertEquals(-1, state.race());
        assertEquals(-1, state.near());
        assertEquals(1, state.cars().size());
    }

    @Test
    void aRaceOnlyStartsAtItsStartingPoint() {
        session.order("race 0");
        assertEquals(-1, session.step(STILL).race());

        assertEquals(0, driveToTheFirstRace().near());
        session.order("race 1"); // this one is far away
        assertEquals(-1, session.step(STILL).race());
        session.order("race 0");
        Session.State state = session.step(STILL);
        assertEquals(0, state.race());
        assertEquals(11, state.cars().size());
        assertTrue(state.countdown() > 0);
        session.close();
    }

    @Test
    void leavingARaceContinuesFromTheSamePlace() {
        driveToTheFirstRace();
        session.order("race 0");
        Session.State racing = session.step(STILL);
        Snapshot before = racing.cars().stream().filter(f -> f.number() == 0).findFirst().orElseThrow();
        session.order("roam");
        Session.State state = session.step(STILL);
        assertEquals(-1, state.race());
        assertEquals(before.x(), state.cars().get(0).x(), 1);
        assertEquals(before.y(), state.cars().get(0).y(), 1);
        assertTrue(state.stage() > racing.stage());
    }

    @Test
    void pauseStopsEverythingUntilResume() {
        session.order("pause");
        assertNull(session.step(ACCELERATE));
        session.order("resume");
        assertTrue(session.step(ACCELERATE).cars().get(0).speed() > 0);
    }
}
