package faisca.corrida;

import faisca.eventos.Evento;
import faisca.eventos.Publicador;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;

/** Uma prova: o seu carro e os robôs, cada robô em sua própria thread. */
public class Corrida implements AutoCloseable {
    public static final int VOLTAS = 3;
    private static final int PASSO_MS = 16;
    private static final int PASSOS_POR_TELEMETRIA = 6; // cerca de 10 por segundo

    private volatile long largada;
    private volatile boolean pausada;     // escrita pela thread do WebSocket, lida por todos
    private long pausouEm;
    private final String prova = java.util.UUID.randomUUID().toString().substring(0, 8);
    private final int voltas;
    private volatile boolean encerrada;   // escrita por quem vence, lida por todos
    private volatile List<Foto> resultado; // classificação congelada no fim
    private volatile Publicador publicador = evento -> true; // por padrão, ninguém ouve
    private int passosDoJogador;
    private static final long ESPERA_NO_BOX_MS = 10_000;
    private volatile Box box; // sem box, ninguém para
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
            double velocidade = Robo.ritmo(i);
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
        int passos = 0;
        try {
            while (!Thread.currentThread().isInterrupted()) {
                if (andando()) {
                    Box atual = box;
                    if (atual == null || !robo.esperandoBox(atual)) {
                        bater(robo);
                        if (robo.andar(Robo.decidir(robo.foto(), velocidade * elastico(robo), faixa), voltas, chegadas)) {
                            encerrada = true;
                        }
                        if (atual != null) {
                            robo.depoisDeAndar(atual, prova, voltas, false, ESPERA_NO_BOX_MS);
                        }
                    }
                    if (++passos % PASSOS_POR_TELEMETRIA == 0) enviarTelemetria(robo);
                }
                Thread.sleep(PASSO_MS);
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }

    // Quem está longe à sua frente alivia, quem ficou para trás aperta: a disputa
    // continua. É um truque comum em jogos de corrida.
    private double elastico(Competidor robo) {
        double vantagem = robo.foto().percorrido() - jogador.foto().percorrido();
        return 1 - Math.max(-0.15, Math.min(0.12, vantagem / 6_000));
    }

    public void usarBox(Box box) {
        this.box = box;
    }

    /** Liga a corrida a quem vai receber a telemetria dos carros. */
    public void aoPublicar(Publicador destino) {
        this.publicador = destino;
    }

    private void enviarTelemetria(Competidor carro) {
        Foto f = carro.foto();
        publicador.publicar(new Evento(Evento.Tipo.TELEMETRIA, prova, carro.numero(),
                f.x(), f.y(), f.velocidade(), f.voltas(), f.percorrido(), System.currentTimeMillis()));
    }

    // A lista não muda depois da largada; as fotos são lidas sem cadeado.
    private void bater(Competidor carro) {
        for (Competidor outro : competidores) carro.colidir(outro.foto());
    }

    /** Chamado sempre pela mesma thread (o relógio do servidor). */
    public void moverJogador(Comandos comandos) {
        if (andando()) {
            Box atual = box;
            if (atual == null || !jogador.esperandoBox(atual)) {
                bater(jogador);
                if (jogador.andar(comandos, voltas, chegadas)) encerrada = true;
                if (atual != null) {
                    jogador.depoisDeAndar(atual, prova, voltas, comandos.box(), ESPERA_NO_BOX_MS);
                }
            }
            if (++passosDoJogador % PASSOS_POR_TELEMETRIA == 0) enviarTelemetria(jogador);
        }
    }

    private boolean andando() {
        return !pausada && !encerrada && segundosParaLargar() == 0;
    }

    /** Congela todos os carros. As threads continuam vivas, só param de andar. */
    public synchronized void pausar() {
        if (pausada) return;
        pausouEm = System.currentTimeMillis();
        pausada = true;
    }

    /** Volta de onde parou. O tempo parado não conta para a largada. */
    public synchronized void continuar() {
        if (!pausada) return;
        if (largada > pausouEm) largada += System.currentTimeMillis() - pausouEm;
        pausada = false;
    }

    public boolean pausada() {
        return pausada;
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
