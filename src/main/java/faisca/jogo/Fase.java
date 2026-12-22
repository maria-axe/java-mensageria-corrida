package faisca.jogo;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;

/** Uma fase lida de um texto: o mapa e o ponto de partida ('P'). */
public record Fase(Mapa mapa, int inicioX, int inicioY) {

    public static Fase carregar(String caminho) {
        try (InputStream entrada = Fase.class.getResourceAsStream(caminho)) {
            if (entrada == null) {
                throw new IllegalArgumentException("Fase não encontrada: " + caminho);
            }
            return deTexto(new String(entrada.readAllBytes(), StandardCharsets.UTF_8));
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    public static Fase deTexto(String texto) {
        String[] linhas = texto.split("\\R");
        for (int linha = 0; linha < linhas.length; linha++) {
            int coluna = linhas[linha].indexOf('P');
            if (coluna >= 0) {
                // alinha os pés da Faísca com a base do bloco marcado
                int y = (linha + 1) * Mapa.BLOCO - Faisca.ALTURA;
                return new Fase(new Mapa(linhas), coluna * Mapa.BLOCO, y);
            }
        }
        throw new IllegalArgumentException("A fase precisa de um ponto de partida 'P'");
    }
}
