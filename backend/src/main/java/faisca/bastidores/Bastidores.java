package faisca.bastidores;

import faisca.eventos.Evento;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

/**
 * Anota por onde as mensagens passam, para mostrar na tela. Várias threads
 * escrevem aqui, por isso os métodos são "synchronized": um de cada vez.
 */
public class Bastidores {
    public record Passo(long numero, long hora, String ferramenta, String assunto,
                        String titulo, String explicacao) { }

    private static final int LIMITE = 200;
    private static final long INTERVALO_DA_AMOSTRA_MS = 3000;

    private final Deque<Passo> passos = new ArrayDeque<>();
    private final Set<String> marcados = new LinkedHashSet<>();
    private long numero;
    private long ultimaAmostra;

    public synchronized void anotar(String ferramenta, String assunto, String titulo, String explicacao) {
        passos.addLast(new Passo(++numero, System.currentTimeMillis(), ferramenta, assunto,
                titulo, explicacao));
        if (passos.size() > LIMITE) passos.removeFirst();
    }

    public synchronized List<Passo> desde(long ultimoVisto) {
        return passos.stream().filter(p -> p.numero() > ultimoVisto).toList();
    }

    /** Telemetria é demais para mostrar toda: segue um evento seu de tempos em tempos. */
    public synchronized boolean escolher(Evento e) {
        if (e.carro() != 0 || e.instante() - ultimaAmostra < INTERVALO_DA_AMOSTRA_MS) return false;
        ultimaAmostra = e.instante();
        marcados.add(marca(e));
        if (marcados.size() > LIMITE) marcados.remove(marcados.iterator().next());
        return true;
    }

    public synchronized boolean marcado(String marca) {
        return marcados.contains(marca);
    }

    public static String marca(Evento e) {
        return e.prova() + "@" + e.instante();
    }
}
