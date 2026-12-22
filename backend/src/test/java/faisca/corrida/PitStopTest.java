package faisca.corrida;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;

class PitStopTest {
    private static final class BoxDeMentira implements Box {
        String pedido;
        boolean pronto;
        @Override public void pedir(String p) { pedido = p; }
        @Override public boolean pronto(String p) { return pronto; }
    }

    private static Competidor ateOBox(BoxDeMentira box, long esperaMs) {
        Competidor c = new Competidor(1, new Carro(30, 0));
        AtomicInteger chegadas = new AtomicInteger();
        for (int i = 0; i < 5000 && box.pedido == null; i++) {
            c.andar(Robo.decidir(c.foto(), 4.5, 0), 3, chegadas);
            c.depoisDeAndar(box, "p", 3, false, esperaMs);
        }
        assertTrue(c.foto().noBox());
        return c;
    }

    @Test
    void esperaOMecanicoESaiComPneuNovo() {
        BoxDeMentira box = new BoxDeMentira();
        Competidor c = ateOBox(box, 60_000);
        assertTrue(c.esperandoBox(box));
        box.pronto = true;
        assertFalse(c.esperandoBox(box));
        assertEquals(0, c.foto().desgaste());
    }

    @Test
    void semRespostaSaiComOPneuVelho() {
        BoxDeMentira box = new BoxDeMentira();
        Competidor c = ateOBox(box, 0);
        assertFalse(c.esperandoBox(box));
        assertTrue(c.foto().desgaste() > 0.5);
    }
}
