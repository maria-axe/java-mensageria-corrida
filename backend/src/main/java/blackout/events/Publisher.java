package blackout.events;

/** Whoever receives the events. Returns false if the event was lost. */
public interface Publisher {
    boolean publish(Event event);
}
