package faisca.corrida;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.Test;

class PistaTest {
    @Test
    void largadaEstaNoAsfaltoEOMeioDoNadaNao() {
        assertTrue(Pista.noAsfalto(Pista.largada().x(), Pista.largada().y()));
        assertFalse(Pista.noAsfalto(2000, 1500));
    }

    @Test
    void trechosDiferentesNaoSeEncostam() {
        double total = Pista.comprimento();
        for (double a = 0; a < total; a += 20) {
            for (double b = a + 450; b < total; b += 20) {
                if (total - (b - a) < 450) continue; // vizinhos pela emenda
                Pista.Ponto p = Pista.pontoEm(a), q = Pista.pontoEm(b);
                assertTrue(Math.hypot(p.x() - q.x(), p.y() - q.y()) > Pista.LARGURA_ASFALTO,
                        "cruzamento entre " + a + " e " + b);
            }
        }
    }
}
