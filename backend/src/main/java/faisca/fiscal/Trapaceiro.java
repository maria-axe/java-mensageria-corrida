package faisca.fiscal;

import faisca.corrida.Pista;
import faisca.eventos.Evento;
import faisca.mensageria.PublicadorKafka;

/** Envia eventos falsos, para ver o Fiscal trabalhando. */
public class Trapaceiro {
    public static void main(String[] args) {
        String prova = "trapaca-" + System.currentTimeMillis() % 100000;
        long agora = System.currentTimeMillis();
        Pista.Ponto largada = Pista.largada();
        try (PublicadorKafka kafka = new PublicadorKafka()) {
            // carro 1: rápido demais
            kafka.publicar(new Evento(Evento.Tipo.TELEMETRIA, prova, 1, largada.x(), largada.y(),
                    20, 0, 0, agora));
            // carro 2: aparece muito adiante em um décimo de segundo
            kafka.publicar(new Evento(Evento.Tipo.TELEMETRIA, prova, 2, largada.x(), largada.y(),
                    4, 0, 0, agora));
            kafka.publicar(new Evento(Evento.Tipo.TELEMETRIA, prova, 2, largada.x() + 600,
                    largada.y(), 4, 0, 600, agora + 100));
        }
        System.out.println("Trapaças enviadas na prova " + prova);
    }
}
