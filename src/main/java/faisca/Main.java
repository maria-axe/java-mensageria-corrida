package faisca;

import faisca.campeonato.SistemaComFila;
import faisca.tela.Janela;
import javax.swing.SwingUtilities;

/** Ponto de entrada: monta as peças e abre o jogo. */
public class Main {
    public static void main(String[] args) {
        // O Swing exige que a tela seja criada na thread dele (a "thread da tela").
        SistemaComFila sistema = new SistemaComFila(2000);
        SwingUtilities.invokeLater(() -> new Janela(sistema).setVisible(true));
    }
}
