package faisca.jogo;

import java.util.List;

/** O robozinho: andar, cair e pular. */
public class Faisca {
    public static final int LARGURA = 22;
    public static final int ALTURA = 30;
    private static final double VELOCIDADE = 4;
    private static final double GRAVIDADE = 0.55;
    private static final double FORCA_PULO = -11;
    private static final double QUEDA_MAXIMA = 12;

    private double x, y, velocidadeY;

    public Faisca(double x, double y) {
        this.x = x;
        this.y = y;
    }

    public double x() { return x; }
    public double y() { return y; }

    public double velocidadeY() { return velocidadeY; }

    public boolean noChao(Mapa mapa) {
        return mapa.colide(x, y + 1, LARGURA, ALTURA);
    }

    private Plataforma apoio(List<Plataforma> plataformas) {
        for (Plataforma p : plataformas) {
            if (Math.abs(y + ALTURA - p.y()) < 0.01 && p.alinhada(x, LARGURA)) return p;
        }
        return null;
    }

    boolean encosta(int outroX, int outroY, int largura, int altura) {
        return x < outroX + largura && x + LARGURA > outroX
                && y < outroY + altura && y + ALTURA > outroY;
    }

    /** Pulinho depois de pisar em um inimigo. */
    void quicar() {
        velocidadeY = FORCA_PULO * 0.7;
    }

    /** Um passo do jogo. */
    public void atualizar(Comandos comandos, Mapa mapa) {
        atualizar(comandos, mapa, List.of());
    }

    public void atualizar(Comandos comandos, Mapa mapa, List<Plataforma> plataformas) {
        Plataforma apoio = apoio(plataformas);
        if (comandos.pular() && (noChao(mapa) || apoio != null)) {
            velocidadeY = FORCA_PULO;
        }
        double dx = 0;
        if (apoio != null) mover(mapa, apoio.velocidade(), 0); // a plataforma carrega
        if (comandos.esquerda()) dx -= VELOCIDADE;
        if (comandos.direita()) dx += VELOCIDADE;
        mover(mapa, dx, 0);

        velocidadeY = Math.min(velocidadeY + GRAVIDADE, QUEDA_MAXIMA);
        double pesAntes = y + ALTURA;
        if (!mover(mapa, 0, velocidadeY)) {
            velocidadeY = 0; // bateu no chão ou no teto
        }
        for (Plataforma p : plataformas) {
            boolean cruzou = pesAntes <= p.y() + 0.01 && y + ALTURA >= p.y();
            if (velocidadeY >= 0 && cruzou && p.alinhada(x, LARGURA)) {
                y = p.y() - ALTURA;
                velocidadeY = 0;
            }
        }
    }

    // Anda no máximo 1 pixel por vez para não atravessar blocos.
    private boolean mover(Mapa mapa, double dx, double dy) {
        double resto = Math.abs(dx + dy);
        while (resto > 0) {
            double passo = Math.min(1, resto);
            double novoX = x + Math.signum(dx) * passo;
            double novoY = y + Math.signum(dy) * passo;
            if (mapa.colide(novoX, novoY, LARGURA, ALTURA)) return false;
            x = novoX;
            y = novoY;
            resto -= passo;
        }
        return true;
    }
}
