package blackout.race;

/** The pit, as seen by the race. Who serves it, and how, is up to another layer. */
public interface Pit {
    /** Sends the request without waiting. */
    void requestStop(String request);

    /** Can the car of this request leave now? */
    boolean ready(String request);

    /** The car got tired of waiting. */
    default void giveUp(String request) { }
}
