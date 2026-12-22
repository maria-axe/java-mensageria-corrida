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
        Pista.Ponto de = Pista.largada();
        Pista.Ponto ate = Pista.pontoEm(Pista.comprimento() * 0.7); // lá do outro lado
        int passos = (int) Math.ceil(Math.hypot(ate.x() - de.x(), ate.y() - de.y()) / 200);
        int faltas = 0;
        for (int i = 0; i <= passos; i++) { // em linha reta, por fora do asfalto
            double f = (double) i / passos;
            faltas += regras.analisar(evento(de.x() + (ate.x() - de.x()) * f,
                    de.y() + (ate.y() - de.y()) * f, 2, i * 1000L)).size();
        }
        assertEquals(1, faltas);
    }
}
