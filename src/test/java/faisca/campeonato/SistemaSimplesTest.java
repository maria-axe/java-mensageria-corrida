package faisca.campeonato;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import faisca.eventos.Evento;
import org.junit.jupiter.api.Test;

class SistemaSimplesTest {
    @Test
    void somaOsPontosDoJogador() {
        SistemaSimples sistema = new SistemaSimples(0, 100);
        Evento evento = new Evento(Evento.Tipo.ENGRENAGEM, "ana", 1, 10, 0);
        assertTrue(sistema.publicar(evento));
        assertTrue(sistema.publicar(evento));
        assertEquals(20, sistema.pontosDe("ana"));
    }

    @Test
    void naoPerdeSomaComMuitasThreads() throws InterruptedException {
        SistemaSimples sistema = new SistemaSimples(0, 5_000);
        var resultado = Simulador.rodar(sistema, 50, 200, 10);
        assertEquals(0, resultado.perdidos());
        int soma = 0;
        for (int i = 0; i < 50; i++) soma += sistema.pontosDe("robo-" + i);
        assertEquals(resultado.enviados() * 10, soma);
    }
}
