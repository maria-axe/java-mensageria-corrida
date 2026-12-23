package blackout.pits;

import com.rabbitmq.client.Channel;
import com.rabbitmq.client.Connection;
import com.rabbitmq.client.ConnectionFactory;
import com.rabbitmq.client.MessageProperties;
import blackout.backstage.Backstage;
import blackout.race.Pit;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Set;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.ConcurrentHashMap;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * The race side: publishes the requests and listens to the replies. The cars just
 * leave the request in an in-memory queue, and one thread talks to RabbitMQ.
 */
public class RabbitPit implements Pit, AutoCloseable {
    private static final Logger LOG = LoggerFactory.getLogger(RabbitPit.class);
    private final BlockingQueue<String> toSend = new ArrayBlockingQueue<>(100);
    private final Set<String> waiting = ConcurrentHashMap.newKeySet();
    private final Set<String> doneOnes = ConcurrentHashMap.newKeySet();
    private final Thread sending = new Thread(this::send, "pit-sender");
    private volatile Connection connection; // created by the sending thread, closed by another
    private Channel channel;                // only for the sending thread

    private final Backstage backstage;

    public RabbitPit(Backstage backstage) {
        this.backstage = backstage;
        sending.setDaemon(true);
        sending.start();
    }

    @Override
    public void requestStop(String request) {
        waiting.add(request);
        log(request, "Car stopped and asked for a pit stop",
                "The request goes to an in-memory queue. The screen does not wait for the network.");
        toSend.offer(request); // queue full: the car leaves when its time limit ends
    }

    @Override
    public boolean ready(String request) {
        if (!doneOnes.remove(request)) return false;
        waiting.remove(request);
        log(request, "Car released", "The reply arrived and the car goes back with new tyres.");
        return true;
    }

    @Override
    public void giveUp(String request) {
        log(request, "Car got tired of waiting",
                "With no reply in time, it leaves with the old tyres.");
        waiting.remove(request);
        doneOnes.remove(request);
    }

    // the request is "race;car;number"
    private void log(String request, String title, String explanation) {
        String[] v = request.split(";");
        String car = v.length > 1 ? (v[1].equals("0") ? "your car" : "bot " + v[1]) : request;
        backstage.log("RabbitMQ", "Pit stop: " + car, title, explanation);
    }

    private void send() {
        while (!Thread.currentThread().isInterrupted()) {
            try {
                String request = toSend.take();
                if (!waiting.contains(request)) continue; // the car has already left
                connect();
                channel.basicPublish("", Queues.REQUESTS, MessageProperties.PERSISTENT_TEXT_PLAIN,
                        request.getBytes(StandardCharsets.UTF_8));
                log(request, "RabbitMQ received the request",
                        "Waits in the race.pits queue until a mechanic is free.");
            } catch (InterruptedException e) {
                return;
            } catch (Exception e) {
                LOG.warn("Request not sent to RabbitMQ: {}", e.toString());
                backstage.log("RabbitMQ", "Pit stop", "Request not sent",
                        "RabbitMQ is down.");
            }
        }
    }

    private void connect() throws Exception {
        if (connection != null) return; // after the first time, the client reconnects by itself
        ConnectionFactory factory = new ConnectionFactory();
        factory.setHost(Queues.SERVER);
        factory.setConnectionTimeout(2000);
        Connection created = factory.newConnection();
        try {
            openChannels(created);
        } catch (Exception e) {
            created.abort(); // otherwise each new attempt would leave one more connection open
            throw e;
        }
        connection = created;
    }

    private void openChannels(Connection created) throws IOException {
        channel = created.createChannel(); // sending channel, used only by this thread
        Queues.declare(channel);
        Channel replies = created.createChannel(); // separate reading channel
        replies.basicConsume(Queues.DONE_QUEUE, true, (tag, delivery) -> {
            // message from the mechanic: TYPE;name;request
            String[] v = new String(delivery.getBody(), StandardCharsets.UTF_8).split(";", 3);
            if (v.length < 3 || !waiting.contains(v[2])) return; // an old message is ignored
            switch (v[0]) {
                case "TOOK" -> log(v[2], v[1] + " took the request",
                        "Each request goes to a single mechanic, who takes one at a time.");
                case "FAILED" -> log(v[2], v[1] + " failed: back to the queue",
                        "It returns with a note: it has already failed once.");
                case "DEAD" -> log(v[2], v[1] + " failed again",
                        "The request went to the dead letter queue, for analysis.");
                case "DONE" -> {
                    log(v[2], v[1] + " finished",
                            "Replied and sent the ack: the request leaves the queue.");
                    doneOnes.add(v[2]);
                }
                default -> { }
            }
        }, tag -> { });
    }

    @Override
    public void close() {
        sending.interrupt();
        try {
            if (connection != null) connection.close();
        } catch (IOException e) {
            LOG.warn("RabbitMQ did not close well: {}", e.toString());
        }
    }
}
