package blackout.race;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.Random;
import org.junit.jupiter.api.Test;

class CityTest {
    @Test
    void sideStreetsAreOpenAndBlocksAreNot() {
        assertTrue(City.RIO.onAsphalt(2390, 1000));
        assertNull(City.RIO.wall(2390, 1000));
        assertFalse(City.RIO.onAsphalt(2390 + 200, 830)); // inside a block
        Ground.Wall wall = City.RIO.wall(2390 + 200, 830);
        assertNull(City.RIO.wall(wall.x() - wall.nx(), wall.y() - wall.ny()));
    }

    @Test
    void reachesTheSecondRaceThroughASideStreet() {
        Car car = new Car(City.RIO, 2390, 2100, -Math.PI / 2);
        for (int i = 0; i < 450; i++) car.refresh(new Controls(true, false, false, false));
        assertTrue(Track.UPTOWN.onAsphalt(car.x(), -475) && car.y() < -200);
        assertTrue(Math.abs(car.x() - 2390) < 1);
    }

    @Test
    void aRampLeadsToTheExpressway() {
        Car car = new Car(City.RIO, 1680, -1400, -Math.PI / 2);
        for (int i = 0; i < 180; i++) car.refresh(new Controls(true, false, false, false));
        assertTrue(Track.EXPRESSWAY.onAsphalt(car.x(), car.y()));
        assertNotNull(City.RIO.wall(1000, -2000)); // but there is no other way through the buildings
    }

    @Test
    void nobodyLeavesTheStreetsHoweverBadlyTheyDrive() {
        Random luck = new Random(7);
        for (int k = 0; k < 40; k++) {
            Car car = k % 2 == 0 ? new Car(City.RIO, 2390, 1000, luck.nextDouble() * 6)
                    : new Car(City.RIO, 1300, -2400, luck.nextDouble() * 6);
            Controls controls = null;
            for (int i = 0; i < 3000; i++) {
                if (i % 40 == 0) controls = new Controls(luck.nextInt(8) > 0, luck.nextInt(9) == 0, luck.nextInt(3) == 0,
                        luck.nextInt(3) == 0, luck.nextInt(6) == 0, luck.nextBoolean(), false);
                car.refresh(controls);
                Ground.Wall wall = City.RIO.wall(car.x(), car.y());
                assertTrue(wall == null || Math.hypot(wall.x() - car.x(), wall.y() - car.y()) < 0.01);
            }
        }
    }

    @Test
    void theBeachIsOnlyReachedByItsEntrances() {
        double entrance = City.BEACH.entrances().get(1), closed = entrance + 300;
        assertTrue(driveSouth(entrance) >= City.BEACH.y2() - 1, "goes down to the water, and stops there");
        assertTrue(driveSouth(closed) < City.BEACH.y1(), "the promenade is for people");
        assertFalse(City.RIO.onAsphalt(entrance, 2550), "sand is slower than asphalt");
    }

    @Test
    void aCarCanAlwaysLeaveTheBeach() {
        // skimming the water, with the nose towards the sea: steering to the sand is enough
        Car wet = new Car(City.RIO, 1900, City.BEACH.y2(), 0.6);
        for (int i = 0; i < 120; i++) wet.refresh(new Controls(true, false, true, false));
        assertTrue(wet.y() < City.BEACH.y2() - 60, "still in the water: " + wet.y());

        Car leaving = new Car(City.RIO, City.BEACH.entrances().get(2), 2560, -Math.PI / 2);
        for (int i = 0; i < 300 && leaving.y() > 2300; i++) leaving.refresh(new Controls(true, false, false, false));
        assertTrue(City.RIO.onAsphalt(leaving.x(), leaving.y()));
    }

    /** From the avenue towards the sea, for ten seconds. Returns how far it got. */
    private static double driveSouth(double x) {
        Car car = new Car(City.RIO, x, 2200, Math.PI / 2);
        for (int i = 0; i < 600; i++) car.refresh(new Controls(true, false, false, false));
        assertTrue(car.y() <= City.BEACH.y2() + 0.5);
        return car.y();
    }
}
