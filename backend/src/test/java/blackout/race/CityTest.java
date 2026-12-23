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
        for (int i = 0; i < 160; i++) car.refresh(new Controls(true, false, false, false));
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
}
