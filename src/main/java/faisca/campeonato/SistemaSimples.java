package faisca.campeonato;

import faisca.eventos.Evento;
import faisca.eventos.Publicador;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.locks.ReentrantLock;

/**
 * Versão sem ferramentas, de propósito: faz tudo na hora, um pedido por vez,
 * e quem enviou fica esperando.
 */
public class SistemaSimples implements Publicador {
    private final ReentrantLock cadeado = new ReentrantLock(true); // fila por ordem de chegada
    private final Map<String, Integer> ranking = new HashMap<>();  // protegido pelo cadeado
    private final long milissegundosPorMedalha;
    private final long pacienciaMilissegundos;

    public SistemaSimples(long milissegundosPorMedalha, long pacienciaMilissegundos) {
        this.milissegundosPorMedalha = milissegundosPorMedalha;
        this.pacienciaMilissegundos = pacienciaMilissegundos;
    }

    @Override
    public boolean publicar(Evento evento) {
        try {
            if (!cadeado.tryLock(pacienciaMilissegundos, TimeUnit.MILLISECONDS)) {
                return false; // cansou de esperar: o evento se perdeu
            }
            try {
                ranking.merge(evento.jogador(), evento.pontos(), Integer::sum);
                if (evento.tipo() == Evento.Tipo.FASE_CONCLUIDA) {
                    Thread.sleep(milissegundosPorMedalha); // forjar a medalha é lento
                }
                return true;
            } finally {
                cadeado.unlock();
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return false;
        }
    }

    public int pontosDe(String jogador) {
        cadeado.lock();
        try {
            return ranking.getOrDefault(jogador, 0);
        } finally {
            cadeado.unlock();
        }
    }
}
