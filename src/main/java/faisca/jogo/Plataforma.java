package faisca.jogo;

/** Plataforma que vai e volta na horizontal. Só segura quem vem de cima. */
public class Plataforma {
    public static final int LARGURA = 3 * Mapa.BLOCO;
    private static final int ALCANCE = 3 * Mapa.BLOCO;

    private final int origem, y;
    private int x;
    private int velocidade = 1;

    public Plataforma(int x, int y) {
        this.origem = x;
        this.x = x;
        this.y = y;
    }

    public int x() { return x; }
    public int y() { return y; }
    public int velocidade() { return velocidade; }

    public void atualizar() {
        x += velocidade;
        if (Math.abs(x - origem) >= ALCANCE) velocidade = -velocidade;
    }

    boolean alinhada(double esquerda, int largura) {
        return esquerda < x + LARGURA && esquerda + largura > x;
    }
}
