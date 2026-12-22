package faisca.corrida;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;

class CorridaTest {
    @Test
    void todosOsPerfisDeRoboCompletamAProvaSemSairDaPista() {
        AtomicInteger chegadas = new AtomicInteger();
        for (int i = 0; i < 15; i++) {
            double velocidade = 4.0 + (i % 5) * 0.3, faixa = (i % 3 - 1) * 35;
            Competidor c = new Competidor(i + 1, new Carro(30, 0));
            for (int passo = 0; passo < 15_000 && c.foto().chegada() == 0; passo++) {
                c.andar(Robo.decidir(c.foto(), velocidade, faixa), Corrida.VOLTAS, chegadas);
                assertTrue(Pista.noAsfalto(c.foto().x(), c.foto().y()), "robô " + i + " saiu");
            }
            assertEquals(i + 1, c.foto().chegada());
        }
    }

    @Test
    void comBatidasOsDezRobosAindaTerminamAProva() {
        AtomicInteger chegadas = new AtomicInteger();
        var robos = new java.util.ArrayList<Competidor>();
        for (int i = 0; i < 10; i++) {
            robos.add(new Competidor(i + 1,
                    new Carro(30 + (i / 2) * 60, i % 2 == 0 ? -35 : 35)));
        }
        for (int passo = 0; passo < 20_000 && chegadas.get() < 10; passo++) {
            for (int i = 0; i < 10; i++) {
                Competidor c = robos.get(i);
                robos.forEach(outro -> c.colidir(outro.foto()));
                c.andar(Robo.decidir(c.foto(), 4.0 + (i % 5) * 0.3, (i % 3 - 1) * 35),
                        Corrida.VOLTAS, chegadas);
            }
        }
        assertEquals(10, chegadas.get());
    }

    @Test
    void paraTudoQuandoOPrimeiroChega() throws InterruptedException {
        try (Corrida corrida = new Corrida(3, 0, 0)) { // 0 voltas: vence no primeiro passo
            Thread.sleep(200);
            assertTrue(corrida.encerrada());
            var resultado = corrida.classificacao();
            assertEquals(1, resultado.get(0).chegada());
            Thread.sleep(100);
            corrida.moverJogador(new Comandos(true, false, false, false));
            assertEquals(resultado, corrida.classificacao());
        }
    }

    @Test
    void robosSoAndamDepoisDaLargada() throws InterruptedException {
        try (Corrida corrida = new Corrida(10, 400)) {
            double antes = corrida.classificacao().get(0).percorrido();
            Thread.sleep(100);
            assertEquals(antes, corrida.classificacao().get(0).percorrido());
            Thread.sleep(900);
            assertTrue(corrida.classificacao().get(0).percorrido() > antes);
            assertEquals(11, corrida.classificacao().size());
            assertEquals(0, corrida.classificacao().get(10).numero()); // você, parado, em último
        }
    }
}
