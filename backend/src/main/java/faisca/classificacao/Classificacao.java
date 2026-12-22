package faisca.classificacao;

import faisca.eventos.Evento;
import faisca.mensageria.Retornos;
import faisca.mensageria.Topicos;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.Properties;
import java.util.TreeMap;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.apache.kafka.clients.consumer.KafkaConsumer;
import org.apache.kafka.common.TopicPartition;
import org.apache.kafka.common.serialization.StringDeserializer;

/**
 * Programa consumidor. Não grava offsets de propósito: a cada início relê o tópico
 * desde o começo e reconstrói a classificação.
 * Argumento "uma-vez": lê o que já existe, mostra e termina.
 */
public class Classificacao {
    public static void main(String[] args) {
        boolean umaVez = args.length > 0 && args[0].equals("uma-vez");
        Properties p = new Properties();
        p.put("bootstrap.servers", Topicos.SERVIDOR);
        p.put("group.id", "classificacao");
        p.put("enable.auto.commit", "false");
        p.put("auto.offset.reset", "earliest");

        Tabela tabela = new Tabela();
        Map<Integer, Long> porParticao = new TreeMap<>();
        try (var consumidor = new KafkaConsumer<>(p, new StringDeserializer(), new StringDeserializer());
             var retornos = new Retornos()) {
            // lê todas as partições, sempre do começo
            List<TopicPartition> particoes = consumidor.partitionsFor(Topicos.TELEMETRIA).stream()
                    .map(i -> new TopicPartition(i.topic(), i.partition())).toList();
            consumidor.assign(particoes);
            consumidor.seekToBeginning(particoes);
            Map<TopicPartition, Long> fim = consumidor.endOffsets(particoes);

            long proximaImpressao = 0;
            while (true) {
                for (ConsumerRecord<String, String> r : consumidor.poll(Duration.ofMillis(500))) {
                    if (umaVez && r.offset() >= fim.get(new TopicPartition(r.topic(), r.partition()))) {
                        continue;
                    }
                    tabela.aplicar(Evento.deTexto(r.value()));
                    retornos.avisarSeMarcado("Classificação", r);
                    porParticao.merge(r.partition(), 1L, Long::sum);
                }
                boolean acabou = umaVez
                        && particoes.stream().allMatch(t -> consumidor.position(t) >= fim.get(t));
                if (acabou || (!umaVez && System.currentTimeMillis() >= proximaImpressao)) {
                    mostrar(tabela, porParticao);
                    proximaImpressao = System.currentTimeMillis() + 2000;
                }
                if (acabou) return;
            }
        }
    }

    private static void mostrar(Tabela tabela, Map<Integer, Long> porParticao) {
        String prova = tabela.provaMaisRecente();
        System.out.println("\nEventos lidos por partição: " + porParticao);
        if (prova == null) {
            System.out.println("Nenhum evento ainda.");
            return;
        }
        System.out.println("Prova " + prova);
        List<Evento> colocacao = tabela.colocacao(prova);
        for (int i = 0; i < Math.min(11, colocacao.size()); i++) {
            Evento e = colocacao.get(i);
            String nome = e.carro() == 0 ? "Você" : "Carro " + e.carro();
            System.out.printf("%2dº %-10s volta %d  percorrido %.0f%n",
                    i + 1, nome, e.volta(), e.percorrido());
        }
    }
}
