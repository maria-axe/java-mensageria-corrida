# Corrida Faísca

Projeto em Java para estudar concorrência, RabbitMQ e Kafka com um jogo de corrida.
Desenvolvimento guiado por especificação: veja `specs/`.

**Estado:** a especificação da corrida aguarda revisão. O código neste momento ainda
é o do jogo de plataforma anterior, que será substituído.

## Como rodar

Precisa do Java 17 ou mais novo e do Maven.

    mvn compile exec:java    # compila e abre o jogo
    mvn test                 # roda os testes

Setas ou A/D andam; espaço, seta para cima ou W pulam.

## Como criar uma fase

As fases ficam em `src/main/resources/fases/`. Cada caractere é um bloco:
`#` é pedra, `^` é espinho, `B` é besouro, `M` é plataforma móvel, `*` é engrenagem, `S` é o portal de saída, `P` é onde a
Faísca começa e espaço é vazio.

## O que é o Maven

A ferramenta que monta o projeto: baixa as bibliotecas, compila, testa e roda.
A configuração fica no `pom.xml`, parecido com o `composer.json` do PHP.

## O que é o laço do jogo

Cerca de 60 vezes por segundo o jogo lê o teclado, atualiza as posições e
redesenha a tela.

Para entender como tudo foi feito: `docs/guia-de-estudo.md`.
