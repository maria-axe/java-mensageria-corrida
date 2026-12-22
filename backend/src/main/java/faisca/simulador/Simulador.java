package faisca.simulador;

import faisca.eventos.Evento;
import faisca.eventos.Publicador;
import faisca.mensageria.FilaDeEnvio;
import faisca.mensageria.PublicadorKafka;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ThreadLocalRandom;
import java.util.concurrent.atomic.LongAccumulator;
import java.util.concurrent.atomic.LongAdder;

/** Cria carros de mentira que só enviam telemetria, e mede como o sistema aguenta. */
public class Simulador {

    public record Resultado(long enviados, long perdidos, long esperaMediaMs, long esperaMaximaMs) { }

    public static Resultado rodar(Publicador sistema, int carros, long duracaoMs, long intervaloMs)
            throws InterruptedException {
        LongAdder enviados = new LongAdder();
        LongAdder perdidos = new LongAdder();
        LongAdder esperaTotal = new LongAdder();
        LongAccumulator esperaMaxima = new LongAccumulator(Math::max, 0);
        long fim = System.currentTimeMillis() + duracaoMs;
        String prova = "sim-" + System.currentTimeMillis();

        List<Thread> threads = new ArrayList<>();
        for (int i = 1; i <= carros; i++) {
            int numero = i;
            Thread thread = new Thread(() -> {
                try {
                    // não começam todos no mesmo instante
                    Thread.sleep(ThreadLocalRandom.current().nextLong(intervaloMs));
                    double percorrido = 0;
                    while (System.currentTimeMillis() < fim) {
                        percorrido += 24 + numero % 7; // cada carro num ritmo
                        long inicio = System.nanoTime();
                        boolean chegou = sistema.publicar(new Evento(Evento.Tipo.TELEMETRIA,
                                prova, numero, 0, 0, 4, 0, percorrido, System.currentTimeMillis()));
                        long espera = (System.nanoTime() - inicio) / 1_000_000;
                        enviados.increment();
                        if (!chegou) perdidos.increment();
                        esperaTotal.add(espera);
                        esperaMaxima.accumulate(espera);
                        Thread.sleep(intervaloMs);
                    }
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                }
            });
            threads.add(thread);
            thread.start();
        }
        for (Thread thread : threads) thread.join();

        long total = enviados.sum();
        return new Resultado(total, perdidos.sum(),
                total == 0 ? 0 : esperaTotal.sum() / total, esperaMaxima.get());
    }

    /** Argumento: "simples" (sem fila), "kafka", ou nenhum (fila e sistema simples). */
    public static void main(String[] args) throws Exception {
        String modo = args.length == 0 ? "fila" : args[0];
        System.out.println("carros | enviados | perdidos | gravados | espera média");
        for (int carros : new int[] {10, 50, 100, 500, 1000, 5000}) {
            SistemaSimples simples = new SistemaSimples(1, 500);
            PublicadorKafka kafka = modo.equals("kafka") ? new PublicadorKafka() : null;
            Publicador destino = kafka != null ? kafka : simples;
            FilaDeEnvio fila = modo.equals("simples") ? null : new FilaDeEnvio(1000, 1, destino);
            Resultado r = rodar(fila != null ? fila : destino, carros, 10_000, 100);
            long gravados = kafka != null ? kafka.confirmados() : simples.processados();
            System.out.printf("%6d | %8d | %8d | %8d | %9d ms%n", carros,
                    r.enviados(), r.perdidos(), gravados, r.esperaMediaMs());
            if (fila != null) fila.close();
            if (kafka != null) kafka.close();
        }
    }
}
