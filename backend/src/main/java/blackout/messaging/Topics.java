package blackout.messaging;

/** Kafka address and topic names, used by those who write and those who read. */
public final class Topics {
    private Topics() { }

    public static final String SERVER = "localhost:9092";
    public static final String TELEMETRY = "race.telemetry";
    public static final String RECEIPTS = "race.receipts";
}
