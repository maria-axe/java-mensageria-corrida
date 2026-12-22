package faisca.corrida;

/** Como um robô decide o que fazer: seguir a sua faixa e frear antes das curvas. */
public final class Robo {
    private static final int TRECHO = 20;
    private static final double[] SEGURA = calcularVelocidades();

    private Robo() { }

    /** A velocidade que cada robô busca nas retas: uns são mais rápidos que outros. */
    public static double ritmo(int numero) {
        return 8 + (numero % 5) * 0.25;
    }

    public static Comandos decidir(Foto carro, double velocidadeAlvo, double faixa) {
        double aqui = Pista.posicao(carro.x(), carro.y()).percurso();
        double olhar = 60 + Math.abs(carro.velocidade()) * 7; // mais rápido, olha mais longe
        Pista.Ponto alvo = Pista.pontoEm(aqui + olhar);
        double rumo = rumoEm(aqui + olhar);
        // a faixa desloca o alvo para o lado da linha central
        double alvoX = alvo.x() - Math.sin(rumo) * faixa;
        double alvoY = alvo.y() + Math.cos(rumo) * faixa;

        double erro = Math.IEEEremainder(
                Math.atan2(alvoY - carro.y(), alvoX - carro.x()) - carro.angulo(), 2 * Math.PI);
        double desejada = Math.min(velocidadeAlvo, SEGURA[(int) (aqui / TRECHO) % SEGURA.length]);
        if (Math.abs(erro) > 0.6) desejada = Math.min(desejada, 3); // bateu e ficou torto
        // quem precisa recuperar terreno usa o nitro nas retas
        boolean nitro = velocidadeAlvo > Carro.MAXIMA && desejada >= Carro.MAXIMA - 0.1;
        return new Comandos(nitro || carro.velocidade() < desejada,
                !nitro && carro.velocidade() > desejada + 0.3,
                erro < -0.03, erro > 0.03, false, nitro, false);
    }

    private static double rumoEm(double percurso) {
        Pista.Ponto a = Pista.pontoEm(percurso - 20), b = Pista.pontoEm(percurso + 20);
        return Math.atan2(b.y() - a.y(), b.x() - a.x());
    }

    /** Para cada trecho da pista, a maior velocidade com que dá para fazer o que vem à frente. */
    private static double[] calcularVelocidades() {
        double[] segura = new double[(int) (Pista.comprimento() / TRECHO) + 1];
        for (int i = 0; i < segura.length; i++) {
            double vira = Math.abs(Math.IEEEremainder(
                    rumoEm(i * TRECHO + 40) - rumoEm(i * TRECHO - 40), 2 * Math.PI)) / 80;
            double porDentro = vira / Math.max(0.3, 1 - vira * 40); // a faixa de dentro é mais fechada
            double v = Carro.MAXIMA;
            while (v > 2.5 && v * porDentro > Carro.giroPossivel(v) * 0.95) v -= 0.1;
            segura[i] = v;
        }
        // de trás para frente, duas vezes por ser um circuito: dá tempo de frear
        for (int i = segura.length * 2 - 1; i >= 0; i--) {
            double depois = segura[(i + 1) % segura.length];
            int aqui = i % segura.length;
            segura[aqui] = Math.min(segura[aqui], Math.sqrt(depois * depois + 2 * 0.16 * TRECHO));
        }
        return segura;
    }
}
