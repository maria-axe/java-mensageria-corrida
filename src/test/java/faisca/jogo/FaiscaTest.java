package faisca.jogo;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.Test;

class FaiscaTest {
    private static final Comandos PARADO = new Comandos(false, false, false);
    private static final Comandos PULAR = new Comandos(false, false, true);
    private static final Comandos DIREITA = new Comandos(false, true, false);

    private final Mapa mapa = new Mapa(
            "     ",
            "     ",
            "     ",
            "     ",
            "#####");
    private static final int CHAO = 4 * Mapa.BLOCO;

    private static void passos(Faisca f, Mapa m, Comandos c, int vezes) {
        for (int i = 0; i < vezes; i++) f.atualizar(c, m);
    }

    @Test
    void caiEParaNoChao() {
        Faisca f = new Faisca(10, 0);
        passos(f, mapa, PARADO, 100);
        assertTrue(f.noChao(mapa));
        assertEquals(CHAO, f.y() + Faisca.ALTURA, 1.0);
    }

    @Test
    void paraNaParede() {
        Faisca f = new Faisca(10, CHAO - Faisca.ALTURA);
        passos(f, mapa, DIREITA, 100);
        assertEquals(5 * Mapa.BLOCO, f.x() + Faisca.LARGURA, 1.0);
    }

    @Test
    void pulaQuandoEstaNoChao() {
        Faisca f = new Faisca(10, CHAO - Faisca.ALTURA);
        passos(f, mapa, PULAR, 5);
        assertTrue(f.y() < CHAO - Faisca.ALTURA);
    }

    @Test
    void naoPulaNoAr() {
        Faisca f = new Faisca(10, 0);
        passos(f, mapa, PULAR, 1);
        assertTrue(f.y() > 0);
    }

    @Test
    void naoAtravessaOTeto() {
        Mapa comTeto = new Mapa("#####", "     ", "     ", "#####");
        Faisca f = new Faisca(10, 3 * Mapa.BLOCO - Faisca.ALTURA);
        for (int i = 0; i < 40; i++) {
            f.atualizar(PULAR, comTeto);
            assertTrue(f.y() >= Mapa.BLOCO);
        }
    }
}
