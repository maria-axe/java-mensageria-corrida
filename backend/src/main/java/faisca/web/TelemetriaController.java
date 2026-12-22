package faisca.web;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/** Mostra quantos eventos as corridas abertas já enviaram. */
@RestController
public class TelemetriaController {

    public record Contagem(long gravados, long perdidos, int naFila) { }

    private final CorridaSocket socket;

    public TelemetriaController(CorridaSocket socket) {
        this.socket = socket;
    }

    @GetMapping("/api/telemetria")
    public Contagem contagem() {
        return new Contagem(socket.kafka().confirmados(),
                socket.kafka().falhas() + socket.fila().descartados(),
                socket.fila().pendentes());
    }
}
