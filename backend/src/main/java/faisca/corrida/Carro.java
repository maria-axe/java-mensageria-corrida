package faisca.corrida;

/**
 * Um carro em estilo arcade. A velocidade é um vetor separado da direção do carro:
 * o pneu puxa um para o outro, e quando ele solta (freio de mão) o carro derrapa.
 * As velocidades são por passo de 16 ms; vezes 30, é o número do painel.
 */
public class Carro {
    public static final double MAXIMA = 9;
    public static final double MAXIMA_COM_NITRO = 12;
    private static final double MAXIMA_GRAMA = 3.5;
    private static final double MAXIMA_RE = 2;
    private static final double MOTOR = 0.085, MOTOR_COM_NITRO = 0.16;
    private static final double FREIO = 0.2;
    private static final double ATRITO = 0.02;
    private static final double ADERENCIA = 0.3;      // quanto do deslize o pneu tira por passo
    private static final double ADERENCIA_SOLTA = 0.07;
    private static final double DESLIZE_MAXIMO = 0.75; // passou disso, o carro para de girar
    private static final double GASTO_DE_NITRO = 0.0055; // tanque cheio dura uns 3 s
    private static final double RAIO = 9;             // o carro vira dois círculos na batida

    private double x, y, angulo;
    private double vx, vy;     // para onde o carro está indo de fato
    private double giro;       // quanto o carro vira por passo
    private boolean derrapando, nitroLigado;
    private double nitro = 0.5;
    private double impacto;    // força da última batida, sumindo aos poucos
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
    /** Negativa quando anda de ré. */
    public double velocidade() { return Math.hypot(vx, vy) * (frente() < 0 ? -1 : 1); }
    public boolean derrapando() { return derrapando; }
    public double nitro() { return nitro; }
    public boolean nitroLigado() { return nitroLigado; }
    public double impacto() { return impacto; }

    /** Ângulo entre para onde o carro aponta e para onde ele vai. */
    public double deslize() {
        return Math.hypot(vx, vy) < 1 || frente() < 0 ? 0 : Math.atan2(lado(), frente());
    }

    private double frente() { return vx * Math.cos(angulo) + vy * Math.sin(angulo); }
    private double lado() { return vy * Math.cos(angulo) - vx * Math.sin(angulo); }

    private void mover(double frente, double lado) {
        vx = frente * Math.cos(angulo) - lado * Math.sin(angulo);
        vy = frente * Math.sin(angulo) + lado * Math.cos(angulo);
    }
    public int voltas() { return voltas; }
    public double percorrido() { return percorrido; }
    public double desgaste() { return desgaste; }

    void parar() {
        vx = vy = giro = 0;
        derrapando = nitroLigado = false;
    }
    void trocarPneus() { desgaste = 0; }

    /** Quanto o carro consegue virar por passo: quanto mais rápido, mais aberto. */
    static double giroPossivel(double velocidade) {
        double rapidez = Math.abs(velocidade);
        return 0.045 * Math.min(1, rapidez / 2) / (1 + 0.5 * Math.pow(rapidez / MAXIMA, 2));
    }

    /**
     * Reage a um carro encostado neste. Cada um tem um círculo na frente e outro
     * atrás. Este carro resolve a sua metade da batida; o outro resolve a dele.
     */
    public void colidir(double outroX, double outroY, double outroAngulo, double outraVelocidade) {
        if (Math.hypot(x - outroX, y - outroY) > 4 * RAIO) return;
        double menor = 2 * RAIO, nx = 0, ny = 0;
        for (int meu = -1; meu <= 1; meu += 2) {
            for (int dele = -1; dele <= 1; dele += 2) {
                double dx = x + meu * RAIO * Math.cos(angulo) - outroX - dele * RAIO * Math.cos(outroAngulo);
                double dy = y + meu * RAIO * Math.sin(angulo) - outroY - dele * RAIO * Math.sin(outroAngulo);
                double distancia = Math.hypot(dx, dy);
                if (distancia > 0 && distancia < menor) {
                    menor = distancia;
                    nx = dx / distancia;
                    ny = dy / distancia;
                }
            }
        }
        if (menor == 2 * RAIO) return;

        x += nx * (2 * RAIO - menor) / 2;
        y += ny * (2 * RAIO - menor) / 2;
        // só a parte da velocidade em que um vai contra o outro muda
        double contra = (vx - outraVelocidade * Math.cos(outroAngulo)) * nx
                + (vy - outraVelocidade * Math.sin(outroAngulo)) * ny;
        if (contra < 0) {
            vx -= nx * contra * 0.6;
            vy -= ny * contra * 0.6;
            impacto = Math.max(impacto, Math.min(1, -contra / 5));
        }
    }

    public void atualizar(Comandos c) {
        boolean asfalto = Pista.noAsfalto(x, y);
        int volante = (c.direita() ? 1 : 0) - (c.esquerda() ? 1 : 0);
        double frente = acelerar(c, asfalto, frente());
        double lado = lado();

        if (c.freioDeMao() && volante != 0 && frente > 3) derrapando = true;
        else if (derrapando && !c.freioDeMao() && (Math.abs(lado) < 0.5 || frente < 2)) derrapando = false;

        // o volante não responde de uma vez; de ré ele age ao contrário
        double desejado = volante * giroPossivel(frente) * Math.signum(frente) * (derrapando ? 1.55 : 1);
        boolean jaDeLado = Math.abs(Math.atan2(lado, Math.abs(frente))) > DESLIZE_MAXIMO;
        if (jaDeLado && desejado * lado < 0) desejado = 0;
        giro += (desejado - giro) * 0.2;

        // o carro gira, mas continua indo para onde ia...
        mover(frente, lado);
        angulo += giro;
        frente = frente();
        lado = lado();
        // ...até o pneu transformar o deslize em movimento para a frente
        double antes = Math.hypot(frente, lado);
        lado *= 1 - aderencia(asfalto, volante != 0 || c.freioDeMao());
        if (frente > 0) frente += (antes - Math.hypot(frente, lado)) * 0.7;
        double excesso = Math.max(1, Math.hypot(frente, lado) / MAXIMA_COM_NITRO);
        mover(frente / excesso, lado / excesso);

        x += vx;
        y += vy;
        impacto *= 0.9;
        desgaste = Math.min(1, desgaste + Math.hypot(vx, vy) / (Pista.comprimento() * 2.6)); // acaba em 2,6 voltas
        segurarNaBarreira();
        contarVolta();
    }

    /** Motor, nitro, freios e atrito. Devolve a nova velocidade para a frente. */
    private double acelerar(Comandos c, boolean asfalto, double v) {
        // para ligar é preciso um mínimo no tanque; derrapar enche mais rápido
        nitroLigado = c.nitro() && c.acelerar() && v > 1 && nitro > (nitroLigado ? 0 : 0.1);
        if (nitroLigado) nitro = Math.max(0, nitro - GASTO_DE_NITRO);
        else if (v > 1) nitro = Math.min(1, nitro + (derrapando ? 0.005 : 0.0008));

        // pneu gasto perde velocidade: até metade de gasto não se sente
        double maxima = (nitroLigado ? MAXIMA_COM_NITRO : MAXIMA) - 4 * Math.max(0, desgaste - 0.5);
        if (c.acelerar()) { // a força cai perto da máxima, como em um motor de verdade
            double folga = v < 0 ? 1 : Math.max(0, 1 - Math.pow(v / maxima, 2));
            v += (nitroLigado ? MOTOR_COM_NITRO : MOTOR) * folga;
        } else {
            v -= Math.signum(v) * Math.min(ATRITO, Math.abs(v));
        }
        if (v > maxima) v -= (v - maxima) * 0.02; // acabou o nitro: volta aos poucos
        if (c.freioDeMao()) v -= Math.signum(v) * Math.min(0.03, Math.abs(v));
        if (c.frear()) v -= FREIO;
        if (!asfalto && v > MAXIMA_GRAMA) v -= (v - MAXIMA_GRAMA) * 0.05;
        return Math.max(-MAXIMA_RE, v);
    }

    private double aderencia(boolean asfalto, boolean segurandoADerrapagem) {
        if (derrapando) return segurandoADerrapagem ? ADERENCIA_SOLTA : 2 * ADERENCIA_SOLTA;
        return asfalto ? ADERENCIA - 0.12 * desgaste : 0.12;
    }

    // Há uma barreira nas duas margens. Bater de raspão tira pouco; de frente, muito.
    private void segurarNaBarreira() {
        Pista.Posicao posicao = Pista.posicao(x, y);
        double limite = Pista.LARGURA_ASFALTO / 2 + Pista.ESCAPE;
        if (posicao.distanciaDaLinha() <= limite) return;
        Pista.Ponto centro = Pista.pontoEm(posicao.percurso());
        double nx = (x - centro.x()) / posicao.distanciaDaLinha();
        double ny = (y - centro.y()) / posicao.distanciaDaLinha();
        x = centro.x() + nx * limite;
        y = centro.y() + ny * limite;

        double contra = vx * nx + vy * ny;
        if (contra <= 0) return;
        vx -= nx * contra * 1.3; // tira o que ia contra a barreira e quica um pouco
        vy -= ny * contra * 1.3;
        vx *= 0.985;             // raspar também freia
        vy *= 0.985;
        impacto = Math.max(impacto, Math.min(1, contra / 4));
        // o bico escorrega para o lado da pista, para o carro não ficar preso
        double paraFora = Math.cos(angulo) * nx + Math.sin(angulo) * ny;
        double lateral = Math.cos(angulo) * ny - Math.sin(angulo) * nx;
        if (paraFora > 0) angulo -= Math.signum(lateral) * 0.06 * paraFora;
    }

    // Um salto grande é atalho pela calçada: não conta, e o carro precisa voltar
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
