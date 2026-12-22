package faisca.bastidores;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import faisca.eventos.Evento;
import org.junit.jupiter.api.Test;

class BastidoresTest {
    private static Evento evento(int carro, long instante) {
        return new Evento(Evento.Tipo.TELEMETRIA, "p", carro, 0, 0, 0, 0, 0, instante);
    }

    @Test
    void acompanhaSoOSeuCarroDeTemposEmTempos() {
        Bastidores b = new Bastidores();
        assertFalse(b.escolher(evento(3, 10_000)));
        assertTrue(b.escolher(evento(0, 10_000)));
        assertFalse(b.escolher(evento(0, 11_000)));
        assertTrue(b.escolher(evento(0, 13_000)));
        assertTrue(b.marcado("p@10000"));
    }

    @Test
    void entregaSoOsPassosNovosEGuardaNoMaximo200() {
        Bastidores b = new Bastidores();
        for (int i = 0; i < 250; i++) b.anotar("Fila", "a", "t", "e");
        assertEquals(200, b.desde(0).size());
        assertEquals(2, b.desde(248).size());
    }
}
