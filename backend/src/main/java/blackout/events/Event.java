package blackout.events;

/**
 * A notice that something happened. In Kafka it travels as text, with the fields
 * separated by semicolons.
 */
public record Event(Kind kind, String raceId, int car, double x, double y,
                     double speed, int lap, double travelledDistance, long instant, int track) {

    public enum Kind { TELEMETRY, PIT_STOP, FINISH_LINE }

    /** On the first track. */
    public Event(Kind kind, String raceId, int car, double x, double y, double speed, int lap,
                 double travelledDistance, long instant) {
        this(kind, raceId, car, x, y, speed, lap, travelledDistance, instant, 0);
    }

    public String toText() {
        return String.join(";", kind.name(), raceId, String.valueOf(car), String.valueOf(x),
                String.valueOf(y), String.valueOf(speed), String.valueOf(lap),
                String.valueOf(travelledDistance), String.valueOf(instant), String.valueOf(track));
    }

    public static Event fromText(String text) {
        String[] p = text.split(";");
        return new Event(Kind.valueOf(p[0]), p[1], Integer.parseInt(p[2]),
                Double.parseDouble(p[3]), Double.parseDouble(p[4]), Double.parseDouble(p[5]),
                Integer.parseInt(p[6]), Double.parseDouble(p[7]), Long.parseLong(p[8]),
                p.length > 9 ? Integer.parseInt(p[9]) : 0); // Kafka still keeps events from before the second track
    }
}
