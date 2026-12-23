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
    void ordersThatMakeNoSenseAreIgnored() {
        driveToTheFirstRace();
        for (String order : new String[] {"race abc", "race ", "race -1", "race 99", "", "jump"}) session.order(order);
        assertEquals(-1, session.step(STILL).race());
        session.order("race 0"); // and the game goes on
        assertEquals(0, session.step(STILL).race());
        session.order("race 99999999999");
        assertEquals(0, session.step(STILL).race());
        session.close();
    }

    @Test
    void theTrafficLeavesTheRouteOfTheRaceButNotTheCity() {
        Session busy = new Session(event -> true, null, new Traffic(Traffic.VEHICLES, 4));
        Session.State state = busy.step(STILL);
        for (int i = 0; i < 3000 && state.near() < 0; i++) { // on the empty lane next to the traffic
            Snapshot me = state.cars().get(0);
            double error = Math.IEEEremainder(Math.atan2(2285 - me.y(), 90) - me.angle(), 2 * Math.PI);
            state = busy.step(new Controls(me.speed() < 4, false, error < -0.03, error > 0.03));
        }
        busy.order("race 0");
        for (int i = 0; i < 600; i++) {
            state = busy.step(STILL);
            assertEquals(0, state.race());
            for (Vehicle.View v : state.traffic()) {
                assertTrue(!Track.SHORE.onAsphalt(v.x(), v.y()), v + " is on the route");
            }
        }
        assertTrue(state.traffic().size() > 20);
        assertTrue(state.lights().contains("5"));
        busy.close();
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
