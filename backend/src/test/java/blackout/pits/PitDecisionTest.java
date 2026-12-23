package blackout.pits;

import static org.junit.jupiter.api.Assertions.assertEquals;

import blackout.pits.Mechanics.Decision;
import java.util.Map;
import org.junit.jupiter.api.Test;

class PitDecisionTest {
    @Test
    void aFailureIsRetriedOnceBeforeTheDeadLetterQueue() {
        assertEquals(Decision.DONE, Mechanics.decide(false, 0));
        assertEquals(Decision.RETRY, Mechanics.decide(true, 0));
        assertEquals(Decision.GIVE_UP, Mechanics.decide(true, 1));
    }

    @Test
    void aMechanicThatCrashedDoesNotCountAsAFailure() {
        // after a crash RabbitMQ delivers the same message again, with no note on it
        assertEquals(0, Mechanics.failures(null));
        assertEquals(Decision.RETRY, Mechanics.decide(true, Mechanics.failures(Map.of())));
        assertEquals(Decision.GIVE_UP, Mechanics.decide(true, Mechanics.failures(Map.of("failures", 1))));
    }
}
