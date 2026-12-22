package faisca.simulador;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.Test;

class SimuladorTest {
    @Test
    void comPoucosCarrosNadaSePerde() throws InterruptedException {
        SistemaSimples sistema = new SistemaSimples(0, 2_000);
        var r = Simulador.rodar(sistema, 20, 300, 20);
        assertEquals(0, r.perdidos());
        assertEquals(r.enviados(), sistema.processados());
    }

    @Test
    void sistemaLentoPerdeEventosEContaCertoAsPerdas() throws InterruptedException {
        SistemaSimples sistema = new SistemaSimples(20, 30);
        var r = Simulador.rodar(sistema, 20, 400, 20);
        assertTrue(r.perdidos() > 0);
        assertEquals(r.enviados(), sistema.processados() + sistema.perdidos());
    }
}
