package blackout.race;

import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;

/** A car in the race. Only one thread moves it; the others read the snapshot. */
final class Competitor {
    private static final double WORN_TYRE = 0.55;

    private final int number;
    private final Car car;
    private final AtomicReference<Snapshot> snapshot = new AtomicReference<>();
    private int finishOrder;
    private int lapsSeen, requests;
    private boolean wantsPit, inPit;
    private String request;
    private long givesUpAt;

    Competitor(int number, Car car) {
        this.number = number;
        this.car = car;
        publish();
    }

    int number() {
        return number;
    }

    Snapshot snapshot() {
        return snapshot.get();
    }

    /** Stopped in the pit? Leaves when the mechanic replies or when it gets tired of waiting. */
    boolean waitingForPit(Pit pit) {
        if (!inPit) return false;
        if (pit.ready(request)) {
            car.changeTyres();
            inPit = false;
        } else if (System.currentTimeMillis() >= givesUpAt) {
            pit.giveUp(request);
            inPit = false; // leaves with the old tyres
        }
        publish();
        return inPit;
    }

    /** When completing a lap, stops in the pit if it wants to. */
    void afterMoving(Pit pit, String raceId, int totalLaps, boolean requested, long waitMs) {
        boolean bot = number != 0;
        wantsPit |= requested || (bot && car.wear() > WORN_TYRE);
        if (car.laps() > lapsSeen) {
            lapsSeen = car.laps();
            if (wantsPit && lapsSeen < totalLaps) {
                request = raceId + ";" + number + ";" + ++requests;
                givesUpAt = System.currentTimeMillis() + waitMs;
                wantsPit = false;
                inPit = true;
                car.stop();
                pit.requestStop(request);
            }
        }
        publish();
    }

    /** Called by the car's owner thread, with a snapshot of each of the others. */
    void collide(Snapshot other) {
        if (other.number() != number && !other.inPit()) { // a car in the pit does not get in the way
            car.collide(other.x(), other.y(), other.angle() + other.slip(), other.speed());
        }
    }

    Track.Point back() {
        return car.back();
    }

    /** Both react here, because the same thread owns the player's car and the traffic. */
    void collide(Vehicle other) {
        Car.Hit hit = car.collide(other.x(), other.y(), other.angle(), other.speed(), other.halfLength());
        if (hit != null) other.shove(hit);
    }

    void collide(Furniture furniture) {
        furniture.touch(car);
    }

    /** Moves one step. Returns true if it has just won the race. */
    boolean advance(Controls controls, int totalLaps, AtomicInteger finishCount) {
        car.refresh(controls);
        boolean won = false;
        if (finishOrder == 0 && car.laps() >= totalLaps) {
            finishOrder = finishCount.incrementAndGet();
            won = finishOrder == 1;
        }
        publish(); // publishes the snapshot first, and only then tells it won
        return won;
    }

    private void publish() {
        snapshot.set(new Snapshot(number, car.x(), car.y(), car.angle(), car.speed(),
                car.laps(), car.travelledDistance(), finishOrder, car.wear(), inPit, wantsPit,
                car.slip(), car.drifting(), car.nitro(), car.nitroOn(), car.impact(),
                car.hits(), car.hitAngle(), car.hitForce()));
    }
}
