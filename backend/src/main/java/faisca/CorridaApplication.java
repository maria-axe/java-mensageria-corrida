package faisca;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

/** Ponto de entrada: o Spring Boot sobe um servidor web na porta 8080. */
@SpringBootApplication
public class CorridaApplication {
    public static void main(String[] args) {
        SpringApplication.run(CorridaApplication.class, args);
    }
}
