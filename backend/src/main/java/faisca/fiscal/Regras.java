package faisca.fiscal;

import faisca.corrida.Pista;
import faisca.eventos.Evento;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/** As regras do Fiscal. Comparam cada evento com o anterior do mesmo carro. */
public class Regras {
    private static final double MAXIMA_POR_PASSO = faisca.corrida.Carro.MAXIMA_COM_NITRO + 0.01;
    private static final double MAXIMA_POR_SEGUNDO = 1400; // com nitro, o carro faz uns 750
    private static final double FOLGA_DE_ATALHO = 150;

    private static final class Carro {
        Evento anterior;
        boolean fora;
        double saiuEm, andadoFora;
    }

    private final Map<String, Carro> carros = new HashMap<>();

    /** Devolve as irregularidades que este evento revelou. */
    public List<String> analisar(Evento e) {
        List<String> faltas = new ArrayList<>();
        Carro c = carros.computeIfAbsent(e.prova() + "-" + e.carro(), k -> new Carro());
        String quem = "prova " + e.prova() + ", carro " + e.carro();

        if (Math.abs(e.velocidade()) > MAXIMA_POR_PASSO) {
            faltas.add(quem + ": velocidade impossível (" + Math.round(e.velocidade() * 30) + ")");
        }

        double andou = 0;
        if (c.anterior != null) {
            andou = Math.hypot(e.x() - c.anterior.x(), e.y() - c.anterior.y());
            // mínimo de 50 ms: eventos podem sair quase juntos
            double segundos = Math.max(50, e.instante() - c.anterior.instante()) / 1000.0;
            if (andou / segundos > MAXIMA_POR_SEGUNDO) {
                faltas.add(quem + ": saltou " + Math.round(andou) + " de uma vez");
            }
        }

        Pista.Posicao posicao = Pista.posicao(e.x(), e.y());
        boolean fora = posicao.distanciaDaLinha() > Pista.LARGURA_ASFALTO / 2;
        if (fora && !c.fora) {
            c.saiuEm = c.anterior == null ? posicao.percurso()
                    : Pista.posicao(c.anterior.x(), c.anterior.y()).percurso();
            c.andadoFora = 0;
        }
        if (fora || c.fora) c.andadoFora += andou;
        if (!fora && c.fora) {
            // distância pela pista entre a saída e a volta, sempre no sentido da prova
            double volta = Pista.comprimento();
            double ganho = ((posicao.percurso() - c.saiuEm) % volta + volta) % volta;
            // andar para trás também dá um "ganho" perto de uma volta: não é atalho
            double explicavel = c.andadoFora + FOLGA_DE_ATALHO;
            if (ganho > explicavel && ganho < volta - explicavel) {
                faltas.add(quem + ": atalho pela calçada");
            }
        }
        c.fora = fora;
        c.anterior = e;
        return faltas;
    }
}
