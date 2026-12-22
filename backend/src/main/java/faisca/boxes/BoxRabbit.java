package faisca.boxes;

import com.rabbitmq.client.Channel;
import com.rabbitmq.client.Connection;
import com.rabbitmq.client.ConnectionFactory;
import com.rabbitmq.client.MessageProperties;
import faisca.corrida.Box;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Set;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.ConcurrentHashMap;

/**
 * O lado da corrida: publica os pedidos e escuta as respostas. Os carros só
 * deixam o pedido em uma fila em memória, e uma thread fala com o RabbitMQ.
 */
public class BoxRabbit implements Box, AutoCloseable {
    private final BlockingQueue<String> aEnviar = new ArrayBlockingQueue<>(100);
    private final Set<String> esperando = ConcurrentHashMap.newKeySet();
    private final Set<String> prontos = ConcurrentHashMap.newKeySet();
    private final Thread envio = new Thread(this::enviar, "box-envio");
    private Connection conexao; // só a thread de envio cria
    private Channel canal;

    public BoxRabbit() {
        envio.setDaemon(true);
        envio.start();
    }

    @Override
    public void pedir(String pedido) {
        esperando.add(pedido);
        aEnviar.offer(pedido); // fila cheia: o carro sai pelo tempo limite
    }

    @Override
    public boolean pronto(String pedido) {
        if (!prontos.remove(pedido)) return false;
        esperando.remove(pedido);
        return true;
    }

    @Override
    public void desistir(String pedido) {
        esperando.remove(pedido);
        prontos.remove(pedido);
    }

    private void enviar() {
        while (!Thread.currentThread().isInterrupted()) {
            try {
                String pedido = aEnviar.take();
                if (!esperando.contains(pedido)) continue; // o carro já foi embora
                conectar();
                canal.basicPublish("", Filas.PEDIDOS, MessageProperties.PERSISTENT_TEXT_PLAIN,
                        pedido.getBytes(StandardCharsets.UTF_8));
            } catch (InterruptedException e) {
                return;
            } catch (Exception e) {
                System.err.println("box: pedido não enviado (" + e + ")");
            }
        }
    }

    private void conectar() throws Exception {
        if (conexao != null) return; // o cliente reconecta sozinho depois da primeira vez
        ConnectionFactory fabrica = new ConnectionFactory();
        fabrica.setHost(Filas.SERVIDOR);
        fabrica.setConnectionTimeout(2000);
        Connection nova = fabrica.newConnection();
        canal = nova.createChannel(); // canal de envio, só desta thread
        Filas.declarar(canal);
        Channel respostas = nova.createChannel(); // canal de leitura, separado
        respostas.basicConsume(Filas.PRONTOS, true, (tag, entrega) -> {
            String pedido = new String(entrega.getBody(), StandardCharsets.UTF_8);
            if (esperando.contains(pedido)) prontos.add(pedido); // resposta velha é ignorada
        }, tag -> { });
        conexao = nova;
    }

    @Override
    public void close() {
        envio.interrupt();
        try {
            if (conexao != null) conexao.close();
        } catch (IOException e) {
            System.err.println("box: " + e.getMessage());
        }
    }
}
