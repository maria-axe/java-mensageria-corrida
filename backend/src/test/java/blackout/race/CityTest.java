package blackout.race;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.Random;
import org.junit.jupiter.api.Test;

class CityTest {
    @Test
    void onlyWhatIsBuiltStopsACar() {
        assertTrue(City.RIO.onAsphalt(2390, 1000));
        assertNull(City.RIO.wall(2390, 1000));
        assertFalse(City.RIO.onAsphalt(2390 + 102, 1000));
        assertNull(City.RIO.wall(2390 + 102, 1000), "the sidewalk is open");
        assertTrue(City.RIO.firm(2390 + 102, 1000), "and as fast as the street");
        for (CityPlan.Building b : City.RIO.buildings()) {
            Ground.Wall wall = City.RIO.wall(b.x(), b.y());
            if (b.y() > -1690) assertNotNull(wall, b + " can be driven through");
        }
    }

    @Test
    void nothingIsBuiltOnTheStreetsNorOnTheBeach() {
        for (CityPlan.Building b : City.RIO.buildings()) {
            for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) {
                double x = b.x() + i * b.halfWidth(), y = b.y() + j * b.halfDepth();
                assertFalse(City.RIO.onAsphalt(x, y), b + " is on a street");
                assertTrue(y < 2200, b + " is on the beach");
            }
        }
        for (CityPlan.Prop p : City.RIO.props()) {
            if (!p.kind().car()) assertFalse(City.RIO.onAsphalt(p.x(), p.y()), p + " is on a street");
        }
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
                assertFree(car);
            }
        }
    }

    @Test
    void aCarNeverGetsStuckInTheCity() {
        Random luck = new Random(11);
        for (int k = 0; k < 60; k++) {
            Car car = new Car(City.RIO, 700 + luck.nextInt(3000), 2240, -luck.nextDouble() * Math.PI);
            Furniture furniture = new Furniture();
            Controls controls = null;
            for (int i = 0; i < 2500; i++) {
                if (i % 50 == 0) controls = new Controls(luck.nextInt(8) > 0, luck.nextInt(9) == 0, luck.nextInt(4) == 0, luck.nextInt(4) == 0);
                car.refresh(controls);
                furniture.touch(car);
            }
            double x = car.x(), y = car.y(), farthest = 0;
            for (int i = 0; i < 1200; i++) { // what anyone would do: back a bit while turning, then forward
                boolean back = i / 100 % 2 == 0;
                car.refresh(new Controls(!back, back, back == (i / 600 == 0), back != (i / 600 == 0)));
                furniture.touch(car);
                farthest = Math.max(farthest, Math.hypot(car.x() - x, car.y() - y));
            }
            assertTrue(farthest > 40, "stuck at " + x + " " + y + ": moved " + farthest);
        }
    }

    @Test
    void aLamppostFallsAndATreeDoesNot() {
        CityPlan.Prop post = prop(CityPlan.Kind.LAMPPOST), tree = prop(CityPlan.Kind.TREE);
        Furniture furniture = new Furniture();
        Car car = towards(post, 60);
        for (int i = 0; i < 100; i++) {
            car.refresh(new Controls(true, false, false, false));
            furniture.touch(car);
        }
        assertTrue(furniture.fallen().stream().anyMatch(f -> f.id() == post.id()));
        assertTrue(car.x() > post.x() + 20, "the car goes on");

        car = towards(tree, 60);
        for (int i = 0; i < 100; i++) {
            car.refresh(new Controls(true, false, false, false));
            furniture.touch(car);
            assertTrue(Math.hypot(car.x() - tree.x(), car.y() - tree.y()) > tree.kind().radius, "through the trunk");
        }
        assertTrue(car.hits() > 0);
    }

    /** One that stands alone beside the northern part of the shore avenue, where the way along it is free. */
    private static CityPlan.Prop prop(CityPlan.Kind kind) {
        return City.RIO.props().stream().filter(p -> p.kind() == kind && Math.abs(p.y() - 2036) < 1)
                .filter(p -> City.RIO.props().stream().noneMatch(o -> o != p && Math.abs(o.y() - p.y()) < 30 && o.x() < p.x() + 40 && o.x() > p.x() - 90))
                .findFirst().orElseThrow();
    }

    private static Car towards(CityPlan.Prop p, double from) {
        return new Car(City.RIO, p.x() - from, p.y(), 0);
    }

    private static void assertFree(Car car) {
        for (int end = -1; end <= 1; end++) {
            double x = car.x() + end * 9 * Math.cos(car.angle()), y = car.y() + end * 9 * Math.sin(car.angle());
            Ground.Wall wall = City.RIO.wall(x, y);
            assertTrue(wall == null || Math.hypot(wall.x() - x, wall.y() - y) < 0.01, "inside a wall at " + x + " " + y);
        }
    }

    @Test
    void theBeachIsOpenEverywhere() {
        for (double x = City.BEACH.x1() + 40; x < City.BEACH.x2() - 40; x += 97) {
            assertTrue(driveSouth(x) >= City.BEACH.y2() - 1, "from the avenue to the water, at " + x);
        }
        assertFalse(City.RIO.firm(1400, 2550), "sand is slower than asphalt");
    }

    @Test
    void aCarCanAlwaysLeaveTheBeach() {
        // skimming the water, with the nose towards the sea: steering to the sand is enough
        Car wet = new Car(City.RIO, 1900, City.BEACH.y2(), 0.6);
        for (int i = 0; i < 120; i++) wet.refresh(new Controls(true, false, true, false));
        assertTrue(wet.y() < City.BEACH.y2() - 60, "still in the water: " + wet.y());

        Car leaving = new Car(City.RIO, 2745, 2560, -Math.PI / 2);
        for (int i = 0; i < 300 && leaving.y() > 2300; i++) leaving.refresh(new Controls(true, false, false, false));
        assertTrue(City.RIO.onAsphalt(leaving.x(), leaving.y()));
    }

    /** From the avenue towards the sea, for ten seconds. Returns how far it got. */
    private static double driveSouth(double x) {
        Car car = new Car(City.RIO, x, 2200, Math.PI / 2);
        double farthest = 0; // it bounces a little at the edge of the water
        for (int i = 0; i < 600; i++) {
            car.refresh(new Controls(true, false, false, false));
            farthest = Math.max(farthest, car.y());
        }
        assertTrue(farthest <= City.BEACH.y2() + 9.5);
        return farthest;
    }
}
