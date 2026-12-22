package faisca.corrida;

import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;

/** Um carro na prova. Só uma thread o move; as outras leem a foto. */
final class Competidor {
    private final int numero;
    private final Carro carro;
    private final AtomicReference<Foto> foto = new AtomicReference<>();
    private int chegada;
    private static final double PNEU_GASTO = 0.55;
    private int voltasVistas, pedidos;
    private boolean querBox, noBox;
    private String pedido;
    private long desisteEm;

    Competidor(int numero, Carro carro) {
        this.numero = numero;
        this.carro = carro;
        publicar();
    }

    int numero() {
        return numero;
    }

    Foto foto() {
        return foto.get();
    }

    /** Parado no box? Sai quando o mecânico responde ou quando cansa de esperar. */
    boolean esperandoBox(Box box) {
        if (!noBox) return false;
        if (box.pronto(pedido)) {
            carro.trocarPneus();
            noBox = false;
        } else if (System.currentTimeMillis() >= desisteEm) {
            box.desistir(pedido);
            noBox = false; // sai com o pneu velho
        }
        publicar();
        return noBox;
    }

    /** Ao completar uma volta, para no box se quiser. */
    void depoisDeAndar(Box box, String prova, int totalDeVoltas, boolean pediu, long esperaMs) {
        boolean robo = numero != 0;
        querBox |= pediu || (robo && carro.desgaste() > PNEU_GASTO);
        if (carro.voltas() > voltasVistas) {
            voltasVistas = carro.voltas();
            if (querBox && voltasVistas < totalDeVoltas) {
                pedido = prova + ";" + numero + ";" + ++pedidos;
                desisteEm = System.currentTimeMillis() + esperaMs;
                querBox = false;
                noBox = true;
                carro.parar();
                box.pedir(pedido);
            }
        }
        publicar();
    }

    /** Chamado pela dona do carro, com a foto de cada um dos outros. */
    void colidir(Foto outro) {
        if (outro.numero() != numero && !outro.noBox()) { // quem está no box não atrapalha
            carro.colidir(outro.x(), outro.y(), outro.angulo() + outro.deslize(), outro.velocidade());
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
                carro.voltas(), carro.percorrido(), chegada, carro.desgaste(), noBox, querBox,
                carro.deslize(), carro.derrapando(), carro.nitro(), carro.nitroLigado(), carro.impacto()));
    }
}
