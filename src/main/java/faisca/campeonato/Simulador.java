package faisca.campeonato;

import faisca.eventos.Evento;
import faisca.eventos.Publicador;
import java.util.ArrayList;
import java.util.List;
import java.util.Random;
import java.util.concurrent.atomic.LongAccumulator;
import java.util.concurrent.atomic.LongAdder;

/** Cria jogadores de mentira e mede como o sistema aguenta. */
public class Simulador {

    public record Resultado(long enviados, long perdidos, long esperaMediaMs, long esperaMaximaMs) { }

    /** Cada jogador é uma thread que envia um evento por intervalo. */
    public static Resultado rodar(Publicador sistema, int jogadores, long duracaoMs, long intervaloMs)
            throws InterruptedException {
        LongAdder enviados = new LongAdder();
        LongAdder perdidos = new LongAdder();
        LongAdder esperaTotal = new LongAdder();
        LongAccumulator esperaMaxima = new LongAccumulator(Math::max, 0);
        long fim = System.currentTimeMillis() + duracaoMs;

        List<Thread> threads = new ArrayList<>();
        for (int i = 0; i < jogadores; i++) {
            String nome = "robo-" + i;
            Random sorte = new Random(i); // mesma semente, mesmos sorteios
            Thread thread = new Thread(() -> {
                try {
                    Thread.sleep(sorte.nextLong(intervaloMs)); // não começam todos juntos
                    while (System.currentTimeMillis() < fim) {
                        // 2 em cada 100 eventos são fim de fase
                        Evento.Tipo tipo = sorte.nextInt(100) < 2
                                ? Evento.Tipo.FASE_CONCLUIDA : Evento.Tipo.ENGRENAGEM;
                        long inicio = System.nanoTime();
                        boolean chegou = sistema.publicar(
                                new Evento(tipo, nome, 1, 10, System.currentTimeMillis()));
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
        for (Thread thread : threads) thread.join(); // espera todos terminarem

        long total = enviados.sum();
        return new Resultado(total, perdidos.sum(),
                total == 0 ? 0 : esperaTotal.sum() / total, esperaMaxima.get());
    }

    /** Argumento "simples" mede a versão antiga; sem argumento, a versão com fila. */
    public static void main(String[] args) throws InterruptedException {
        boolean simples = args.length > 0 && args[0].equals("simples");
        System.out.println("jogadores | enviados | perdidos | espera média | espera máxima"
                + (simples ? "" : " | medalhas: forjadas / na fila / recusadas"));
        for (int jogadores : new int[] {10, 100, 500, 1000, 5000}) {
            SistemaComFila comFila = simples ? null : new SistemaComFila(100);
            Publicador sistema = simples ? new SistemaSimples(100, 500) : comFila;
            Resultado r = rodar(sistema, jogadores, 10_000, 1_000);
            System.out.printf("%9d | %8d | %8d | %9d ms | %10d ms", jogadores,
                    r.enviados(), r.perdidos(), r.esperaMediaMs(), r.esperaMaximaMs());
            if (comFila != null) {
                System.out.printf(" | %d / %d / %d", comFila.forjadas(),
                        comFila.medalhasPendentes(), comFila.recusadas());
                comFila.close();
            }
            System.out.println();
        }
    }
}
