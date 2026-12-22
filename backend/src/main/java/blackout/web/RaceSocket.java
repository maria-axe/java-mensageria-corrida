package blackout.web;

import blackout.backstage.Backstage;
import blackout.pits.RabbitPit;
import blackout.events.Event;
import blackout.race.Controls;
import blackout.race.Session;
import blackout.messaging.SendQueue;
import blackout.messaging.KafkaPublisher;
import jakarta.annotation.PreDestroy;
import java.io.IOException;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.handler.TextWebSocketHandler;
import tools.jackson.databind.json.JsonMapper;

/**
 * Each connected browser gets a session. The WebSocket thread receives the controls and the
 * orders, the clock thread moves your car and sends the state, and each bot has its own.
 */
@Component
public class RaceSocket extends TextWebSocketHandler {

    private static final class Driver {
        final Session session;
        volatile Controls controls =                     // written by one, read by another
                new Controls(false, false, false, false);

        Driver(Session session) {
            this.session = session;
        }
    }

    private final Map<WebSocketSession, Driver> drivers = new ConcurrentHashMap<>();
    private final ScheduledExecutorService clock = Executors.newSingleThreadScheduledExecutor();
    private final JsonMapper json;
    // a single producer for every race, behind an in-memory queue
    private final Backstage backstage;
    private final RabbitPit pit;
    private final KafkaPublisher kafka;
    private final SendQueue queue;

    public RaceSocket(JsonMapper json, Backstage backstage) {
        this.json = json;
        this.backstage = backstage;
        this.pit = new RabbitPit(backstage);
        this.kafka = new KafkaPublisher(backstage);
        this.queue = new SendQueue(1000, 1, kafka);
        clock.scheduleAtFixedRate(this::step, 0, 16, TimeUnit.MILLISECONDS);
    }

    private boolean sendTelemetry(Event event) {
        // marks before queueing, so the mark exists when the other thread picks it up
        if (backstage.choose(event)) {
            backstage.log("Queue", "Telemetry", "Your car reported where it is",
                    "The notice enters the in-memory queue, and the race goes on without waiting.");
        }
        return queue.publish(event);
    }

    public KafkaPublisher kafka() {
        return kafka;
    }

    public SendQueue queue() {
        return queue;
    }

    @Override
    public void afterConnectionEstablished(WebSocketSession session) {
        drivers.put(session, new Driver(new Session(this::sendTelemetry, pit)));
    }

    @Override
    protected void handleTextMessage(WebSocketSession session, TextMessage message) {
        Driver driver = drivers.get(session);
        if (driver == null) return;
        String text = message.getPayload();
        if (text.startsWith("{")) driver.controls = json.readValue(text, Controls.class);
        else driver.session.order(text);
    }

    @Override
    public void afterConnectionClosed(WebSocketSession session, CloseStatus status) {
        removeCar(session);
    }

    private void removeCar(WebSocketSession session) {
        Driver driver = drivers.remove(session);
        if (driver != null) driver.session.close();
    }

    private void step() {
        drivers.forEach((session, driver) -> {
            try {
                Session.State state = driver.session.step(driver.controls);
                if (state != null) session.sendMessage(new TextMessage(json.writeValueAsString(state)));
            } catch (IOException | RuntimeException e) {
                removeCar(session); // an error here must not stop the clock
            }
        });
    }

    @PreDestroy
    void disconnect() {
        clock.shutdownNow();
        queue.close();
        kafka.close();
        pit.close();
        drivers.values().forEach(p -> p.session.close());
    }
}
