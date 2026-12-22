package blackout.pits;

import com.rabbitmq.client.Channel;
import com.rabbitmq.client.Connection;
import com.rabbitmq.client.ConnectionFactory;
import com.rabbitmq.client.DeliverCallback;
import com.rabbitmq.client.MessageProperties;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ThreadLocalRandom;

/**
 * Consumer program: the mechanics share the same queue.
 * Optional arguments: how many mechanics (3) and chance of failure in % (20).
 */
public class Mechanics {
    public enum Decision { DONE, RETRY, GIVE_UP }

    private static final int CHANGE_MS = 3000;

    static Decision decide(boolean failed, boolean alreadyTried) {
        if (!failed) return Decision.DONE;
        return alreadyTried ? Decision.GIVE_UP : Decision.RETRY;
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
            switch (decide(failed, delivery.getEnvelope().isRedeliver())) {
                case DONE -> {
                    notify(channel, "DONE", name, request);
                    channel.basicAck(id, false); // only confirms after replying
                    System.out.println(name + ": done " + request);
                }
                case RETRY -> {
                    System.out.println(name + ": the wheel nut got stuck, back to the queue " + request);
                    notify(channel, "FAILED", name, request);
                    channel.basicNack(id, false, true);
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
