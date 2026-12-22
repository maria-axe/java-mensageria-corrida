package faisca.boxes;

import static org.junit.jupiter.api.Assertions.assertEquals;

import faisca.boxes.Mecanicos.Decisao;
import org.junit.jupiter.api.Test;

class BoxTest {
    @Test
    void falhaEhTentadaUmaVezAntesDaFilaDeMortas() {
        assertEquals(Decisao.PRONTO, Mecanicos.decidir(false, false));
        assertEquals(Decisao.TENTAR_DE_NOVO, Mecanicos.decidir(true, false));
        assertEquals(Decisao.DESISTIR, Mecanicos.decidir(true, true));
    }
}
