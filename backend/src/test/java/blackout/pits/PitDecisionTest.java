package blackout.pits;

import static org.junit.jupiter.api.Assertions.assertEquals;

import blackout.pits.Mechanics.Decision;
import org.junit.jupiter.api.Test;

class PitDecisionTest {
    @Test
    void aFailureIsRetriedOnceBeforeTheDeadLetterQueue() {
        assertEquals(Decision.DONE, Mechanics.decide(false, false));
        assertEquals(Decision.RETRY, Mechanics.decide(true, false));
        assertEquals(Decision.GIVE_UP, Mechanics.decide(true, true));
    }
}
