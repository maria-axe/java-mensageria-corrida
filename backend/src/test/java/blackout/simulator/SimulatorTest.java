package blackout.simulator;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.Test;

class SimulatorTest {
    @Test
    void nothingIsLostWithFewCars() throws InterruptedException {
        SimpleSystem system = new SimpleSystem(0, 2_000);
        var r = Simulator.run(system, 20, 300, 20);
        assertEquals(0, r.lost());
        assertEquals(r.sent(), system.processed());
    }

    @Test
    void aSlowSystemLosesEventsAndCountsTheLossesRight() throws InterruptedException {
        SimpleSystem system = new SimpleSystem(20, 30);
        var r = Simulator.run(system, 20, 400, 20);
        assertTrue(r.lost() > 0);
        assertEquals(r.sent(), system.processed() + system.lost());
    }
}
