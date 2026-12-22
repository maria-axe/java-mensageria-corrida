package faisca.boxes;

import com.rabbitmq.client.Channel;
import com.rabbitmq.client.Connection;
import com.rabbitmq.client.ConnectionFactory;
import com.rabbitmq.client.DeliverCallback;
import com.rabbitmq.client.MessageProperties;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ThreadLocalRandom;

/**
 * Programa consumidor: os mecânicos dividem a mesma fila.
 * Argumentos opcionais: quantos mecânicos (3) e chance de falha em % (20).
 */
public class Mecanicos {
    public enum Decisao { PRONTO, TENTAR_DE_NOVO, DESISTIR }

    private static final int TROCA_MS = 3000;

    static Decisao decidir(boolean falhou, boolean jaTentado) {
        if (!falhou) return Decisao.PRONTO;
        return jaTentado ? Decisao.DESISTIR : Decisao.TENTAR_DE_NOVO;
    }

    public static void main(String[] args) throws Exception {
        int quantos = args.length > 0 ? Integer.parseInt(args[0]) : 3;
        int chance = args.length > 1 ? Integer.parseInt(args[1]) : 20;
        ConnectionFactory fabrica = new ConnectionFactory();
        fabrica.setHost(Filas.SERVIDOR);
        Connection conexao = fabrica.newConnection();
        for (int i = 1; i <= quantos; i++) {
            contratar(conexao, "mecânico " + i, chance);
        }
        System.out.println(quantos + " mecânicos no box. (Ctrl+C para sair)");
    }

    private static void avisar(Channel canal, String tipo, String nome, String pedido)
            throws java.io.IOException {
        canal.basicPublish("", Filas.PRONTOS, MessageProperties.PERSISTENT_TEXT_PLAIN,
                String.join(";", tipo, nome, pedido).getBytes(StandardCharsets.UTF_8));
    }

    private static void contratar(Connection conexao, String nome, int chance) throws Exception {
        Channel canal = conexao.createChannel(); // um canal por mecânico
        Filas.declarar(canal);
        canal.basicQos(1); // só recebe outro pedido depois de confirmar o atual

        DeliverCallback atender = (tag, entrega) -> {
            long id = entrega.getEnvelope().getDeliveryTag();
            String pedido = new String(entrega.getBody(), StandardCharsets.UTF_8);
            System.out.println(nome + ": trocando pneus " + pedido);
            avisar(canal, "PEGOU", nome, pedido);
            try {
                Thread.sleep(TROCA_MS);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                return; // sem ack: o RabbitMQ entrega a outro
            }
            boolean falhou = ThreadLocalRandom.current().nextInt(100) < chance;
            switch (decidir(falhou, entrega.getEnvelope().isRedeliver())) {
                case PRONTO -> {
                    avisar(canal, "PRONTO", nome, pedido);
                    canal.basicAck(id, false); // confirma só depois de responder
                    System.out.println(nome + ": pronto " + pedido);
                }
                case TENTAR_DE_NOVO -> {
                    System.out.println(nome + ": a porca emperrou, volta para a fila " + pedido);
                    avisar(canal, "FALHOU", nome, pedido);
                    canal.basicNack(id, false, true);
                }
                case DESISTIR -> {
                    System.out.println(nome + ": falhou de novo, fila de mortas " + pedido);
                    avisar(canal, "MORTA", nome, pedido);
                    canal.basicNack(id, false, false);
                }
            }
        };
        canal.basicConsume(Filas.PEDIDOS, false, atender, tag -> { });
    }
}
