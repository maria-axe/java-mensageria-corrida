package faisca.simulador;

import faisca.eventos.Evento;
import faisca.eventos.Publicador;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.LongAccumulator;
import java.util.concurrent.atomic.LongAdder;
import java.util.concurrent.locks.ReentrantLock;

/**
 * Versão sem filas, de propósito: atende um evento por vez, e quem enviou fica
 * esperando.
 */
public class SistemaSimples implements Publicador {
    private final ReentrantLock cadeado = new ReentrantLock(true); // por ordem de chegada
    private final Map<Integer, Evento> ultimoDeCadaCarro = new HashMap<>(); // protegido pelo cadeado
    private final LongAdder processados = new LongAdder();
    private final LongAdder perdidos = new LongAdder();
    private final LongAccumulator idadeMaxima = new LongAccumulator(Math::max, 0);
    private final long gravacaoMs;
    private final long pacienciaMs;

    public SistemaSimples(long gravacaoMs, long pacienciaMs) {
        this.gravacaoMs = gravacaoMs;
        this.pacienciaMs = pacienciaMs;
    }

    @Override
    public boolean publicar(Evento evento) {
        try {
            if (!cadeado.tryLock(pacienciaMs, TimeUnit.MILLISECONDS)) {
                perdidos.increment(); // cansou de esperar
                return false;
            }
            try {
                ultimoDeCadaCarro.put(evento.carro(), evento);
                Thread.sleep(gravacaoMs); // faz de conta que grava no disco
                processados.increment();
                idadeMaxima.accumulate(System.currentTimeMillis() - evento.instante());
                return true;
            } finally {
                cadeado.unlock();
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return false;
        }
    }

    public long processados() { return processados.sum(); }
    public long perdidos() { return perdidos.sum(); }
    /** Quanto tempo o evento mais atrasado levou do envio até ser gravado. */
    public long idadeMaximaMs() { return idadeMaxima.get(); }
}
