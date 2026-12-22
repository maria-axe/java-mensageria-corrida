package faisca.corrida;

/** O box, visto pela corrida. Quem atende e como é problema de outra camada. */
public interface Box {
    /** Envia o pedido sem esperar. */
    void pedir(String pedido);

    /** O carro deste pedido já pode sair? */
    boolean pronto(String pedido);

    /** O carro cansou de esperar. */
    default void desistir(String pedido) { }
}
