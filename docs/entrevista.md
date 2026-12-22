# Como explicar o projeto em uma entrevista

## Em um minuto
> Fiz um jogo de corrida para estudar mensageria e concorrência. O back é Java com
> Spring Boot, que controla a corrida e envia o estado por WebSocket para um front
> em Angular com Three.js. Cada carro robô roda em uma thread. A telemetria passa
> por uma fila em memória e vai para o Kafka, onde dois leitores a usam de formas
> diferentes. O pit stop é uma tarefa no RabbitMQ, atendida por vários
> consumidores, com reentrega e fila de mortas. Medi onde a versão sem fila falha
> antes de adicionar cada ferramenta.

## Arquitetura
```mermaid
flowchart LR
    A[Angular] <-->|WebSocket| S[Spring Boot]
    S --> F[fila em memória]
    F --> K[(Kafka)]
    K --> C[Classificação]
    K --> FI[Fiscal]
    S --> R[(RabbitMQ)]
    R --> M[Mecânicos]
    M --> R
    R --> S
```

## Decisões e motivos
| Decisão | Motivo | Custo |
|---|---|---|
| Servidor é dono da corrida | regra em um lugar só, o navegador não trapaceia posição | depende da conexão |
| Uma thread por robô | simples de entender | não escala para milhares |
| Foto imutável em `AtomicReference` | leitura sem cadeado e sem carro pela metade | um objeto novo a cada passo |
| Fila limitada antes do Kafka | a corrida não espera a rede | descarta quando enche |
| Chave = prova + carro | ordem por carro | sem ordem entre partições |
| Pit stop no RabbitMQ | cada tarefa vai para um consumidor, com ack | não guarda histórico |
| Tempo limite no box | o jogo não fica preso | pode liberar antes da resposta |

## Perguntas prováveis

**Qual a diferença entre Kafka e RabbitMQ?**
Kafka é um log: ler não apaga, cada grupo tem seu offset e dá para reler. RabbitMQ
é um intermediário de filas: entrega a tarefa a um consumidor e a remove após o ack.

**Precisava dos dois?**
Não para o tamanho deste projeto. Usei os dois para comparar. Em produção, cada
ferramenta a mais custa operação.

**E se o Kafka cair?**
A corrida continua. O envio acontece em outra thread; os eventos esperam na fila
limitada e o excedente se perde. Para telemetria, aceito essa perda.

**E se um mecânico cair no meio da troca?**
Não houve ack, então o RabbitMQ entrega o pedido a outro. A entrega é "pelo menos
uma vez": o pedido pode ser feito de novo, e a corrida ignora resposta que ninguém
espera.

**Como evitou condição de corrida?**
Cada carro tem um único dono. Os outros só leem fotos imutáveis. Para a ordem de
chegada uso `AtomicInteger`; para o fim da prova, `volatile`.

**A fila em memória melhorou o desempenho?**
Ela zerou a espera de quem envia, mas não aumentou a capacidade. Com o sistema
lento simulado e 500 carros, cerca de 9 mil eventos foram gravados em 10 s com ou
sem fila, e o excedente passou a ser descartado. Fila absorve pico, não excesso
permanente.

**O Kafka gravou 490 mil eventos em 10 s. O que isso mede?**
Só a confirmação de escrita, em uma máquina local com 20 núcleos, um broker e
lotes. Não mede o processamento dos leitores e não é comparável com o sistema lento
simulado, que dorme 1 ms por evento.

**Quantas instâncias de um consumidor adiantam no Kafka?**
Até o número de partições do grupo, aqui 3.

## Limitações que eu conheço
Falar delas mostra que você entende o projeto.

- **RabbitMQ sem publisher confirms:** um pedido ou resposta pode se perder sem que
  quem enviou saiba.
- **Um único back-end:** as respostas do box vão para uma fila só; com duas
  instâncias, uma poderia consumir a resposta da outra.
- **Estado em memória:** reiniciar o servidor perde a corrida.
- **Fiscal:** grava o offset, mas não o que sabia de cada carro, e ao reiniciar
  perde esse contexto.
- **Classificação:** relê o tópico inteiro a cada início, e não divide partições.
- **Retenção:** o Kafka apaga eventos antigos, então o replay não é para sempre.
- **Ambiente local:** um broker, sem réplica, sem autenticação e sem TLS.

## O que eu faria a seguir
1. Publisher confirms no RabbitMQ.
2. Uma fila de resposta por instância do back.
3. Testes de integração com Testcontainers.
4. Métricas de atraso dos consumidores (lag).
5. Um agendador para os robôs no lugar de uma thread por carro.

## Antes da entrevista
Faça as missões do README e abra estes arquivos até conseguir explicá-los:
`Corrida.java`, `FilaDeEnvio.java`, `PublicadorKafka.java`, `Fiscal.java`,
`BoxRabbit.java` e `Mecanicos.java`.
