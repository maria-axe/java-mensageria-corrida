package faisca.jogo;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.Test;

class FaseTest {
    @Test
    void leBlocosEPontoDePartida() {
        Fase fase = Fase.deTexto("\n P\n####\n");
        assertTrue(fase.mapa().solido(0, 2));
        assertEquals(4, fase.mapa().colunas());
        assertEquals(Mapa.BLOCO, fase.inicioX());
        assertEquals(2 * Mapa.BLOCO, fase.inicioY() + Faisca.ALTURA);
    }

    @Test
    void recusaFaseSemPontoDePartida() {
        assertThrows(IllegalArgumentException.class, () -> Fase.deTexto("####"));
    }

    @Test
    void carregaAPrimeiraFaseComAFaiscaNoChao() {
        Fase fase = Fase.carregar("/fases/fase1.txt");
        Faisca faisca = new Faisca(fase.inicioX(), fase.inicioY());
        assertTrue(faisca.noChao(fase.mapa()));
    }
}
