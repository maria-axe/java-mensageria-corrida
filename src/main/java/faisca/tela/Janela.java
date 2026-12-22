package faisca.tela;

import faisca.eventos.Publicador;
import javax.swing.JFrame;

/** A janela do jogo. */
public class Janela extends JFrame {
    public Janela(Publicador publicador) {
        super("Faísca e as Engrenagens");
        add(new PainelJogo(publicador));
        pack();
        setResizable(false);
        setLocationRelativeTo(null);
        setDefaultCloseOperation(EXIT_ON_CLOSE);
    }
}
