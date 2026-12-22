package blackout.race;

/** What the driver asks for right now, be it you or a bot. */
public record Controls(boolean accelerate, boolean brake, boolean left, boolean right,
                       boolean handbrake, boolean nitro, boolean pit) {
    public Controls(boolean accelerate, boolean brake, boolean left, boolean right) {
        this(accelerate, brake, left, right, false, false, false);
    }
}
