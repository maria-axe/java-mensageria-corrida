package blackout.race;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.Random;
import org.junit.jupiter.api.Test;

class CityTest {
    @Test
    void sideStreetsAreOpenAndBlocksAreNot() {
        assertTrue(City.RIO.onAsphalt(2350, 1000));
        assertNull(City.RIO.wall(2350, 1000));
        assertFalse(City.RIO.onAsphalt(2350 + 200, 1000)); // inside a block
        Ground.Wall wall = City.RIO.wall(2350 + 200, 1000);
        assertNull(City.RIO.wall(wall.x() - wall.nx(), wall.y() - wall.ny()));
    }

    @Test
    void reachesTheSecondRaceThroughASideStreet() {
        Car car = new Car(City.RIO, 2350, 2100, -Math.PI / 2);
        for (int i = 0; i < 400; i++) car.refresh(new Controls(true, false, false, false));
        assertTrue(Track.UPTOWN.onAsphalt(car.x(), -175) && car.y() < 0);
        assertTrue(Math.abs(car.x() - 2350) < 1);
    }

    @Test
    void nobodyLeavesTheStreetsHoweverBadlyTheyDrive() {
        Random luck = new Random(7);
        for (int k = 0; k < 40; k++) {
            Car car = new Car(City.RIO, 2350, 1000, luck.nextDouble() * 6);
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
