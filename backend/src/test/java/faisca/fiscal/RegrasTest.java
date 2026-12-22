package faisca.fiscal;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import faisca.corrida.Pista;
import faisca.eventos.Evento;
import org.junit.jupiter.api.Test;

class RegrasTest {
    private static Evento evento(double x, double y, double velocidade, long instante) {
        return new Evento(Evento.Tipo.TELEMETRIA, "p", 1, x, y, velocidade, 0, 0, instante);
    }

    @Test
    void correrNaPistaNaoEFalta() {
        Regras regras = new Regras();
        for (int i = 0; i < 20; i++) {
            Pista.Ponto p = Pista.pontoEm(i * 36);
            assertTrue(regras.analisar(evento(p.x(), p.y(), 6, i * 96)).isEmpty());
        }
    }

    @Test
    void apontaVelocidadeESaltoImpossiveis() {
        Regras regras = new Regras();
        assertEquals(1, regras.analisar(evento(900, 1400, 20, 0)).size());
        assertEquals(1, regras.analisar(evento(1500, 1400, 4, 100)).size());
    }

    @Test
    void apontaAtalhoPelaGrama() {
        Regras regras = new Regras();
        double[][] caminho = {{900, 1400}, {900, 1200}, {900, 1050}, {900, 860}}; // corta da largada até o "U"
        int faltas = 0;
        for (int i = 0; i < caminho.length; i++) {
            faltas += regras.analisar(evento(caminho[i][0], caminho[i][1], 2, i * 1000L)).size();
        }
        assertEquals(1, faltas);
    }
}
