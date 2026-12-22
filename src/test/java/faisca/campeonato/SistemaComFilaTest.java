package faisca.campeonato;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTimeout;
import static org.junit.jupiter.api.Assertions.assertTrue;

import faisca.eventos.Evento;
import faisca.mensageria.FilaDeEnvio;
import java.time.Duration;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;

class SistemaComFilaTest {
    private static final Evento FASE =
            new Evento(Evento.Tipo.FASE_CONCLUIDA, "ana", 1, 10, 0);

    @Test
    void publicarNaoEsperaATarefaLenta() {
        try (SistemaComFila sistema = new SistemaComFila(5_000)) {
            assertTimeout(Duration.ofMillis(500), () -> {
                for (int i = 0; i < 20; i++) sistema.publicar(FASE);
            });
        }
    }

    @Test
    void filaCheiaRecusaSemTravar() throws InterruptedException {
        CountDownLatch ocupado = new CountDownLatch(1);
        CountDownLatch liberar = new CountDownLatch(1);
        try (FilaDeEnvio fila = new FilaDeEnvio(1, 1, e -> {
            ocupado.countDown();
            try {
                liberar.await();
            } catch (InterruptedException x) {
                Thread.currentThread().interrupt();
            }
            return true;
        })) {
            assertTrue(fila.publicar(FASE));              // a thread pega este
            assertTrue(ocupado.await(2, TimeUnit.SECONDS));
            assertTrue(fila.publicar(FASE));              // ocupa a única vaga
            assertFalse(fila.publicar(FASE));             // não cabe
            liberar.countDown();
        }
    }

    @Test
    void quatroFerreirosTrabalhamAoMesmoTempo() throws InterruptedException {
        try (SistemaComFila sistema = new SistemaComFila(300)) {
            for (int i = 0; i < 4; i++) sistema.publicar(FASE);
            Thread.sleep(800); // um por vez levaria 1200 ms
            assertEquals(4, sistema.forjadas());
            assertEquals(40, sistema.pontosDe("ana"));
        }
    }
}
