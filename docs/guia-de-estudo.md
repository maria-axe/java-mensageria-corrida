# Guia de estudo: Blackout Run

Tudo o que foi feito, com que ferramenta e por quê. Atualizado a cada tarefa.

## Como trabalhamos
**Desenvolvimento guiado por especificação:** primeiro escrevemos o que fazer
(`specs/`), depois o código, e cada tarefa tem uma verificação.

## Ferramentas
| Ferramenta | Para que serve aqui |
|---|---|
| Java e Spring Boot | regras, threads e servidor web |
| Angular e Three.js | tela em 3D no navegador |
| Maven e npm | dependências e build |
| JUnit | testes do Java |
| Docker Compose | Kafka e RabbitMQ |

## Antes da corrida: o que o jogo de plataforma ensinou
O primeiro protótipo (no histórico do Git) processava os eventos de duas formas.
Cada linha abaixo é uma medição com jogadores simulados, 20 núcleos, um evento por
segundo por jogador e 2% de tarefas lentas de 100 ms:

| Jogadores | Sem fila: perdidos | Sem fila: espera média | Com fila: perdidos | Com fila: espera média |
|---|---|---|---|---|
| 10 | 0 | 2 ms | 0 | 0 ms |
| 100 | 0 | 24 ms | 0 | 0 ms |
| 500 | 368 | 232 ms | 0 | 0 ms |
| 1000 | 2344 | 409 ms | 0 | 0 ms |

Com 5000 jogadores, a versão com fila terminou com 557 tarefas ainda pendentes: a
fila adia o trabalho, não aumenta a capacidade.

## Docker Compose
| Comando | O que faz |
|---|---|
| `docker compose up -d --wait` | sobe o Kafka e o RabbitMQ |
| `docker compose ps` | mostra o estado |
| `docker compose stop` | para, mantendo tudo |
| `docker compose down -v` | remove containers e dados |

Painel do RabbitMQ: http://localhost:15672 (guest / guest).

## Corrida

### T1: pista e carro
| Conceito | Para que serve |
|---|---|
| `Math.cos` e `Math.sin` | direção e velocidade viram movimento |
| equação da elipse | saber se o carro está no asfalto |
| `Math.atan2` | posição do carro em volta do centro, para contar voltas |
| `Graphics2D.rotate` | desenhar o carro virado |

As regras ficam em `corrida` e o desenho em `tela`, como antes.

### Nova T1: back em Spring Boot
O código Java fica em `backend/` e o front em `frontend/`.

| Conceito | Para que serve |
|---|---|
| Spring Boot | sobe um servidor web com pouca configuração |
| `@RestController` | classe que responde a pedidos do navegador |
| `@GetMapping("/api/pista")` | endereço que devolve as medidas da pista em JSON |

As regras (`corrida`) não sabem que existe Spring, e os testes rodam sem servidor.

### T2: front em Angular, 3D e WebSocket
| Conceito | Para que serve |
|---|---|
| Angular | organiza o front em componentes |
| `signal` | um valor que, ao mudar, atualiza só o texto que o usa |
| Three.js | desenha em 3D: cena, câmera, luz e objetos |
| WebSocket | conexão aberta: o navegador manda teclas, o Java manda posições |
| `proxy.conf.json` | faz o front (porta 4200) encontrar o back (porta 8080) |
| `ScheduledExecutorService` | relógio do Java que move os carros a cada 16 ms |
| `volatile` | garante que uma thread veja o comando escrito por outra |

O 3D é só visual: o Java calcula num plano, e o front coloca o plano no chão.

**Problemas encontrados:** o Angular 22 pede um Node mais novo, então usamos o 21.
O npm falhava com `edgesOut`, contornado com `legacy-peer-deps` no `.npmrc`.

### T2b: circuito
| Conceito | Para que serve |
|---|---|
| linha central fechada | define o traçado em um lugar só (`Pista.java`) |
| curva de Bézier | arredonda os cantos, deixando as retas retas |
| distância até um trecho | diz se o carro está no asfalto e quanto já avançou |
| `BufferGeometry` (Three.js) | monta o asfalto como uma fita de triângulos |

Cortar caminho por fora da rua não conta: o carro precisa voltar de onde saiu.
Para mudar o traçado, edite `CANTOS` e rode `mvn test`, que confere se os trechos
não se cruzam.

### T3: carros robôs em threads
| Conceito | Onde | Para que serve |
|---|---|---|
| uma `Thread` por robô | `Corrida` | cada carro decide e anda por conta própria |
| `record Foto` imutável | `Foto` | passar o estado entre threads sem risco |
| `AtomicReference` | `Competidor` | trocar a foto de uma vez, nunca pela metade |
| `AtomicInteger` | `Corrida` | ordem de chegada sem repetir lugar |
| `interrupt` | `Corrida.close` | encerrar as threads quando o navegador sai |

**Regra usada:** cada carro tem um único dono (uma thread que o altera); os outros
só leem a foto. A classificação copia as fotos antes de ordenar, porque os valores
continuam mudando.

**Problema encontrado:** o front desenhava a cada mensagem. Se o desenho atrasa,
as mensagens se acumulam. Agora ele guarda só a mais recente e desenha no ritmo do
navegador (`requestAnimationFrame`): o consumidor descarta o que já envelheceu.

Ainda não há colisão entre os carros.

### Ré, pódio e batidas
- **Fim da prova:** quem vence grava um `volatile boolean` e todas as threads param.
  A foto do vencedor é publicada **antes** do aviso, para o pódio nunca sair sem ele.
- **Batida:** cada thread lê as fotos dos outros e altera só o próprio carro. Sem
  cadeado, porque ninguém escreve no que é dos outros.

### T4: telemetria, simulador e versão simples
Cada carro envia posição, velocidade e volta cerca de 10 vezes por segundo. O
`SistemaSimples` atende um por vez e leva 1 ms em cada.

Rodar (depois de `mvn package`, dentro de `backend/`):
`java -cp target/classes faisca.simulador.Simulador`

Medição de 10 s por linha, 20 núcleos, 10 eventos/s por carro, desistência em 500 ms:

| Carros | Enviados | Perdidos | Espera média | Espera máxima |
|---|---|---|---|---|
| 10 | 987 | 0 | 1 ms | 2 ms |
| 50 | 4934 | 0 | 1 ms | 6 ms |
| 100 | 8536 | 0 | 16 ms | 21 ms |
| 500 | 8935 | 5 | 471 ms | 501 ms |
| 1000 | 17259 | 8324 | 492 ms | 567 ms |
| 5000 | 84916 | 75872 | 499 ms | 649 ms |

**Como ler:** o sistema atende perto de 900 eventos por segundo, não importa quantos
núcleos existam, porque o cadeado deixa um de cada vez. Com 500 carros quase nada
se perde, mas eles passam o tempo esperando e enviam só uma fração do que deveriam
(8935 em vez de cerca de 50.000). Perda zero não quer dizer sistema saudável.

### T5: fila em memória
Os carros entregam o evento à `FilaDeEnvio` (1000 lugares, uma thread consumidora)
e seguem sem esperar.

| Carros | Enviados | Perdidos | Gravados | Espera média | Evento mais atrasado |
|---|---|---|---|---|---|
| 10 | 997 | 0 | 997 | 0 ms | 4 ms |
| 50 | 4991 | 0 | 4991 | 0 ms | 5 ms |
| 100 | 9987 | 0 | 9225 | 0 ms | 863 ms |
| 500 | 49843 | 39636 | 9299 | 0 ms | 1103 ms |
| 1000 | 99647 | 89384 | 9356 | 0 ms | 1093 ms |
| 5000 | 486392 | 476057 | 9426 | 0 ms | 1104 ms |

(Em 100 carros, o que não foi gravado nem perdido ainda estava na fila.)

**Como ler, comparando com a T4:**
- a espera dos carros sumiu;
- a capacidade **não mudou**: cerca de 9 mil gravados em 10 s;
- as perdas cresceram, porque agora os carros enviam tudo o que deveriam;
- o que é gravado chega até 1 s atrasado, o tempo de atravessar a fila cheia.

Fila serve para absorver picos. Contra excesso permanente, só aumentando a
capacidade de consumo, por exemplo com vários consumidores em paralelo. É o que as
partições do Kafka permitem.

### T6: Classificação no Kafka
    carros -> fila em memória -> PublicadorKafka -> corrida.telemetria -> Classificacao

| Conceito | Neste projeto |
|---|---|
| tópico | `corrida.telemetria`, o histórico dos eventos |
| partição | 3; a chave é prova + carro, então cada carro fica em ordem |
| offset | posição de leitura; a Classificação não grava, e relê tudo |
| replay | fechar e abrir a Classificação reconstrói o mesmo resultado |

| Carros | Enviados | Perdidos | Gravados no Kafka |
|---|---|---|---|
| 10 | 997 | 0 | 997 |
| 100 | 9983 | 0 | 9983 |
| 500 | 49892 | 0 | 49892 |
| 1000 | 99665 | 0 | 99665 |
| 5000 | 490971 | 0 | 490971 |

**Cuidado ao comparar com a T5:** aqui "gravado" é o Kafka confirmando que guardou o
evento. O ganho vem de só acrescentar ao fim do log e de o produtor enviar em lotes.
Não mede quanto a Classificação demora para processar.

### T7: Fiscal, um segundo consumidor
| | Classificação | Fiscal |
|---|---|---|
| grupo | `classificacao` | `fiscal` |
| offset | não grava, relê tudo | grava, continua de onde parou |
| serve para | reconstruir o resultado | analisar cada evento uma vez |

Os dois leem o mesmo tópico sem se atrapalhar. O Fiscal faz o `commitSync` **depois**
de analisar: se cair no meio, relê o trecho em vez de pulá-lo.

**Kafka desligado:** a corrida seguiu normalmente. Os eventos esperaram na fila e
alguns se perderam.

### T8: box com RabbitMQ
    carro -> corrida.boxes -> mecânicos -> corrida.boxes.prontos -> carro
                                  └─ falhou 2 vezes -> corrida.boxes.mortas

| Conceito | No código |
|---|---|
| fila durável, mensagem persistente | `Filas`, `BoxRabbit` |
| `basicQos(1)` | cada mecânico pega um pedido por vez |
| ack depois de responder | se o mecânico cair no meio, outro recebe |
| nack com e sem reentrega | tentar de novo, ou mandar para as mortas |
| um canal por thread | envio, respostas e cada mecânico têm o seu |
| resposta ignorada se ninguém espera | mensagens podem chegar tarde ou repetidas |

**Experimentos:** rode 1 mecânico e veja a fila crescer no painel; rode com
`"3 100"` e veja as mortas; feche os mecânicos, corra, e depois abra para ver os
pedidos atrasados serem atendidos sem efeito.

### T9: painel de bastidores
| Parte | O que faz |
|---|---|
| `Bastidores` | guarda os últimos 200 passos; métodos `synchronized`, pois várias threads anotam |
| cabeçalho do Kafka | marca um aviso seu a cada 3 s, sem mudar o conteúdo |
| `corrida.retornos` | Fiscal e Classificação avisam que leram o aviso marcado |
| `EscutaRetornos` | uma thread só para esse consumidor (ele não é seguro entre threads) |
| avisos do mecânico | pegou, falhou, mortas e pronto, pela fila de respostas |
| front | pergunta a cada 500 ms o que há de novo; pausar só para de perguntar |

**Problema encontrado:** o `ng serve` ficou servindo uma versão antiga depois que
removemos pacotes com ele rodando. Reiniciar resolveu.

### Visual: ruas do Rio à noite
| Parte | O que faz |
|---|---|
| `Pista.CANTOS` | esquinas do percurso, seguindo as quadras da cidade |
| `Carro.segurarNaBarreira` | o servidor deixa subir na calçada, mas não passar dela |
| `ruas.ts` | ruas em quadriculado, faixas, semáforos, placas e cavaletes que fecham as transversais |
| `cidade.ts` | prédios com janelas acesas, lojas, letreiros e postes |
| `cenario.ts`, `cristo.ts` | calçada, praia, mar, morros e a estátua |
| `luzes.ts` | a luz dos postes é pintada em uma imagem do chão; só os postes próximos são luzes de verdade |
| `carroceria.ts` | constrói a lataria por cortes ao longo do carro, ligados por uma pele, e projeta nela faróis, vidros e vincos |
| `lembranca.ts` | guarda no navegador a foto do menu e dos carros, para o próximo F5 aparecer na hora |
| `vitrine.ts` | fotografa cada modelo 3D uma vez, para a lista de escolha |
| `painel.ts` | desenhos do conta-giros e do visor digital |
| `garagem.ts` | medidas, desenho e peças de cada um dos dez carros |

**Por que fica leve:** peças repetidas (janelas, postes, carros parados) são desenhadas
de uma vez só, e os robôs usam uma versão mais simples do modelo. Os dez carros dirigem
igual: a diferença é só visual.

**Problema encontrado:** o jogo esquentava o computador e engasgava. Medindo cada parte,
vimos 30 milhões de triângulos por quadro, quase todos de 335 carros estacionados.

| Mudança | Resultado |
|---|---|
| lataria com três níveis de detalhe; só os estacionados próximos são desenhados | de 30,6 para 2,6 milhões de triângulos |
| limite de quadros (telas de 165 Hz pediam 165 por segundo) | menos trabalho repetido |
| `Cena.aliviar` diminui a nitidez se o computador não acompanhar | ajuda máquinas mais fracas |

O tempo de cada quadro caiu de cerca de 35 para 4 ms, no mesmo computador.

Depois, uma segunda rodada levou de 2,2 para 1,1 milhão de triângulos:

| Mudança | Ideia |
|---|---|
| roda simples nos carros estacionados | detalhe só onde dá para ver |
| postes, árvores e pedras separados por bairro (`repetir`) | o que está fora da vista nem é enviado |
| nada é desenhado na pausa nem com o menu sem foco | o trabalho mais barato é o que não se faz |
| gráficos Bonito, Leve e Economia | a pessoa escolhe entre beleza e calor |

Na nossa placa, essa segunda rodada quase não mudou o tempo por quadro no modo Bonito (cerca de
2,6 ms): triângulo já não era o gargalo. O modo Leve baixou para 1,6 ms. Por isso é preciso
medir de novo depois de cada mudança.

### Pausa e threads

A pausa é um campo `volatile` em `Corrida`: a thread do WebSocket escreve e as threads dos
robôs leem a cada passo. Elas não são encerradas, só deixam de andar. O horário da largada é
empurrado pelo tempo parado, para a contagem não correr durante a pausa.

### Física em estilo arcade
| Parte | O que faz |
|---|---|
| `Carro` | separa para onde o carro aponta (`angulo`) de para onde ele vai (`vx`, `vy`) |
| aderência | a cada passo, o pneu tira parte do deslize; o freio de mão reduz essa força |
| nitro | tem tanque, passa da velocidade máxima e enche mais rápido derrapando |
| batida | só muda a parte da velocidade em que um carro vai contra o outro |
| `Robo` | calcula uma vez a velocidade segura de cada trecho, de trás para frente, para saber onde frear |
| `Corrida.elastico` | robôs atrás apertam e robôs longe à frente aliviam |
| `reproducao.ts` | desenha entre dois estados do servidor, para o movimento sair liso |

A física roda toda no servidor. O navegador só envia as teclas e desenha. O limite de
velocidade do Fiscal acompanha o do carro (`Carro.MAXIMA_COM_NITRO`).
