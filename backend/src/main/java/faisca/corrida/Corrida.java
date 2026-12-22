package faisca.corrida;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;

/** Uma prova: o seu carro e os robôs, cada robô em sua própria thread. */
public class Corrida implements AutoCloseable {
    public static final int VOLTAS = 3;
    private static final int PASSO_MS = 16;

    private final long largada;
    private final int voltas;
    private volatile boolean encerrada;   // escrita por quem vence, lida por todos
    private volatile List<Foto> resultado; // classificação congelada no fim
    private final AtomicInteger chegadas = new AtomicInteger();
    private final Competidor jogador;
    private final List<Competidor> competidores = new ArrayList<>();
    private final List<Thread> threads = new ArrayList<>();

    public Corrida(int robos, long contagemMs) {
        this(robos, contagemMs, VOLTAS);
    }

    Corrida(int robos, long contagemMs, int voltas) {
        this.voltas = voltas;
        largada = System.currentTimeMillis() + contagemMs;
        for (int i = 0; i < robos; i++) {
            // grid em duas colunas, à frente do jogador
            Carro carro = new Carro(30 + (i / 2) * 60, i % 2 == 0 ? -35 : 35);
            Competidor robo = new Competidor(i + 1, carro);
            double velocidade = 4.0 + (i % 5) * 0.3;
            double faixa = (i % 3 - 1) * 35;
            Thread thread = new Thread(() -> pilotar(robo, velocidade, faixa), "robo-" + (i + 1));
            thread.setDaemon(true);
            competidores.add(robo);
            threads.add(thread);
        }
        jogador = new Competidor(0, new Carro(30 + ((robos + 1) / 2) * 60, 0));
        competidores.add(jogador);
        threads.forEach(Thread::start);
    }

    private void pilotar(Competidor robo, double velocidade, double faixa) {
        try {
            while (!Thread.currentThread().isInterrupted()) {
                if (segundosParaLargar() == 0 && !encerrada) {
                    bater(robo);
                    if (robo.andar(Robo.decidir(robo.foto(), velocidade, faixa), voltas, chegadas)) {
                        encerrada = true;
                    }
                }
                Thread.sleep(PASSO_MS);
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }

    // A lista não muda depois da largada; as fotos são lidas sem cadeado.
    private void bater(Competidor carro) {
        for (Competidor outro : competidores) carro.colidir(outro.foto());
    }

    /** Chamado sempre pela mesma thread (o relógio do servidor). */
    public void moverJogador(Comandos comandos) {
        if (segundosParaLargar() == 0 && !encerrada) {
            bater(jogador);
            if (jogador.andar(comandos, voltas, chegadas)) encerrada = true;
        }
    }

    /** O primeiro já cruzou a chegada? Então ninguém mais anda. */
    public boolean encerrada() {
        return encerrada;
    }

    public int segundosParaLargar() {
        return (int) Math.max(0, (largada - System.currentTimeMillis() + 999) / 1000);
    }

    /** Fotos de todos, do primeiro ao último colocado. */
    public List<Foto> classificacao() {
        if (resultado != null) return resultado;
        boolean fim = encerrada; // lido antes das fotos, para a do vencedor já estar lá
        // Primeiro copia, depois ordena: os carros continuam andando enquanto isso.
        List<Foto> fotos = new ArrayList<>(competidores.stream().map(Competidor::foto).toList());
        fotos.sort(Comparator
                .comparingInt((Foto f) -> f.chegada() == 0 ? Integer.MAX_VALUE : f.chegada())
                .thenComparing(Foto::percorrido, Comparator.reverseOrder()));
        if (fim) resultado = List.copyOf(fotos);
        return fotos;
    }

    @Override
    public void close() {
        threads.forEach(Thread::interrupt);
    }
}
