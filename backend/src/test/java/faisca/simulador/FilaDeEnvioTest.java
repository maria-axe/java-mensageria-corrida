package faisca.simulador;

import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.junit.jupiter.api.Assertions.assertEquals;

import faisca.mensageria.FilaDeEnvio;
import org.junit.jupiter.api.Test;

class FilaDeEnvioTest {
    @Test
    void quemEnviaNaoEsperaEOExcedenteEContado() throws InterruptedException {
        SistemaSimples lento = new SistemaSimples(50, 500);
        try (FilaDeEnvio fila = new FilaDeEnvio(5, 1, lento)) {
            var r = Simulador.rodar(fila, 20, 300, 20);
            assertTrue(r.esperaMediaMs() < 10);
            assertTrue(r.perdidos() > 0);
            assertEquals(r.perdidos(), fila.descartados());
        }
    }
}
