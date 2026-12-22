package faisca.campeonato;

import faisca.eventos.Evento;
import faisca.eventos.Publicador;
import faisca.mensageria.FilaDeEnvio;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.LongAdder;

/** Ainda sem ferramentas externas, mas com filas em memória e várias threads. */
public class SistemaComFila implements Publicador, AutoCloseable {
    private final Map<String, Integer> ranking = new ConcurrentHashMap<>();
    private final LongAdder forjadas = new LongAdder();
    private final LongAdder recusadas = new LongAdder();
    private final long milissegundosPorMedalha;
    private final FilaDeEnvio medalhas;
    private final FilaDeEnvio eventos;

    public SistemaComFila(long milissegundosPorMedalha) {
        this.milissegundosPorMedalha = milissegundosPorMedalha;
        this.medalhas = new FilaDeEnvio(1000, 4, this::forjar);   // 4 ferreiros
        this.eventos = new FilaDeEnvio(1000, 1, this::processar);
    }

    @Override
    public boolean publicar(Evento evento) {
        return eventos.publicar(evento);
    }

    private boolean processar(Evento evento) {
        ranking.merge(evento.jogador(), evento.pontos(), Integer::sum);
        if (evento.tipo() == Evento.Tipo.FASE_CONCLUIDA && !medalhas.publicar(evento)) {
            recusadas.increment();
        }
        return true;
    }

    private boolean forjar(Evento evento) {
        try {
            Thread.sleep(milissegundosPorMedalha);
            forjadas.increment();
            return true;
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return false;
        }
    }

    public int pontosDe(String jogador) { return ranking.getOrDefault(jogador, 0); }
    public long forjadas() { return forjadas.sum(); }
    public long recusadas() { return recusadas.sum(); }
    public int medalhasPendentes() { return medalhas.pendentes(); }

    @Override
    public void close() {
        eventos.close();
        medalhas.close();
    }
}
