package faisca.web;

import faisca.bastidores.Bastidores;
import faisca.boxes.BoxRabbit;
import faisca.eventos.Evento;
import faisca.corrida.Comandos;
import faisca.corrida.Corrida;
import faisca.corrida.Foto;
import faisca.mensageria.FilaDeEnvio;
import faisca.mensageria.PublicadorKafka;
import jakarta.annotation.PreDestroy;
import java.io.IOException;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.handler.TextWebSocketHandler;
import tools.jackson.databind.json.JsonMapper;

/**
 * Cada navegador conectado ganha uma corrida. A thread do WebSocket recebe os
 * comandos, a do relógio move o seu carro e envia o estado, e cada robô tem a sua.
 */
@Component
public class CorridaSocket extends TextWebSocketHandler {

    /** Os carros vêm em ordem de classificação; o seu é o de número 0. */
    public record Estado(int contagem, int voltasDaProva, boolean encerrada,
                         List<Foto> carros) { }

    private static final class Piloto {
        final Corrida corrida = new Corrida(10, 3000);
        volatile Comandos comandos =                     // escrito por uma, lido por outra
                new Comandos(false, false, false, false);
    }

    private final Map<WebSocketSession, Piloto> pilotos = new ConcurrentHashMap<>();
    private final ScheduledExecutorService relogio = Executors.newSingleThreadScheduledExecutor();
    private final JsonMapper json;
    // um só produtor para todas as corridas, atrás de uma fila em memória
    private final Bastidores bastidores;
    private final BoxRabbit box;
    private final PublicadorKafka kafka;
    private final FilaDeEnvio fila;

    public CorridaSocket(JsonMapper json, Bastidores bastidores) {
        this.json = json;
        this.bastidores = bastidores;
        this.box = new BoxRabbit(bastidores);
        this.kafka = new PublicadorKafka(bastidores);
        this.fila = new FilaDeEnvio(1000, 1, kafka);
        relogio.scheduleAtFixedRate(this::passo, 0, 16, TimeUnit.MILLISECONDS);
    }

    private boolean enviarTelemetria(Evento evento) {
        // marca antes de enfileirar, para a marca existir quando a outra thread pegar
        if (bastidores.escolher(evento)) {
            bastidores.anotar("Fila", "Telemetria", "Seu carro avisou onde está",
                    "O aviso entra na fila em memória, e a corrida segue sem esperar.");
        }
        return fila.publicar(evento);
    }

    public PublicadorKafka kafka() {
        return kafka;
    }

    public FilaDeEnvio fila() {
        return fila;
    }

    @Override
    public void afterConnectionEstablished(WebSocketSession sessao) {
        Piloto piloto = new Piloto();
        piloto.corrida.aoPublicar(this::enviarTelemetria);
        piloto.corrida.usarBox(box);
        pilotos.put(sessao, piloto);
    }

    @Override
    protected void handleTextMessage(WebSocketSession sessao, TextMessage mensagem) {
        Piloto piloto = pilotos.get(sessao);
        if (piloto == null) return;
        switch (mensagem.getPayload()) {
            case "pausar" -> piloto.corrida.pausar();
            case "continuar" -> piloto.corrida.continuar();
            default -> piloto.comandos = json.readValue(mensagem.getPayload(), Comandos.class);
        }
    }

    @Override
    public void afterConnectionClosed(WebSocketSession sessao, CloseStatus status) {
        remover(sessao);
    }

    private void remover(WebSocketSession sessao) {
        Piloto piloto = pilotos.remove(sessao);
        if (piloto != null) piloto.corrida.close(); // encerra as threads dos robôs
    }

    private void passo() {
        pilotos.forEach((sessao, piloto) -> {
            try {
                Corrida corrida = piloto.corrida;
                if (corrida.pausada()) return; // nada mudou, nada a enviar
                corrida.moverJogador(piloto.comandos);
                boolean encerrada = corrida.encerrada(); // antes da classificação
                sessao.sendMessage(new TextMessage(json.writeValueAsString(new Estado(
                        corrida.segundosParaLargar(), Corrida.VOLTAS, encerrada,
                        corrida.classificacao()))));
            } catch (IOException | RuntimeException e) {
                remover(sessao); // um erro aqui não pode parar o relógio
            }
        });
    }

    @PreDestroy
    void desligar() {
        relogio.shutdownNow();
        fila.close();
        kafka.close();
        box.close();
        pilotos.values().forEach(p -> p.corrida.close());
    }
}
