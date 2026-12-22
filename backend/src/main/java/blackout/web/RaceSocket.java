package blackout.web;

import blackout.backstage.Backstage;
import blackout.pits.RabbitPit;
import blackout.events.Event;
import blackout.race.Controls;
import blackout.race.Race;
import blackout.race.Snapshot;
import blackout.messaging.SendQueue;
import blackout.messaging.KafkaPublisher;
import jakarta.annotation.PreDestroy;
import java.io.IOException;
import java.util.List;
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
 * Each connected browser gets a race. The WebSocket thread receives the
 * controls, the clock thread moves your car and sends the state, and each bot has its own.
 */
@Component
public class RaceSocket extends TextWebSocketHandler {

    /** The cars come in standings order; yours is number 0. */
    public record RaceState(int countdown, int raceLaps, boolean over,
                         List<Snapshot> cars) { }

    private static final class Driver {
        final Race race = new Race(10, 3000);
        volatile Controls controls =                     // written by one, read by another
                new Controls(false, false, false, false);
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
        Driver driver = new Driver();
        driver.race.onPublish(this::sendTelemetry);
        driver.race.usePit(pit);
        drivers.put(session, driver);
    }

    @Override
    protected void handleTextMessage(WebSocketSession session, TextMessage message) {
        Driver driver = drivers.get(session);
        if (driver == null) return;
        switch (message.getPayload()) {
            case "pause" -> driver.race.pause();
            case "resume" -> driver.race.resume();
            default -> driver.controls = json.readValue(message.getPayload(), Controls.class);
        }
    }

    @Override
    public void afterConnectionClosed(WebSocketSession session, CloseStatus status) {
        removeCar(session);
    }

    private void removeCar(WebSocketSession session) {
        Driver driver = drivers.remove(session);
        if (driver != null) driver.race.close(); // ends the bot threads
    }

    private void step() {
        drivers.forEach((session, driver) -> {
            try {
                Race race = driver.race;
                if (race.paused()) return; // nothing changed, nothing to send
                race.movePlayer(driver.controls);
                boolean over = race.over(); // before the standings
                session.sendMessage(new TextMessage(json.writeValueAsString(new RaceState(
                        race.secondsToStart(), Race.LAPS, over,
                        race.standings()))));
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
        drivers.values().forEach(p -> p.race.close());
    }
}
