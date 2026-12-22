package faisca.classificacao;

import static org.junit.jupiter.api.Assertions.assertEquals;

import faisca.eventos.Evento;
import java.util.List;
import org.junit.jupiter.api.Test;

class TabelaTest {
    private static Evento evento(int carro, double percorrido, long instante) {
        return new Evento(Evento.Tipo.TELEMETRIA, "p1", carro, 1.5, 2, 4, 0, percorrido, instante);
    }

    @Test
    void oEventoViraTextoEVoltaIgual() {
        Evento e = evento(3, 120.25, 99);
        assertEquals(e, Evento.deTexto(e.paraTexto()));
    }

    @Test
    void aOrdemDeChegadaEntreCarrosNaoMudaOResultado() {
        List<Evento> eventos = List.of(evento(1, 10, 1), evento(2, 30, 2), evento(1, 50, 3));
        Tabela direta = new Tabela(), invertida = new Tabela();
        eventos.forEach(direta::aplicar);
        for (int i = eventos.size() - 1; i >= 0; i--) invertida.aplicar(eventos.get(i));
        assertEquals(direta.colocacao("p1"), invertida.colocacao("p1"));
        assertEquals(1, direta.colocacao("p1").get(0).carro());
    }
}
