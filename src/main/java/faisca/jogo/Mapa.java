package faisca.jogo;

/** O cenário em blocos. O caractere '#' é um bloco sólido. */
public class Mapa {
    public static final int BLOCO = 32;

    private final String[] linhas;

    public Mapa(String... linhas) {
        this.linhas = linhas.clone();
    }

    public int linhas() {
        return linhas.length;
    }

    public int colunas() {
        int maior = 0;
        for (String linha : linhas) maior = Math.max(maior, linha.length());
        return maior;
    }

    /** As laterais do mapa contam como parede. */
    public boolean solido(int coluna, int linha) {
        if (coluna < 0 || coluna >= colunas()) return true;
        if (linha < 0 || linha >= linhas()) return false;
        return coluna < linhas[linha].length() && linhas[linha].charAt(coluna) == '#';
    }

    public char simbolo(int coluna, int linha) {
        boolean dentro = linha >= 0 && linha < linhas.length
                && coluna >= 0 && coluna < linhas[linha].length();
        return dentro ? linhas[linha].charAt(coluna) : ' ';
    }

    public boolean espinho(int coluna, int linha) {
        return simbolo(coluna, linha) == '^';
    }

    /** Só a metade de baixo do bloco de espinho machuca. */
    public boolean tocaEspinho(double x, double y, int largura, int altura) {
        for (int linha = bloco(y); linha <= bloco(y + altura - 0.001); linha++) {
            for (int coluna = bloco(x); coluna <= bloco(x + largura - 0.001); coluna++) {
                if (espinho(coluna, linha) && y + altura > linha * BLOCO + BLOCO / 2) return true;
            }
        }
        return false;
    }

    /** O retângulo informado invade algum bloco sólido? */
    public boolean colide(double x, double y, int largura, int altura) {
        int ultimaColuna = bloco(x + largura - 0.001);
        int ultimaLinha = bloco(y + altura - 0.001);
        for (int linha = bloco(y); linha <= ultimaLinha; linha++) {
            for (int coluna = bloco(x); coluna <= ultimaColuna; coluna++) {
                if (solido(coluna, linha)) return true;
            }
        }
        return false;
    }

    private static int bloco(double pixel) {
        return (int) Math.floor(pixel / BLOCO);
    }
}
