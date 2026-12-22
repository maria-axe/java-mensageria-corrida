package faisca.jogo;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.Test;

class PartidaTest {
    private static final Comandos PARADO = new Comandos(false, false, false);
    private static final Comandos DIREITA = new Comandos(false, true, false);

    private static Partida partida(String texto) {
        return new Partida(Fase.deTexto(texto));
    }

    @Test
    void espinhoLevaDeVoltaAoInicio() {
        Partida p = partida("P ^  \n#####");
        double inicio = p.faisca().x();
        boolean voltou = false;
        for (int i = 0; i < 30; i++) {
            double antes = p.faisca().x();
            p.atualizar(DIREITA);
            voltou |= antes > inicio && p.faisca().x() == inicio;
        }
        assertTrue(voltou);
    }

    @Test
    void pisaoDerrotaOBesouro() {
        Partida p = partida("P\n \n \nB\n#");
        for (int i = 0; i < 25; i++) p.atualizar(PARADO);
        assertTrue(p.besouros().isEmpty());
    }

    @Test
    void plataformaCarregaAFaisca() {
        Partida p = partida("     P\n     M          ");
        double inicio = p.faisca().x();
        for (int i = 0; i < 50; i++) p.atualizar(PARADO);
        assertEquals(inicio + 50, p.faisca().x(), 2.0);
        assertEquals(Mapa.BLOCO, p.faisca().y() + Faisca.ALTURA, 0.01);
    }
}
