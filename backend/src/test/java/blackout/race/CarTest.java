package blackout.race;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.Test;

class CarTest {
    private static final Controls ACCELERATE = new Controls(true, false, false, false);
    private static final Controls TURN = new Controls(false, false, false, true);

    @Test
    void acceleratesUpToTheAsphaltLimit() {
        Car car = new Car(Track.SHORE, 0, 0);
        for (int i = 0; i < 60; i++) car.refresh(ACCELERATE);
        assertTrue(car.speed() > 4 && car.speed() <= Car.TOP_SPEED);
    }

    @Test
    void leavingTheRoadSlowsTheCar() {
        Car offRoad = new Car(Track.SHORE, -300, 130), onAsphalt = new Car(Track.SHORE, -300, 0);
        for (int i = 0; i < 120; i++) {
            offRoad.refresh(ACCELERATE);
            onAsphalt.refresh(ACCELERATE);
        }
        assertTrue(offRoad.speed() < onAsphalt.speed() * 0.7);
    }

    @Test
    void nitroExceedsTheLimitAndRunsOut() {
        Car car = new Car(Track.SHORE, 0, 0);
        for (int i = 0; i < 80; i++) car.refresh(ACCELERATE);
        double full = car.nitro();
        for (int i = 0; i < 90; i++) {
            car.refresh(new Controls(true, false, false, false, false, true, false));
        }
        assertTrue(car.speed() > Car.TOP_SPEED);
        assertTrue(car.speed() <= Car.TOP_SPEED_WITH_NITRO);
        assertTrue(car.nitro() < full);
    }

    @Test
    void theHandbrakeDriftsAndTheCarRecovers() {
        Car car = new Car(Track.SHORE, 0, 0);
        for (int i = 0; i < 100; i++) car.refresh(ACCELERATE);
        double nitro = car.nitro();
        for (int i = 0; i < 30; i++) {
            car.refresh(new Controls(true, false, true, false, true, false, false));
        }
        assertTrue(car.drifting());
        assertTrue(Math.abs(car.slip()) > 0.3);
        assertTrue(car.speed() > 4); // slides, does not stop
        assertTrue(car.nitro() > nitro);
        for (int i = 0; i < 60; i++) car.refresh(ACCELERATE);
        assertTrue(!car.drifting() && Math.abs(car.slip()) < 0.1);
    }

    @Test
    void aStoppedCarDoesNotTurn() {
        Car car = new Car(Track.SHORE, 0, 0);
        car.refresh(TURN);
        assertEquals(0, car.angle());
    }

    @Test
    void holdingTheBrakeEngagesReverse() {
        Car car = new Car(Track.SHORE, 0, 0);
        double start = car.x();
        for (int i = 0; i < 60; i++) car.refresh(new Controls(false, true, false, false));
        assertEquals(-2, car.speed(), 0.01);
        assertTrue(car.x() < start);
    }

    @Test
    void touchingCarsMoveApartAndTheRearOneSlowsDown() {
        Car back = new Car(Track.SHORE, 0, 0);
        for (int i = 0; i < 60; i++) back.refresh(ACCELERATE);
        double before = back.speed(), x = back.x();

        back.collide(x + 30, back.y(), 0, 0); // someone stopped right ahead

        assertTrue(back.x() < x);
        assertTrue(back.speed() < before);
    }

    @Test
    void theBarrierKeepsTheCarNearTheTrack() {
        Car car = new Car(Track.SHORE, 0, 0);
        for (int i = 0; i < 1500; i++) {
            car.refresh(new Controls(true, false, false, i < 40)); // turns and keeps pushing
            assertTrue(Track.SHORE.position(car.x(), car.y()).distanceToLine()
                    <= Track.ASPHALT_WIDTH / 2 + Track.RUNOFF + 0.5);
        }
    }

    @Test
    void aShortcutOnlyCountsIfItIsNotShorter() {
        // across the block, from the avenue by the sea to the street behind it: 535 instead of thousands
        Car car = new Car(City.RIO, Track.SHORE, -200, 0);
        double before = car.travelledDistance();
        for (int i = 0; i < 400 && car.y() > 1665; i++) {
            double error = Math.IEEEremainder(Math.atan2(car.y() > 2290 ? 0 : -90, 1680 - car.x() + 90) - car.angle(), 2 * Math.PI);
            if (car.x() > 1640) error = Math.IEEEremainder(-Math.PI / 2 - car.angle(), 2 * Math.PI);
            car.refresh(new Controls(car.speed() < 3, false, error < -0.03, error > 0.03));
        }
        assertTrue(car.y() <= 1665);
        for (int i = 0; i < 60; i++) car.refresh(new Controls(false, true, false, false));
        assertTrue(car.back() != null && car.back().y() > 2000, "must go back to the avenue");
        assertTrue(car.travelledDistance() - before < 400);
    }

    @Test
    void completesALap() {
        Car car = new Car(Track.SHORE, 0, 0);
        for (int i = 0; i < 5000 && car.laps() == 0; i++) {
            // simple driver: aims at a point slightly ahead on the centre line
            double here = Track.SHORE.position(car.x(), car.y()).progress();
            Track.Point target = Track.SHORE.pointAt(here + 90);
            double error = Math.IEEEremainder(
                    Math.atan2(target.y() - car.y(), target.x() - car.x()) - car.angle(),
                    2 * Math.PI);
            car.refresh(new Controls(car.speed() < 4, false, error < -0.03, error > 0.03));
            assertTrue(Track.SHORE.onAsphalt(car.x(), car.y()));
        }
        assertEquals(1, car.laps());
    }

    @Test
    void aCrashTellsWhichSideOfTheCarWasHit() {
        Car front = new Car(Track.SHORE, 0, 0), side = new Car(Track.SHORE, 0, 0);
        for (int i = 0; i < 100; i++) front.refresh(ACCELERATE);
        assertEquals(0, front.hits());
        front.collide(front.x() + 30, front.y(), 0, 0);
        assertEquals(1, front.hits());
        assertEquals(0, front.hitAngle(), 0.3);
        front.collide(front.x() + 25, front.y(), 0, 0);
        assertEquals(1, front.hits(), "the same crash does not count twice");

        for (int i = 0; i < 30; i++) side.refresh(new Controls(false, false, false, false));
        side.collide(side.x(), side.y() + 15, -Math.PI / 2, 6); // someone coming from the right
        assertEquals(1, side.hits());
        assertEquals(Math.PI / 2, side.hitAngle(), 0.8);
    }
}
