# Design

## A ideia em uma frase
Os carros **avisam** o que está acontecendo, e outros programas **reagem**.

## Front e back
```mermaid
flowchart LR
    A[Angular: Canvas e teclado] -->|comandos| S[Spring Boot]
    S -->|posição dos carros| A
```
O Java é o dono da corrida: calcula o movimento e envia o estado para o navegador
por WebSocket. Assim as regras existem em um lugar só.

O Canvas é desenhado fora da detecção de mudanças do Angular, para a animação não
fazer o framework revisar a tela inteira a cada quadro.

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
| `web` | WebSocket: recebe comandos e envia o estado | `corrida` |
| `eventos` | o que é um evento e a interface de publicação | nada |
| `mensageria` | fila em memória, Kafka e RabbitMQ | `eventos` |
| `classificacao`, `fiscal`, `boxes` | programas consumidores | `eventos` |
| `simulador` | carga sem tela | `eventos` |

O Fiscal também consulta a `Pista`, para saber onde é calçada.

## Decisões
| Decisão | Motivo | O que se aprende |
|---|---|---|
| Fila em memória limitada | a rede não trava a corrida | produtor e consumidor, contrapressão |
| Número do carro como chave no Kafka | os eventos de um carro ficam em ordem | partições |
| Classificação e Fiscal em grupos diferentes | os dois recebem tudo | grupos de consumidores |
| Confirmação manual e um pedido por vez | o pit stop só sai da fila depois de feito | ack e reentrega |
| Um canal RabbitMQ por thread | canais não devem ser divididos | segurança entre threads |

## Base técnica
| Parte | Ferramentas |
|---|---|
| `backend/` | Java 17 ou mais novo, Spring Boot, Maven, JUnit |
| `frontend/` | Angular 21, TypeScript, Three.js (3D em um Canvas) |
| servidores | Docker Compose |

## Glossário
- **WebSocket:** conexão que fica aberta para os dois lados enviarem mensagens.
- **Telemetria:** dados que o carro envia sem parar.
- **Thread:** uma linha de execução.
- **Ack:** a confirmação "terminei".
- **Partição:** uma divisão do histórico do Kafka.
- **Offset:** a posição de leitura no histórico.
- **Grupo de consumidores:** programas que dividem a leitura entre si.
- **Fila de mortas:** onde ficam os pedidos que falharam.

## Bastidores
Fiscal e Classificação avisam, no tópico `corrida.retornos`, que leram um evento
marcado. Os mecânicos avisam cada passo pela fila de respostas. O front consulta
`/api/bastidores`.
