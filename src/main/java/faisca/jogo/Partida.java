package faisca.jogo;

import faisca.eventos.Evento;
import faisca.eventos.Publicador;
import java.util.ArrayList;
import java.util.List;

/** Uma partida em andamento: junta as fases, os personagens e as regras. */
public class Partida {
    public enum Estado { JOGANDO, FIM_DE_JOGO, VITORIA }

    private final List<Fase> fases;
    private Publicador publicador = evento -> true; // por padrão, ninguém ouve
    private String jogador = "jogador";
    private int numeroFase, vidas, pontos;
    private Estado estado;
    private Faisca faisca;
    private Item portal;
    private final List<Item> engrenagens = new ArrayList<>();
    private final List<Besouro> besouros = new ArrayList<>();
    private final List<Plataforma> plataformas = new ArrayList<>();

    public Partida(Fase... fases) {
        this.fases = List.of(fases);
        recomecar();
    }

    /** Liga a partida a quem vai receber os eventos. */
    public void aoPublicar(String jogador, Publicador publicador) {
        this.jogador = jogador;
        this.publicador = publicador;
    }

    private void avisar(Evento.Tipo tipo, int ganhos) {
        pontos += ganhos;
        publicador.publicar(new Evento(tipo, jogador, numeroFase(), ganhos,
                System.currentTimeMillis()));
    }

    public Mapa mapa() { return fases.get(numeroFase).mapa(); }
    public Faisca faisca() { return faisca; }
    public Item portal() { return portal; }
    public Estado estado() { return estado; }
    public int numeroFase() { return numeroFase + 1; }
    public int vidas() { return vidas; }
    public int pontos() { return pontos; }
    public List<Item> engrenagens() { return List.copyOf(engrenagens); }
    public List<Besouro> besouros() { return List.copyOf(besouros); }
    public List<Plataforma> plataformas() { return List.copyOf(plataformas); }

    /** Começa do zero: primeira fase, 3 vidas, sem pontos. */
    public void recomecar() {
        numeroFase = 0;
        vidas = 3;
        pontos = 0;
        estado = Estado.JOGANDO;
        carregarFase();
    }

    private void carregarFase() {
        engrenagens.clear();
        portal = null;
        paraCadaBloco((simbolo, x, y) -> {
            if (simbolo == '*') engrenagens.add(new Item(x, y));
            if (simbolo == 'S') portal = new Item(x, y);
        });
        renascer();
    }

    // Engrenagens já coletadas não voltam quando se perde uma vida.
    private void renascer() {
        Fase fase = fases.get(numeroFase);
        faisca = new Faisca(fase.inicioX(), fase.inicioY());
        besouros.clear();
        plataformas.clear();
        paraCadaBloco((simbolo, x, y) -> {
            if (simbolo == 'B') besouros.add(new Besouro(x, y + Mapa.BLOCO - Besouro.ALTURA));
            if (simbolo == 'M') plataformas.add(new Plataforma(x, y));
        });
    }

    private interface Visitante {
        void visitar(char simbolo, int x, int y);
    }

    private void paraCadaBloco(Visitante visitante) {
        for (int linha = 0; linha < mapa().linhas(); linha++) {
            for (int coluna = 0; coluna < mapa().colunas(); coluna++) {
                visitante.visitar(mapa().simbolo(coluna, linha),
                        coluna * Mapa.BLOCO, linha * Mapa.BLOCO);
            }
        }
    }

    public void atualizar(Comandos comandos) {
        if (estado != Estado.JOGANDO) return;

        plataformas.forEach(Plataforma::atualizar);
        besouros.forEach(b -> b.atualizar(mapa()));
        faisca.atualizar(comandos, mapa(), plataformas);
        coletar();

        for (Besouro b : besouros) {
            if (!faisca.encosta(b.x(), b.y(), Besouro.LARGURA, Besouro.ALTURA)) continue;
            boolean pisao = faisca.velocidadeY() > 0 && faisca.y() + Faisca.ALTURA - b.y() <= 14;
            if (pisao) {
                besouros.remove(b);
                faisca.quicar();
                avisar(Evento.Tipo.BESOURO, 50);
            } else {
                perderVida();
            }
            return; // a lista mudou: não dá para continuar o laço
        }

        boolean caiu = faisca.y() > mapa().linhas() * Mapa.BLOCO;
        if (caiu || mapa().tocaEspinho(faisca.x(), faisca.y(), Faisca.LARGURA, Faisca.ALTURA)) {
            perderVida();
        } else if (portal != null
                && faisca.encosta(portal.x(), portal.y() - Mapa.BLOCO, Mapa.BLOCO, Mapa.BLOCO * 2)) {
            avancar();
        }
    }

    private void coletar() {
        int antes = engrenagens.size();
        engrenagens.removeIf(e -> faisca.encosta(e.x() + 6, e.y() + 6, 20, 20));
        for (int i = engrenagens.size(); i < antes; i++) {
            avisar(Evento.Tipo.ENGRENAGEM, 10);
        }
    }

    private void perderVida() {
        vidas--;
        avisar(Evento.Tipo.VIDA_PERDIDA, 0);
        if (vidas == 0) {
            estado = Estado.FIM_DE_JOGO;
            avisar(Evento.Tipo.FIM_DE_JOGO, 0);
        } else {
            renascer();
        }
    }

    private void avancar() {
        avisar(Evento.Tipo.FASE_CONCLUIDA, 0);
        if (numeroFase == fases.size() - 1) {
            estado = Estado.VITORIA;
        } else {
            numeroFase++;
            carregarFase();
        }
    }
}
