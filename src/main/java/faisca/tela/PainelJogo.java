package faisca.tela;

import faisca.jogo.Comandos;
import faisca.eventos.Publicador;
import faisca.jogo.Besouro;
import faisca.jogo.Faisca;
import faisca.jogo.Fase;
import faisca.jogo.Item;
import faisca.jogo.Mapa;
import faisca.jogo.Partida;
import faisca.jogo.Plataforma;
import java.awt.Color;
import java.awt.Dimension;
import java.awt.Graphics;
import java.awt.event.KeyAdapter;
import java.awt.event.KeyEvent;
import javax.swing.JPanel;
import javax.swing.Timer;

/** Laço do jogo, teclado e desenho. As regras ficam no pacote jogo. */
public class PainelJogo extends JPanel {
    private static final int LARGURA_TELA = 800;

    private final Partida partida = new Partida(
            Fase.carregar("/fases/fase1.txt"),
            Fase.carregar("/fases/fase2.txt"));
    private boolean esquerda, direita, pular;

    public PainelJogo(Publicador publicador) {
        setPreferredSize(new Dimension(LARGURA_TELA, partida.mapa().linhas() * Mapa.BLOCO));
        setBackground(new Color(28, 20, 48));
        setFocusable(true);
        addKeyListener(new KeyAdapter() {
            @Override
            public void keyPressed(KeyEvent e) {
                tecla(e.getKeyCode(), true);
            }

            @Override
            public void keyReleased(KeyEvent e) {
                tecla(e.getKeyCode(), false);
            }
        });
        partida.aoPublicar("voce", publicador);
        new Timer(16, e -> { // o laço do jogo, na thread da tela
            partida.atualizar(new Comandos(esquerda, direita, pular));
            repaint();
        }).start();
    }

    private void tecla(int codigo, boolean apertada) {
        switch (codigo) {
            case KeyEvent.VK_LEFT, KeyEvent.VK_A -> esquerda = apertada;
            case KeyEvent.VK_RIGHT, KeyEvent.VK_D -> direita = apertada;
            case KeyEvent.VK_SPACE, KeyEvent.VK_UP, KeyEvent.VK_W -> pular = apertada;
            case KeyEvent.VK_ENTER -> {
                if (apertada && partida.estado() != Partida.Estado.JOGANDO) partida.recomecar();
            }
            default -> { }
        }
    }

    @Override
    protected void paintComponent(Graphics g) {
        super.paintComponent(g);
        Mapa mapa = partida.mapa(); // muda quando a fase muda
        Faisca faisca = partida.faisca();

        // a câmera segue a Faísca sem passar das bordas da fase
        int camera = (int) faisca.x() - LARGURA_TELA / 2;
        camera = Math.max(0, Math.min(camera, mapa.colunas() * Mapa.BLOCO - LARGURA_TELA));
        g.translate(-camera, 0);

        g.setColor(new Color(46, 112, 112));
        for (int linha = 0; linha < mapa.linhas(); linha++) {
            for (int coluna = 0; coluna < mapa.colunas(); coluna++) {
                if (mapa.solido(coluna, linha)) {
                    g.fillRoundRect(coluna * Mapa.BLOCO, linha * Mapa.BLOCO,
                            Mapa.BLOCO, Mapa.BLOCO, 8, 8);
                }
            }
        }
        g.setColor(new Color(220, 224, 232));
        for (int linha = 0; linha < mapa.linhas(); linha++) {
            for (int coluna = 0; coluna < mapa.colunas(); coluna++) {
                if (!mapa.espinho(coluna, linha)) continue;
                int base = (linha + 1) * Mapa.BLOCO;
                for (int i = 0; i < 2; i++) {
                    int esq = coluna * Mapa.BLOCO + i * 16;
                    g.fillPolygon(new int[] {esq, esq + 8, esq + 16},
                            new int[] {base, base - 16, base}, 3);
                }
            }
        }
        g.setColor(new Color(232, 160, 72));
        for (Plataforma p : partida.plataformas()) {
            g.fillRoundRect(p.x(), p.y(), Plataforma.LARGURA, 12, 12, 12);
        }
        g.setColor(new Color(214, 84, 70));
        for (Besouro b : partida.besouros()) {
            g.fillArc(b.x(), b.y(), Besouro.LARGURA, Besouro.ALTURA * 2, 0, 180);
        }
        g.setColor(new Color(250, 204, 70));
        for (Item e : partida.engrenagens()) {
            g.fillOval(e.x() + 8, e.y() + 8, 16, 16);
            g.drawOval(e.x() + 5, e.y() + 5, 22, 22);
        }
        Item portal = partida.portal();
        if (portal != null) {
            g.setColor(new Color(150, 110, 255));
            g.fillOval(portal.x(), portal.y() - Mapa.BLOCO, Mapa.BLOCO, Mapa.BLOCO * 2);
        }
        int x = (int) faisca.x(), y = (int) faisca.y();
        g.setColor(new Color(180, 190, 205));
        g.fillRoundRect(x, y + 5, Faisca.LARGURA, Faisca.ALTURA - 5, 10, 10);
        g.drawLine(x + 11, y, x + 11, y + 5);
        g.setColor(new Color(90, 230, 200));
        g.fillRect(x + 6, y + 11, 10, 5);

        g.translate(camera, 0); // o placar fica fixo na tela
        g.setColor(Color.WHITE);
        g.drawString("Fase " + partida.numeroFase() + "   Vidas " + partida.vidas()
                + "   Pontos " + partida.pontos(), 16, 24);
        if (partida.estado() != Partida.Estado.JOGANDO) {
            String fim = partida.estado() == Partida.Estado.VITORIA ? "Você venceu!" : "Fim de jogo";
            g.drawString(fim + "  ENTER para jogar de novo", 290, 200);
        }
    }
}
