package faisca.jogo;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.Test;

class RegrasTest {
    private static final Comandos DIREITA = new Comandos(false, true, false);

    private static void andar(Partida p, int passos) {
        for (int i = 0; i < passos; i++) p.atualizar(DIREITA);
    }

    @Test
    void coletaEngrenagemEGanhaPontos() {
        Partida p = new Partida(Fase.deTexto("P *  \n#####"));
        andar(p, 30);
        assertEquals(10, p.pontos());
        assertTrue(p.engrenagens().isEmpty());
    }

    @Test
    void portalDaUltimaFaseDaVitoria() {
        Fase fase = Fase.deTexto("P S  \n#####");
        Partida p = new Partida(fase, fase);
        andar(p, 30);
        assertEquals(2, p.numeroFase());
        andar(p, 30);
        assertEquals(Partida.Estado.VITORIA, p.estado());
    }

    @Test
    void tresQuedasEncerramAPartida() {
        Partida p = new Partida(Fase.deTexto("P    \n#    "));
        andar(p, 300);
        assertEquals(0, p.vidas());
        assertEquals(Partida.Estado.FIM_DE_JOGO, p.estado());
    }

    @Test
    void asDuasFasesTemSaidaEPersonagensNoChao() {
        for (String arquivo : new String[] {"/fases/fase1.txt", "/fases/fase2.txt"}) {
            Mapa mapa = Fase.carregar(arquivo).mapa();
            int saidas = 0;
            for (int l = 0; l < mapa.linhas(); l++) {
                for (int c = 0; c < mapa.colunas(); c++) {
                    char s = mapa.simbolo(c, l);
                    if (s == 'S') saidas++;
                    if ("PSB^".indexOf(s) >= 0) assertTrue(mapa.solido(c, l + 1), arquivo + " col " + c);
                }
            }
            assertEquals(1, saidas, arquivo);
        }
    }
}
