package faisca.corrida;

import java.util.ArrayList;
import java.util.List;

/**
 * O percurso pelas ruas da cidade: uma linha central fechada. É rua tudo o que está a
 * até meia largura dessa linha. Retas ligam as esquinas, e cada esquina é arredondada.
 */
public final class Pista {
    public static final double LARGURA_ASFALTO = 160;
    /** Quanto de calçada há entre a rua e os prédios. */
    public static final double ESCAPE = 45;
    public static final int LARGURA = 4200, ALTURA = 2600;

    public record Ponto(double x, double y) { }

    /** Onde um lugar fica em relação à pista. */
    public record Posicao(double distanciaDaLinha, double percurso) { }

    private static final Ponto LARGADA = new Ponto(1300, 2200);
    // esquinas da cidade; a avenida de baixo acompanha a praia
    private static final double[][] CANTOS = {
        {3800, 2200}, {3800, 1250}, {3000, 1250}, {3000, 300}, {1700, 300}, {1700, 1250},
        {1000, 1250}, {1000, 300}, {300, 300}, {300, 2200}};

    private static final List<Ponto> LINHA = desenhar();
    private static final double[] ACUMULADO = new double[LINHA.size() + 1];
    static {
        for (int i = 0; i < LINHA.size(); i++) {
            Ponto a = LINHA.get(i), b = LINHA.get((i + 1) % LINHA.size());
            ACUMULADO[i + 1] = ACUMULADO[i] + Math.hypot(b.x() - a.x(), b.y() - a.y());
        }
    }

    private Pista() { }

    public static List<Ponto> linha() { return LINHA; }
    public static Ponto largada() { return LARGADA; }
    public static double comprimento() { return ACUMULADO[LINHA.size()]; }

    public static boolean noAsfalto(double x, double y) {
        return posicao(x, y).distanciaDaLinha() <= LARGURA_ASFALTO / 2;
    }

    /** Procura o trecho da linha central mais próximo. */
    public static Posicao posicao(double x, double y) {
        double menor = Double.MAX_VALUE, percurso = 0;
        for (int i = 0; i < LINHA.size(); i++) {
            Ponto a = LINHA.get(i), b = LINHA.get((i + 1) % LINHA.size());
            double dx = b.x() - a.x(), dy = b.y() - a.y();
            double tamanho = dx * dx + dy * dy;
            if (tamanho == 0) continue;
            double t = Math.max(0, Math.min(1, ((x - a.x()) * dx + (y - a.y()) * dy) / tamanho));
            double distancia = Math.hypot(x - a.x() - t * dx, y - a.y() - t * dy);
            if (distancia < menor) {
                menor = distancia;
                percurso = ACUMULADO[i] + t * Math.sqrt(tamanho);
            }
        }
        return new Posicao(menor, percurso);
    }

    /** O ponto da linha central depois de andar "percurso" desde a largada. */
    public static Ponto pontoEm(double percurso) {
        double resto = ((percurso % comprimento()) + comprimento()) % comprimento();
        int i = 0;
        while (ACUMULADO[i + 1] < resto) i++;
        Ponto a = LINHA.get(i), b = LINHA.get((i + 1) % LINHA.size());
        double t = (resto - ACUMULADO[i]) / (ACUMULADO[i + 1] - ACUMULADO[i]);
        return new Ponto(a.x() + (b.x() - a.x()) * t, a.y() + (b.y() - a.y()) * t);
    }

    private static List<Ponto> desenhar() {
        List<Ponto> pontos = new ArrayList<>();
        pontos.add(LARGADA);
        for (int i = 0; i < CANTOS.length; i++) {
            double[] antes = CANTOS[(i + CANTOS.length - 1) % CANTOS.length];
            double[] canto = CANTOS[i];
            double[] depois = CANTOS[(i + 1) % CANTOS.length];
            double raio = Math.min(220, 0.45 * Math.min(distancia(antes, canto), distancia(canto, depois)));
            Ponto entrada = rumo(canto, antes, raio), saida = rumo(canto, depois, raio);
            // curva de Bézier: sai da entrada, é puxada pelo canto e chega na saída
            for (int passo = 0; passo <= 16; passo++) {
                double t = passo / 16.0, u = 1 - t;
                pontos.add(new Ponto(
                        u * u * entrada.x() + 2 * u * t * canto[0] + t * t * saida.x(),
                        u * u * entrada.y() + 2 * u * t * canto[1] + t * t * saida.y()));
            }
        }
        return List.copyOf(pontos);
    }

    private static double distancia(double[] a, double[] b) {
        return Math.hypot(b[0] - a[0], b[1] - a[1]);
    }

    private static Ponto rumo(double[] de, double[] para, double quanto) {
        double f = quanto / distancia(de, para);
        return new Ponto(de[0] + (para[0] - de[0]) * f, de[1] + (para[1] - de[1]) * f);
    }
}
