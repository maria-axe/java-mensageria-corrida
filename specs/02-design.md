# Design

## A ideia em uma frase
O jogo **avisa** o que aconteceu, e outros programas **reagem** a esses avisos.

Pense em uma lanchonete: o atendente anota o pedido e já chama o próximo, sem
esperar o lanche ficar pronto. Aqui o jogo é o atendente.

## Visão geral
```mermaid
flowchart LR
    J[Jogo] -->|todos os eventos| F1[fila na memória]
    J -->|fase concluída| F2[fila na memória]
    F1 --> K[(Kafka)]
    F2 --> R[(RabbitMQ)]
    K --> P[Placar]
    R --> O[Oficina: vários ferreiros]
    O -->|falhou 2 vezes| M[(fila de mortas)]
```

## As peças
| Peça | O que faz | Comparação |
|---|---|---|
| Jogo | Roda a partida e gera eventos | o atendente |
| Fila na memória | Guarda o evento até ele ser enviado | o bloco de pedidos |
| Kafka | Guarda o histórico de tudo o que aconteceu | um diário: ler não apaga |
| RabbitMQ | Entrega cada tarefa a um trabalhador | uma pilha de pedidos: feito, sai |
| Placar | Lê o histórico e monta o ranking | o quadro de recordes |
| Oficina | Forja as medalhas | a cozinha |

## Por que Kafka **e** RabbitMQ
Para comparar. O Kafka serve para perguntar "o que aconteceu?", e vários
programas podem ler a mesma história. O RabbitMQ serve para dizer "faça isto", e
cada pedido é atendido por um só trabalhador. Este projeto pequeno não precisaria
dos dois: usamos ambos para estudar a diferença.

## Painel de bastidores
O jogo sabe quando um evento entrou na fila e quando foi enviado. Para saber o que
aconteceu depois, o Placar e a Oficina respondem em um tópico do Kafka,
`faisca.retornos`, que o jogo lê em outra thread. Com um servidor desligado, o
painel mostra onde o evento parou.

## Camadas do código
| Pacote | Responsabilidade | Depende de |
|---|---|---|
| `jogo` | regras: movimento, colisão, vidas, pontos | `eventos` |
| `tela` | desenho e teclado | `jogo` |
| `eventos` | o que é um evento e a interface para publicá-lo | nada |
| `mensageria` | fila na memória, Kafka e RabbitMQ | `eventos` |
| `placar`, `oficina` | os programas consumidores | `eventos` |

Uma classe `Main` monta as peças. Assim o jogo não sabe que Kafka existe: dá para
testá-lo com um publicador de mentira e trocar a ferramenta sem mexer nas regras.

## Decisões
| Decisão | Motivo | O que se aprende |
|---|---|---|
| Fila limitada e uma thread de envio por servidor | A rede não trava a tela, e um servidor fora não afeta o outro | produtor e consumidor, `BlockingQueue` |
| Fila cheia descarta o evento | O jogo vale mais que o evento | contrapressão |
| Jogador como chave no Kafka | Mantém a ordem dos eventos de cada um | partições e offsets |
| Confirmação manual, um pedido por vez no RabbitMQ | Pedido só sai da fila depois de pronto | ack e reentrega |
| Um canal RabbitMQ por consumidor | Canais não devem ser divididos entre threads | segurança entre threads |

## Base técnica
Java 17 ou mais novo, Maven, JUnit, Swing (desenho feito em código) e Docker Compose.

## Formato do evento
`tipo;jogador;fase;pontos;instante`

## Glossário
- **Thread:** uma linha de execução; o programa pode ter várias ao mesmo tempo.
- **Evento:** um aviso de que algo aconteceu.
- **Produtor e consumidor:** quem envia e quem recebe.
- **Ack:** a confirmação "terminei, pode apagar o pedido".
- **Partição:** uma divisão do histórico do Kafka, para ler em paralelo.
- **Offset:** a posição de leitura no histórico.
- **Fila de mortas:** onde ficam os pedidos que falharam, para análise.
- **Contrapressão:** o que fazer quando chega mais do que se consegue processar.
- **Docker Compose:** arquivo que sobe os servidores com um comando.

## Limitações conhecidas
Eventos ainda na memória se perdem ao fechar o jogo, e um envio que falha não é
repetido. Ficam como exercício.
