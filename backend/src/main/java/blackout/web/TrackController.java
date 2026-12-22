package blackout.web;

import blackout.race.Track;
import java.util.List;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/** Serves the layout, so the front end draws the same track the back end computes. */
@RestController
public class TrackController {

    public record Layout(int width, int height, double asphaltWidth, List<Track.Point> line) { }

    @GetMapping("/api/track")
    public Layout track() {
        return new Layout(Track.WIDTH, Track.HEIGHT, Track.ASPHALT_WIDTH, Track.line());
    }
}
