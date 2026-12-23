package blackout.race;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;
import org.junit.jupiter.api.Test;

class TrafficTest {
    private static Snapshot at(double x, double y) {
        return new Competitor(0, new Car(City.RIO, x, y, 0)).snapshot();
    }

    @Test
    void sevenMinutesWithNoCrashNoJamAndNobodyOffTheStreet() {
        // these three cities jammed when vehicles did not reserve room after the crossing
        java.util.stream.LongStream.of(1, 3, 7).parallel().forEach(seed -> {
            Traffic traffic = new Traffic(Traffic.VEHICLES, seed);
            List<Vehicle> all = traffic.vehicles();
            int[] stopped = new int[all.size()];
            double[] travelled = new double[7]; // by everyone in the city, minute by minute
            int minute = 3_750, steps = travelled.length * minute;
            for (int step = 0; step < steps; step++) {
                traffic.step(null);
                for (int i = 0; i < all.size(); i++) {
                    Vehicle v = all.get(i);
                    // the expressway always flows: counting it would hide a jam in the city
                    if (v.number < Traffic.VEHICLES) travelled[step / minute] += v.speed();
                    stopped[i] = v.speed() < 0.05 ? stopped[i] + 1 : 0;
                    assertTrue(stopped[i] < 6_000, "vehicle " + i + " is stuck");
                    if (step % 10 != 0) continue;
                    assertTrue(City.RIO.onAsphalt(v.x(), v.y()));
                    for (int k = 0; k < i; k++) {
                        Vehicle o = all.get(k);
                        if (Math.hypot(v.x() - o.x(), v.y() - o.y()) > 80) continue;
                        Car probe = new Car(City.RIO, v.x(), v.y(), v.angle());
                        assertTrue(probe.collide(o.x(), o.y(), o.angle(), o.speed(), o.halfLength()) == null,
                                "seed " + seed + ", step " + step + ": " + v.view() + " touches " + o.view());
                    }
                }
            }
            double first = travelled[0], last = travelled[travelled.length - 1];
            assertTrue(last > first * 0.85, "a jam is growing: " + first + " then " + last);
        });
    }

    @Test
    void bothStreetsAreNeverOpenAndEachGetsItsTurn() {
        Traffic traffic = new Traffic(0, 1);
        StringBuilder first = new StringBuilder();
        for (int i = 0; i < 1200; i++) {
            traffic.step(null);
            first.append(traffic.lights().charAt(0));
        }
        assertEquals(64, traffic.lights().length());
        for (String light : List.of("0", "1", "2", "3", "4")) assertTrue(first.indexOf(light) >= 0);
        assertTrue(first.indexOf("03") < 0 && first.indexOf("30") < 0);
    }

    @Test
    void waitsBehindThePlayerAndHonks() {
        Traffic traffic = new Traffic(Traffic.VEHICLES, 5);
        Snapshot parked = at(1350, 2200 + Vehicle.LANE); // in the middle of a lane
        traffic.makeRoom(parked.x(), parked.y());
        boolean honked = false;
        for (int i = 0; i < 12_000; i++) {
            traffic.step(parked);
            for (Vehicle v : traffic.vehicles()) {
                honked |= v.view().honking();
                assertTrue(new Car(City.RIO, parked.x(), parked.y(), 0)
                        .collide(v.x(), v.y(), v.angle(), 0, v.halfLength()) == null, "ran into the player");
            }
        }
        assertTrue(honked);
    }

    @Test
    void aHitMovesACarAndLaterItDrivesOn() {
        Traffic traffic = new Traffic(1, 3);
        Vehicle v = traffic.vehicles().get(0);
        Snapshot far = at(-400, 2200);
        for (int i = 0; i < 100; i++) traffic.step(far);
        double x = v.x(), y = v.y();
        v.shove(new Car.Hit(-1, 0, 2, -6));
        for (int i = 0; i < 40; i++) traffic.step(far);
        assertTrue(v.x() - x > 10 && Math.abs(v.y() - y) < 1);
        assertEquals(0, v.speed());
        for (int i = 0; i < 2000; i++) traffic.step(far);
        assertTrue(Math.hypot(v.x() - x, v.y() - y) > 100);
    }

    @Test
    void leaningOnACarDoesNotHoldItForever() {
        Traffic traffic = new Traffic(1, 3);
        Vehicle v = traffic.vehicles().get(0);
        double x = v.x(), y = v.y(), farthest = 0;
        for (int i = 0; i < 2000; i++) {
            v.shove(new Car.Hit(-1, 0, 0.1, -0.2));
            traffic.step(null);
            farthest = Math.max(farthest, Math.hypot(v.x() - x, v.y() - y));
        }
        assertTrue(farthest > 200);
    }

    @Test
    void theStreetsAroundThePlayerStartFree() {
        Traffic traffic = new Traffic(Traffic.VEHICLES, 9);
        traffic.makeRoom(1000, 1000);
        assertTrue(traffic.vehicles().stream().allMatch(v -> Math.hypot(v.x() - 1000, v.y() - 1000) >= 420));
        assertEquals(12, traffic.near(-9000, -9000).size()); // only the police, for the map
    }
}
