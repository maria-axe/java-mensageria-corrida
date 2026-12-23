package blackout.pits;

import com.rabbitmq.client.Channel;
import java.io.IOException;
import java.util.Map;

/** The queue names. Whoever sends and whoever consumes declare them the same way. */
public final class Queues {
    private Queues() { }

    /** The environment variable RABBITMQ_HOST changes it, with no need to compile again. */
    public static final String SERVER = System.getenv().getOrDefault("RABBITMQ_HOST", "localhost");
    public static final String REQUESTS = "race.pits";
    public static final String DONE_QUEUE = "race.pits.done";
    public static final String DEAD = "race.pits.dead";

    public static void declare(Channel channel) throws IOException {
        // "true" right after the name = durable queue
        channel.queueDeclare(DEAD, true, false, false, null);
        channel.queueDeclare(DONE_QUEUE, true, false, false, null);
        // whatever the request queue rejects for good goes to the dead letter queue
        channel.queueDeclare(REQUESTS, true, false, false,
                Map.of("x-dead-letter-exchange", "", "x-dead-letter-routing-key", DEAD));
    }
}
