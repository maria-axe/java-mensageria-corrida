package blackout.web;

import blackout.backstage.Backstage;
import java.util.List;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class BackstageController {

    @Configuration
    static class Config {
        @Bean
        Backstage backstage() {
            return new Backstage();
        }
    }

    private final Backstage backstage;

    public BackstageController(Backstage backstage) {
        this.backstage = backstage;
    }

    /** The front end asks: "what happened after step N?" */
    @GetMapping("/api/backstage")
    public List<Backstage.Step> steps(@RequestParam(defaultValue = "0") long since) {
        return backstage.since(since);
    }
}
