# Guia de estudo: Corrida Faísca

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

Cortar caminho pela grama não conta: o carro precisa voltar de onde saiu.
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
