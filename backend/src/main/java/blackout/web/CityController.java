package blackout.web;

import blackout.race.City;
import blackout.race.CityPlan;
import blackout.race.Track;
import java.util.List;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/** Serves the streets and the races, so the front end draws the same city the back end computes. */
@RestController
public class CityController {

    public record Circuit(String name, double width, List<Track.Point> line) { }

    public record Layout(int width, int height, double asphaltWidth, double streetWidth,
                         List<City.Street> streets, List<City.Street> ramps, List<Circuit> races,
                         City.Beach beach, List<CityPlan.Building> buildings, List<CityPlan.Prop> props) { }

    @GetMapping("/api/city")
    public Layout city() {
        return new Layout(Track.WIDTH, Track.HEIGHT, Track.ASPHALT_WIDTH, City.STREET_WIDTH, City.RIO.streets(), City.RIO.ramps(),
                Track.ALL.stream().map(t -> new Circuit(t.name(), t.width(), t.line())).toList(), City.BEACH,
                City.RIO.buildings(), City.RIO.props());
    }
}
