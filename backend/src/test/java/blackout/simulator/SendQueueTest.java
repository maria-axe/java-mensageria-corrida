package blackout.simulator;

import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.junit.jupiter.api.Assertions.assertEquals;

import blackout.messaging.SendQueue;
import org.junit.jupiter.api.Test;

class SendQueueTest {
    @Test
    void sendersDoNotWaitAndTheExcessIsCounted() throws InterruptedException {
        SimpleSystem slow = new SimpleSystem(50, 500);
        try (SendQueue queue = new SendQueue(5, 1, slow)) {
            var r = Simulator.run(queue, 20, 300, 20);
            assertTrue(r.averageWaitMs() < 10);
            assertTrue(r.lost() > 0);
            assertEquals(r.lost(), queue.dropped());
        }
    }
}
