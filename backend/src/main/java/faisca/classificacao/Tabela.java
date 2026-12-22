package faisca.classificacao;

import faisca.eventos.Evento;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/** Monta a classificação a partir dos eventos. Não sabe que o Kafka existe. */
public class Tabela {
    private final Map<String, Map<Integer, Evento>> provas = new HashMap<>();
    private String provaMaisRecente;
    private long instanteMaisRecente;

    public void aplicar(Evento e) {
        // guarda o evento mais novo de cada carro, mesmo que chegue fora de ordem
        provas.computeIfAbsent(e.prova(), p -> new HashMap<>())
                .merge(e.carro(), e, (antigo, novo) -> novo.instante() >= antigo.instante() ? novo : antigo);
        if (e.instante() > instanteMaisRecente) {
            instanteMaisRecente = e.instante();
            provaMaisRecente = e.prova();
        }
    }

    public String provaMaisRecente() { return provaMaisRecente; }

    /** Do primeiro ao último, pela distância percorrida. */
    public List<Evento> colocacao(String prova) {
        return provas.getOrDefault(prova, Map.of()).values().stream()
                .sorted(Comparator.comparingDouble(Evento::percorrido).reversed()
                        .thenComparingInt(Evento::carro))
                .toList();
    }
}
