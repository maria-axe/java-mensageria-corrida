package faisca.corrida;

/** Um carro: posição, direção, velocidade e voltas. */
public class Carro {
    private static final double ACELERACAO = 0.08;
    private static final double FREIO = 0.15;
    private static final double ATRITO = 0.02;
    private static final double MAXIMA_ASFALTO = 6;
    private static final double MAXIMA_GRAMA = 2;
    private static final double MAXIMA_RE = 2;
    private static final double GIRO = 0.045;
    private static final double DIAMETRO = 26; // o carro vira um círculo na batida

    private double x, y, angulo, velocidade;
    private double percurso;   // última posição válida na linha central
    private double percorrido; // quanto já avançou desde a largada
    private int voltas;
    private double desgaste;   // 0 = pneu novo, 1 = acabado

    /** Larga na linha de chegada, apontando para a direita. */
    public Carro() {
        this(0, 0);
    }

    /** Lugar no grid: quanto atrás da linha e quanto ao lado do meio da pista. */
    public Carro(double atraso, double lado) {
        x = Pista.largada().x() - atraso;
        y = Pista.largada().y() + lado;
        percurso = Pista.posicao(x, y).percurso();
        percorrido = -atraso;
    }

    public double x() { return x; }
    public double y() { return y; }
    public double angulo() { return angulo; }
    public double velocidade() { return velocidade; }
    public int voltas() { return voltas; }
    public double percorrido() { return percorrido; }
    public double desgaste() { return desgaste; }

    void parar() { velocidade = 0; }
    void trocarPneus() { desgaste = 0; }

    /**
     * Reage a um carro encostado neste: afasta metade do que se sobrepôs (o outro
     * afasta a outra metade) e, se bateu na traseira de alguém, perde velocidade.
     */
    public void colidir(double outroX, double outroY, double outraVelocidade) {
        double dx = x - outroX, dy = y - outroY;
        double distancia = Math.hypot(dx, dy);
        if (distancia >= DIAMETRO || distancia == 0) return;

        double empurrao = (DIAMETRO - distancia) / 2;
        x += dx / distancia * empurrao;
        y += dy / distancia * empurrao;

        boolean outroNaFrente = Math.cos(angulo) * -dx + Math.sin(angulo) * -dy > 0;
        if (outroNaFrente && velocidade > 0) {
            velocidade = Math.min(velocidade, Math.max(1, outraVelocidade * 0.9));
        }
    }

    public void atualizar(Comandos c) {
        if (c.acelerar()) velocidade += ACELERACAO;
        if (c.frear()) velocidade -= FREIO;
        // o atrito sempre puxa a velocidade para zero, andando para frente ou de ré
        velocidade -= Math.signum(velocidade) * Math.min(ATRITO, Math.abs(velocidade));
        // pneu gasto perde velocidade: até metade de gasto não se sente
        double asfalto = MAXIMA_ASFALTO - 5 * Math.max(0, desgaste - 0.5);
        double maxima = Pista.noAsfalto(x, y) ? asfalto : MAXIMA_GRAMA;
        velocidade = Math.max(-MAXIMA_RE, Math.min(velocidade, maxima));

        // parado não vira
        // de ré o volante age ao contrário, como em um carro de verdade
        double giro = GIRO * Math.max(-1, Math.min(1, velocidade / 2));
        if (c.esquerda()) angulo -= giro;
        if (c.direita()) angulo += giro;

        x += Math.cos(angulo) * velocidade;
        y += Math.sin(angulo) * velocidade;
        desgaste = Math.min(1, desgaste + Math.abs(velocidade) / 10_000);
        // muro em volta do mapa
        x = Math.max(-200, Math.min(x, Pista.LARGURA + 200));
        y = Math.max(-200, Math.min(y, Pista.ALTURA + 200));
        contarVolta();
    }

    // Um salto grande é atalho pela grama: não conta, e o carro precisa voltar
    // ao ponto de onde saiu. Andar de ré desconta.
    private void contarVolta() {
        double agora = Pista.posicao(x, y).percurso();
        double passo = Math.IEEEremainder(agora - percurso, Pista.comprimento());
        if (Math.abs(passo) > 100) return;
        percurso = agora;
        percorrido += passo;
        voltas = Math.max(voltas, (int) Math.floor(percorrido / Pista.comprimento()));
    }
}
