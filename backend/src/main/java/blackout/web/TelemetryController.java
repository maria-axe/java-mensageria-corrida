package blackout.web;

import blackout.messaging.KafkaPublisher;
import blackout.messaging.SendQueue;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/** Shows how many events the open races have sent so far. */
@RestController
public class TelemetryController {

    public record Counter(long stored, long lost, int inQueue) { }

    private final KafkaPublisher kafka;
    private final SendQueue queue;

    public TelemetryController(KafkaPublisher kafka, SendQueue queue) {
        this.kafka = kafka;
        this.queue = queue;
    }

    @GetMapping("/api/telemetry")
    public Counter counter() {
        return new Counter(kafka.confirmed(), kafka.failures() + queue.dropped(), queue.pending());
    }
}
