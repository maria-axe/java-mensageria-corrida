package faisca.corrida;

/** Como um robô decide o que fazer: seguir a linha da pista na sua faixa. */
public final class Robo {
    private Robo() { }

    public static Comandos decidir(Foto carro, double velocidadeAlvo, double faixa) {
        double aqui = Pista.posicao(carro.x(), carro.y()).percurso();
        Pista.Ponto alvo = Pista.pontoEm(aqui + 90);
        Pista.Ponto adiante = Pista.pontoEm(aqui + 100);
        double rumo = Math.atan2(adiante.y() - alvo.y(), adiante.x() - alvo.x());
        // a faixa desloca o alvo para o lado da linha central
        double alvoX = alvo.x() - Math.sin(rumo) * faixa;
        double alvoY = alvo.y() + Math.cos(rumo) * faixa;

        double erro = Math.IEEEremainder(
                Math.atan2(alvoY - carro.y(), alvoX - carro.x()) - carro.angulo(), 2 * Math.PI);
        double desejada = Math.abs(erro) > 0.35 ? 3 : velocidadeAlvo; // alivia na curva
        return new Comandos(carro.velocidade() < desejada, carro.velocidade() > desejada + 0.5,
                erro < -0.03, erro > 0.03);
    }
}
