package faisca.web;

import faisca.corrida.Pista;
import java.util.List;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/** Entrega o traçado, para o front desenhar o mesmo que o back calcula. */
@RestController
public class PistaController {

    public record Tracado(int largura, int altura, double larguraAsfalto, List<Pista.Ponto> linha) { }

    @GetMapping("/api/pista")
    public Tracado pista() {
        return new Tracado(Pista.LARGURA, Pista.ALTURA, Pista.LARGURA_ASFALTO, Pista.linha());
    }
}
