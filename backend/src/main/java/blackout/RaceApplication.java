package blackout;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

/** Entry point: Spring Boot starts a web server on port 8080. */
@SpringBootApplication
public class RaceApplication {
    public static void main(String[] args) {
        SpringApplication.run(RaceApplication.class, args);
    }
}
