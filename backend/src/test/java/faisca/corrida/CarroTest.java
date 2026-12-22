package faisca.corrida;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.Test;

class CarroTest {
    private static final Comandos ACELERAR = new Comandos(true, false, false, false);
    private static final Comandos VIRAR = new Comandos(false, false, false, true);

    @Test
    void aceleraAteOLimiteDoAsfalto() {
        Carro carro = new Carro();
        for (int i = 0; i < 60; i++) carro.atualizar(ACELERAR);
        assertTrue(carro.velocidade() > 3 && carro.velocidade() <= 6);
    }

    @Test
    void gramaDeixaLento() {
        Carro carro = new Carro();
        for (int i = 0; i < 300; i++) carro.atualizar(ACELERAR); // segue reto e sai da pista
        assertEquals(2, carro.velocidade(), 0.01);
    }

    @Test
    void paradoNaoVira() {
        Carro carro = new Carro();
        carro.atualizar(VIRAR);
        assertEquals(0, carro.angulo());
    }

    @Test
    void freioSeguradoEngataARe() {
        Carro carro = new Carro();
        double inicio = carro.x();
        for (int i = 0; i < 60; i++) carro.atualizar(new Comandos(false, true, false, false));
        assertEquals(-2, carro.velocidade(), 0.01);
        assertTrue(carro.x() < inicio);
    }

    @Test
    void carrosEncostadosSeAfastamEODeTrasPerdeVelocidade() {
        Carro tras = new Carro();
        for (int i = 0; i < 60; i++) tras.atualizar(ACELERAR);
        double antes = tras.velocidade(), x = tras.x();

        tras.colidir(x + 10, tras.y(), 0); // alguém parado logo à frente

        assertTrue(tras.x() < x);
        assertTrue(tras.velocidade() < antes);
    }

    @Test
    void completaUmaVolta() {
        Carro carro = new Carro();
        for (int i = 0; i < 5000 && carro.voltas() == 0; i++) {
            // piloto simples: mira um ponto um pouco à frente na linha central
            double aqui = Pista.posicao(carro.x(), carro.y()).percurso();
            Pista.Ponto alvo = Pista.pontoEm(aqui + 90);
            double erro = Math.IEEEremainder(
                    Math.atan2(alvo.y() - carro.y(), alvo.x() - carro.x()) - carro.angulo(),
                    2 * Math.PI);
            carro.atualizar(new Comandos(carro.velocidade() < 4, false, erro < -0.03, erro > 0.03));
            assertTrue(Pista.noAsfalto(carro.x(), carro.y()));
        }
        assertEquals(1, carro.voltas());
    }
}
