package blackout.pits;

import com.rabbitmq.client.Channel;
import com.rabbitmq.client.Connection;
import com.rabbitmq.client.ConnectionFactory;
import com.rabbitmq.client.DeliverCallback;
import com.rabbitmq.client.MessageProperties;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.concurrent.ThreadLocalRandom;

/**
 * Consumer program: the mechanics share the same queue.
 * Optional arguments: how many mechanics (3) and chance of failure in % (20).
 */
public class Mechanics {
    public enum Decision { DONE, RETRY, GIVE_UP }

    private static final int CHANGE_MS = 3000;
    private static final String FAILURES = "failures";

    /** "failures" are the earlier ones of this request. */
    static Decision decide(boolean failed, int failures) {
        if (!failed) return Decision.DONE;
        return failures >= 1 ? Decision.GIVE_UP : Decision.RETRY;
    }

    /**
     * How many times the request has failed, written on the message itself. RabbitMQ's "redelivered"
     * flag does not serve: it is also on when a mechanic crashed, and that is not the request's fault.
     */
    static int failures(Map<String, Object> headers) {
        Object count = headers == null ? null : headers.get(FAILURES);
        return count instanceof Number n ? n.intValue() : 0;
    }

    public static void main(String[] args) throws Exception {
        int count = args.length > 0 ? Integer.parseInt(args[0]) : 3;
        int chance = args.length > 1 ? Integer.parseInt(args[1]) : 20;
        ConnectionFactory factory = new ConnectionFactory();
        factory.setHost(Queues.SERVER);
        Connection connection = factory.newConnection();
        for (int i = 1; i <= count; i++) {
            hire(connection, "mechanic " + i, chance);
        }
        System.out.println(count + " mechanics in the pit. (Ctrl+C to quit)");
    }

    private static void notify(Channel channel, String kind, String name, String request)
            throws java.io.IOException {
        channel.basicPublish("", Queues.DONE_QUEUE, MessageProperties.PERSISTENT_TEXT_PLAIN,
                String.join(";", kind, name, request).getBytes(StandardCharsets.UTF_8));
    }

    private static void hire(Connection connection, String name, int chance) throws Exception {
        Channel channel = connection.createChannel(); // one channel per mechanic
        Queues.declare(channel);
        channel.basicQos(1); // only gets another request after confirming the current one

        DeliverCallback serve = (tag, delivery) -> {
            long id = delivery.getEnvelope().getDeliveryTag();
            String request = new String(delivery.getBody(), StandardCharsets.UTF_8);
            System.out.println(name + ": changing tyres " + request);
            notify(channel, "TOOK", name, request);
            try {
                Thread.sleep(CHANGE_MS);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                return; // no ack: RabbitMQ delivers it to someone else
            }
            boolean failed = ThreadLocalRandom.current().nextInt(100) < chance;
            int failures = failures(delivery.getProperties().getHeaders());
            switch (decide(failed, failures)) {
                case DONE -> {
                    notify(channel, "DONE", name, request);
                    channel.basicAck(id, false); // only confirms after replying
                    System.out.println(name + ": done " + request);
                }
                case RETRY -> {
                    System.out.println(name + ": the wheel nut got stuck, back to the queue " + request);
                    notify(channel, "FAILED", name, request);
                    // a nack returns the message as it was, so a copy goes back with the new count.
                    // First the copy, then the ack: a crash in between repeats the request, never loses it
                    channel.basicPublish("", Queues.REQUESTS, MessageProperties.PERSISTENT_TEXT_PLAIN.builder()
                            .headers(Map.of(FAILURES, failures + 1)).build(), delivery.getBody());
                    channel.basicAck(id, false);
                }
                case GIVE_UP -> {
                    System.out.println(name + ": failed again, dead letter queue " + request);
                    notify(channel, "DEAD", name, request);
                    channel.basicNack(id, false, false);
                }
            }
        };
        channel.basicConsume(Queues.REQUESTS, false, serve, tag -> { });
    }
}
