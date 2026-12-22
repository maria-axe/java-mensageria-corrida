package faisca.eventos;

/** Quem recebe os eventos. Devolve false se o evento se perdeu. */
public interface Publicador {
    boolean publicar(Evento evento);
}
