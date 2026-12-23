package blackout.web;

import blackout.backstage.Backstage;
import blackout.events.Event;
import blackout.messaging.SendQueue;
import blackout.race.Controls;
import blackout.race.Pit;
import blackout.race.Session;
import jakarta.annotation.PostConstruct;
import jakarta.annotation.PreDestroy;
import java.io.IOException;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.handler.TextWebSocketHandler;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.json.JsonMapper;

/**
 * Each connected browser gets a session. The WebSocket thread receives the controls and the
 * orders, the clock thread moves your car and sends the state, and each bot has its own.
 */
@Component
public class RaceSocket extends TextWebSocketHandler {
    private static final Logger LOG = LoggerFactory.getLogger(RaceSocket.class);
    private static final int STEP_MS = 16;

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
    // the same ones for every race
    private final Backstage backstage;
    private final Pit pit;
    private final SendQueue queue;

    public RaceSocket(JsonMapper json, Backstage backstage, Pit pit, SendQueue queue) {
        this.json = json;
        this.backstage = backstage;
        this.pit = pit;
        this.queue = queue;
    }

    /** Only after the constructor: another thread must not see an object that is half built. */
    @PostConstruct
    void startClock() {
        clock.scheduleAtFixedRate(this::step, 0, STEP_MS, TimeUnit.MILLISECONDS);
    }

    private boolean sendTelemetry(Event event) {
        // marks before queueing, so the mark exists when the other thread picks it up
        if (backstage.choose(event)) {
            backstage.log("Queue", "Telemetry", "Your car reported where it is",
                    "The notice enters the in-memory queue, and the race goes on without waiting.");
        }
        return queue.publish(event);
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
        if (!text.startsWith("{")) {
            driver.session.order(text);
            return;
        }
        try {
            driver.controls = json.readValue(text, Controls.class);
        } catch (JacksonException e) {
            LOG.warn("Controls ignored, not valid: {}", e.getOriginalMessage());
        }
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
            } catch (IOException e) {
                LOG.debug("The browser left", e);
                end(session);
            } catch (RuntimeException e) {
                // an error here must not stop the clock, nor the other players
                LOG.error("Game ended by an error", e);
                end(session);
            }
        });
    }

    /** Closes the connection too, so the browser shows the notice instead of a frozen picture. */
    private void end(WebSocketSession session) {
        removeCar(session);
        try {
            session.close(CloseStatus.SERVER_ERROR);
        } catch (IOException e) {
            LOG.debug("The connection was already gone", e);
        }
    }

    @PreDestroy
    void stopClock() {
        clock.shutdownNow();
        drivers.values().forEach(p -> p.session.close());
    }
}
