package faisca.web;

import faisca.bastidores.Bastidores;
import java.util.List;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class BastidoresController {

    @Configuration
    static class Config {
        @Bean
        Bastidores bastidores() {
            return new Bastidores();
        }
    }

    private final Bastidores bastidores;

    public BastidoresController(Bastidores bastidores) {
        this.bastidores = bastidores;
    }

    /** O front pergunta: "o que aconteceu depois do passo N?" */
    @GetMapping("/api/bastidores")
    public List<Bastidores.Passo> passos(@RequestParam(defaultValue = "0") long desde) {
        return bastidores.desde(desde);
    }
}
