package blackout.web;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/** Shows how many events the open races have sent so far. */
@RestController
public class TelemetryController {

    public record Counter(long stored, long lost, int inQueue) { }

    private final RaceSocket socket;

    public TelemetryController(RaceSocket socket) {
        this.socket = socket;
    }

    @GetMapping("/api/telemetry")
    public Counter countdown() {
        return new Counter(socket.kafka().confirmed(),
                socket.kafka().failures() + socket.queue().dropped(),
                socket.queue().pending());
    }
}
