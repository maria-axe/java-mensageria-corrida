package faisca.corrida;

import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;

/** Um carro na prova. Só uma thread o move; as outras leem a foto. */
final class Competidor {
    private final int numero;
    private final Carro carro;
    private final AtomicReference<Foto> foto = new AtomicReference<>();
    private int chegada;

    Competidor(int numero, Carro carro) {
        this.numero = numero;
        this.carro = carro;
        publicar();
    }

    Foto foto() {
        return foto.get();
    }

    /** Chamado pela dona do carro, com a foto de cada um dos outros. */
    void colidir(Foto outro) {
        if (outro.numero() != numero) {
            carro.colidir(outro.x(), outro.y(), outro.velocidade());
        }
    }

    /** Anda um passo. Devolve true se acabou de vencer a prova. */
    boolean andar(Comandos comandos, int totalDeVoltas, AtomicInteger chegadas) {
        carro.atualizar(comandos);
        boolean venceu = false;
        if (chegada == 0 && carro.voltas() >= totalDeVoltas) {
            chegada = chegadas.incrementAndGet();
            venceu = chegada == 1;
        }
        publicar(); // primeiro publica a foto, só depois avisa que venceu
        return venceu;
    }

    private void publicar() {
        foto.set(new Foto(numero, carro.x(), carro.y(), carro.angulo(), carro.velocidade(),
                carro.voltas(), carro.percorrido(), chegada));
    }
}
