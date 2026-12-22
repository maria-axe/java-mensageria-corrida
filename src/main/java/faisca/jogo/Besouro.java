package faisca.jogo;

/** Besouro de lata: anda e dá meia-volta em parede, espinho ou beirada. */
public class Besouro {
    public static final int LARGURA = 28;
    public static final int ALTURA = 20;

    private int x;
    private final int y;
    private int velocidade = -1;

    public Besouro(int x, int y) {
        this.x = x;
        this.y = y;
    }

    public int x() { return x; }
    public int y() { return y; }

    public void atualizar(Mapa mapa) {
        int frente = velocidade > 0 ? x + LARGURA : x - 1;
        int coluna = Math.floorDiv(frente, Mapa.BLOCO);
        int linha = y / Mapa.BLOCO;
        boolean obstaculo = mapa.solido(coluna, linha) || mapa.espinho(coluna, linha);
        boolean beirada = !mapa.solido(coluna, linha + 1);
        if (obstaculo || beirada) velocidade = -velocidade;
        else x += velocidade;
    }
}
