# Design

## A ideia em uma frase
Os carros **avisam** o que está acontecendo, e outros programas **reagem**.

## Visão geral
```mermaid
flowchart LR
    C[Carros] -->|telemetria| F1[fila na memória]
    C -->|pedido de pit stop| F2[fila na memória]
    F1 --> K[(Kafka: corrida.telemetria)]
    F2 --> R[(RabbitMQ: corrida.boxes)]
    K --> P[Classificação]
    K --> FI[Fiscal]
    R --> M[Mecânicos]
    M -->|carro pronto| RP[(corrida.boxes.prontos)]
    RP --> C
    M -->|falhou 2 vezes| D[(fila de mortas)]
```

## As peças
| Peça | Comparação |
|---|---|
| Carro | quem faz o pedido e conta o que está fazendo |
| Fila na memória | o rádio que guarda o recado até ser enviado |
| Kafka | o diário da prova: ler não apaga |
| RabbitMQ | a fila do box: atendido, sai |
| Fiscal | o juiz que revê o diário |

## Concorrência na corrida
Cada carro robô decide a direção em sua própria thread. A tela nunca lê um carro
pela metade: cada thread publica uma foto imutável do estado (`record` dentro de
um `AtomicReference`), e a tela só lê a foto.

## Camadas do código
| Pacote | Responsabilidade | Depende de |
|---|---|---|
| `corrida` | pista, carros e regras | `eventos` |
| `tela` | desenho e teclado | `corrida` |
| `eventos` | o que é um evento e a interface de publicação | nada |
| `mensageria` | fila em memória, Kafka e RabbitMQ | `eventos` |
| `classificacao`, `fiscal`, `boxes` | programas consumidores | `eventos` |
| `simulador` | carga sem tela | `eventos` |

## Decisões
| Decisão | Motivo | O que se aprende |
|---|---|---|
| Fila em memória limitada | a rede não trava a corrida | produtor e consumidor, contrapressão |
| Número do carro como chave no Kafka | os eventos de um carro ficam em ordem | partições |
| Classificação e Fiscal em grupos diferentes | os dois recebem tudo | grupos de consumidores |
| Confirmação manual e um pedido por vez | o pit stop só sai da fila depois de feito | ack e reentrega |
| Um canal RabbitMQ por thread | canais não devem ser divididos | segurança entre threads |

## Base técnica
Java 17 ou mais novo, Maven, JUnit, Swing e Docker Compose.

## Glossário
- **Telemetria:** dados que o carro envia sem parar.
- **Thread:** uma linha de execução.
- **Ack:** a confirmação "terminei".
- **Partição:** uma divisão do histórico do Kafka.
- **Offset:** a posição de leitura no histórico.
- **Grupo de consumidores:** programas que dividem a leitura entre si.
- **Fila de mortas:** onde ficam os pedidos que falharam.
