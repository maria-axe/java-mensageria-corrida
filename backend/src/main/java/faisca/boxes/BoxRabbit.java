package faisca.boxes;

import com.rabbitmq.client.Channel;
import com.rabbitmq.client.Connection;
import com.rabbitmq.client.ConnectionFactory;
import com.rabbitmq.client.MessageProperties;
import faisca.bastidores.Bastidores;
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

    private final Bastidores bastidores;

    public BoxRabbit(Bastidores bastidores) {
        this.bastidores = bastidores;
        envio.setDaemon(true);
        envio.start();
    }

    @Override
    public void pedir(String pedido) {
        esperando.add(pedido);
        anotar(pedido, "Carro parou e pediu pit stop",
                "O pedido vai para uma fila na memória. A tela não espera a rede.");
        aEnviar.offer(pedido); // fila cheia: o carro sai pelo tempo limite
    }

    @Override
    public boolean pronto(String pedido) {
        if (!prontos.remove(pedido)) return false;
        esperando.remove(pedido);
        anotar(pedido, "Carro liberado", "A resposta chegou e o carro volta com pneu novo.");
        return true;
    }

    @Override
    public void desistir(String pedido) {
        anotar(pedido, "Carro cansou de esperar",
                "Sem resposta no prazo, ele sai com o pneu velho.");
        esperando.remove(pedido);
        prontos.remove(pedido);
    }

    // o pedido é "prova;carro;número"
    private void anotar(String pedido, String titulo, String explicacao) {
        String[] v = pedido.split(";");
        String carro = v.length > 1 ? (v[1].equals("0") ? "seu carro" : "robô " + v[1]) : pedido;
        bastidores.anotar("RabbitMQ", "Pit stop do " + carro, titulo, explicacao);
    }

    private void enviar() {
        while (!Thread.currentThread().isInterrupted()) {
            try {
                String pedido = aEnviar.take();
                if (!esperando.contains(pedido)) continue; // o carro já foi embora
                conectar();
                canal.basicPublish("", Filas.PEDIDOS, MessageProperties.PERSISTENT_TEXT_PLAIN,
                        pedido.getBytes(StandardCharsets.UTF_8));
                anotar(pedido, "RabbitMQ recebeu o pedido",
                        "Espera na fila corrida.boxes até um mecânico ficar livre.");
            } catch (InterruptedException e) {
                return;
            } catch (Exception e) {
                System.err.println("box: pedido não enviado (" + e + ")");
                bastidores.anotar("RabbitMQ", "Pit stop", "Pedido não enviado",
                        "O RabbitMQ está fora do ar.");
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
            // aviso do mecânico: TIPO;nome;pedido
            String[] v = new String(entrega.getBody(), StandardCharsets.UTF_8).split(";", 3);
            if (v.length < 3 || !esperando.contains(v[2])) return; // aviso velho é ignorado
            switch (v[0]) {
                case "PEGOU" -> anotar(v[2], v[1] + " pegou o pedido",
                        "Cada pedido vai para um só mecânico, que pega um por vez.");
                case "FALHOU" -> anotar(v[2], v[1] + " falhou: volta para a fila",
                        "Nack com reentrega: o pedido não se perde.");
                case "MORTA" -> anotar(v[2], v[1] + " falhou de novo",
                        "O pedido foi para a fila de mortas, para análise.");
                case "PRONTO" -> {
                    anotar(v[2], v[1] + " terminou",
                            "Respondeu e deu o ack: o pedido sai da fila.");
                    prontos.add(v[2]);
                }
                default -> { }
            }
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
