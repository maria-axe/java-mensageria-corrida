package faisca.mensageria;

import faisca.eventos.Evento;
import faisca.eventos.Publicador;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.BlockingQueue;

/**
 * Produtor e consumidor: quem publica só deixa o evento na fila e segue em frente.
 * As threads da fila entregam cada evento ao destino.
 */
public class FilaDeEnvio implements Publicador, AutoCloseable {
    private final BlockingQueue<Evento> fila;
    private final Publicador destino;
    private final List<Thread> threads = new ArrayList<>();

    public FilaDeEnvio(int capacidade, int trabalhadores, Publicador destino) {
        this.fila = new ArrayBlockingQueue<>(capacidade);
        this.destino = destino;
        for (int i = 0; i < trabalhadores; i++) {
            Thread thread = new Thread(this::consumir);
            thread.setDaemon(true); // não impede o programa de fechar
            threads.add(thread);
            thread.start();
        }
    }

    /** Nunca espera: devolve false se a fila estiver cheia. */
    @Override
    public boolean publicar(Evento evento) {
        return fila.offer(evento);
    }

    public int pendentes() {
        return fila.size();
    }

    private void consumir() {
        while (!Thread.currentThread().isInterrupted()) {
            try {
                destino.publicar(fila.take()); // dorme até chegar um evento
            } catch (InterruptedException e) {
                return;
            } catch (RuntimeException e) {
                System.err.println("Falha ao entregar: " + e.getMessage()); // a thread continua
            }
        }
    }

    @Override
    public void close() {
        threads.forEach(Thread::interrupt);
    }
}
