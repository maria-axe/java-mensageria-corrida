# Guia de estudo: Faísca e as Engrenagens

Tudo o que foi feito, com que ferramenta e por quê. Atualizado a cada tarefa.

## Como trabalhamos
**Desenvolvimento guiado por especificação:** primeiro escrevemos o que fazer
(`specs/`), depois o código, e cada tarefa tem uma verificação.

## Ferramentas
| Ferramenta | Para que serve aqui |
|---|---|
| Java | a linguagem do projeto |
| Swing (vem com o Java) | janela, teclado, desenho e relógio |
| Maven | baixar bibliotecas, compilar, testar e rodar (`pom.xml`) |
| JUnit | testes automáticos |
| Git | histórico do código |

Comandos: `mvn test` e `mvn compile exec:java`.

## O que foi feito, tarefa por tarefa

### T1: projeto e janela
`Main` abre a `Janela` (um `JFrame`) na **thread da tela**: o Swing exige que
tudo o que mexe na tela rode nela.

### T2: laço do jogo e movimento
Um `Timer` roda cerca de 60 vezes por segundo: lê comandos, atualiza posições e
redesenha. A gravidade soma 0,55 à velocidade a cada passo; pular é dar
velocidade para cima (negativa). A colisão pergunta ao `Mapa` se o novo lugar
invade um bloco, andando no máximo 1 pixel por vez para não atravessar paredes.

### T3: fases em texto
`Fase` lê o arquivo caractere por caractere. A câmera desloca o desenho para
seguir a Faísca.

| Símbolo | Significado |
|---|---|
| `#` | pedra |
| `^` | espinho |
| `B` | besouro |
| `M` | plataforma móvel |
| `*` | engrenagem |
| `S` | portal de saída |
| `P` | começo |

### T4: obstáculos e inimigos
Cada `Besouro` e `Plataforma` é um **objeto** com a própria posição. Ficam em uma
`List`. A `Partida` decide o que acontece nos encontros: cair sobre o besouro é
pisão, encostar de lado custa uma vida.

### T5: engrenagens, vidas, pontos e portal
- `record Item`: classe curta, só para guardar dados.
- `enum Estado`: opções fechadas (jogando, fim de jogo, vitória).
- `removeIf`: tira da lista as engrenagens que a Faísca tocou.
- Engrenagem vale 10, besouro 50. São 3 vidas e 2 fases.

## Ideia central da arquitetura
O pacote `jogo` tem só regras e não conhece a tela. O pacote `tela` desenha e lê o
teclado. Por isso os testes rodam sem abrir janela.

## Experimente
- `FORCA_PULO` e `GRAVIDADE` em `Faisca.java`
- acrescente `B` ou `*` em uma fase

### T6: eventos, simulador e a versão sem ferramentas
O jogo agora **avisa** o que acontece, pela interface `Publicador`. O
`SistemaSimples` faz tudo na hora, um pedido por vez, e quem enviou espera.

| Conceito | Onde | Para que serve |
|---|---|---|
| `Thread`, `start`, `join` | `Simulador` | um jogador por thread; esperar todos |
| `ReentrantLock` com tempo limite | `SistemaSimples` | um por vez, desistindo após 500 ms |
| `LongAdder`, `LongAccumulator` | `Simulador` | contar com segurança entre threads |

Rodar: `mvn compile exec:java -Dexec.mainClass=faisca.campeonato.Simulador`

**Medição** (20 núcleos; cada jogador envia 1 evento/s, 2% são medalhas de 100 ms,
10 s por linha):

| Jogadores | Enviados | Perdidos | Espera média | Espera máxima |
|---|---|---|---|---|
| 10 | 100 | 0 | 2 ms | 100 ms |
| 100 | 971 | 0 | 24 ms | 400 ms |
| 500 | 4069 | 368 | 232 ms | 575 ms |
| 1000 | 7114 | 2344 | 409 ms | 595 ms |

**Por que falha:** com 500 jogadores chegam cerca de 10 medalhas por segundo, e
cada uma ocupa o sistema por 100 ms. Ele não sobra para mais nada, mesmo com 20
núcleos, porque o cadeado só deixa um trabalhar.

**No jogo:** ao concluir uma fase, a tela congela por 2 segundos.

### T7: fila em memória e threads
`FilaDeEnvio` separa quem envia de quem processa (**produtor e consumidor**).

| Conceito | Para que serve |
|---|---|
| `ArrayBlockingQueue` | fila com limite; `offer` não espera, `take` espera |
| `ConcurrentHashMap` | ranking seguro entre threads |
| 4 threads de ferreiro | a medalha lenta não segura o resto |

**Medição** (mesmas condições da T6, medalha de 100 ms):

| Jogadores | Enviados | Perdidos | Espera média | Forjadas | Na fila ao final |
|---|---|---|---|---|---|
| 10 | 98 | 0 | 0 ms | 2 | 0 |
| 100 | 1000 | 0 | 0 ms | 25 | 0 |
| 500 | 4992 | 0 | 0 ms | 117 | 0 |
| 1000 | 9957 | 0 | 0 ms | 204 | 0 |
| 5000 | 49157 | 0 | 0 ms | 431 | 557 |

**O que a fila não resolve** (motivo para as próximas etapas):
- o que está na fila some se o programa fechar: **RabbitMQ** guarda em disco;
- só o próprio programa usa a fila: RabbitMQ permite ferreiros em outras máquinas;
- o ranking some ao fechar e ninguém mais lê os eventos: **Kafka** guarda o histórico.

### T8: ambiente com Docker Compose
O `docker-compose.yml` descreve o RabbitMQ e o Kafka.

| Termo | O que é |
|---|---|
| imagem | o "molde" do servidor, já instalado |
| container | a imagem rodando, isolada do seu sistema |
| porta | por onde os programas conversam com o container |
| volume | onde os dados ficam guardados quando o container é recriado |
| healthcheck | teste que diz se o servidor já está pronto |

| Comando | O que faz |
|---|---|
| `docker compose up -d --wait` | sobe e espera ficar pronto |
| `docker compose ps` | mostra o estado |
| `docker compose logs kafka` | mostra as mensagens do servidor |
| `docker compose stop` | para, mantendo tudo |
| `docker compose down` | remove os containers; os volumes ficam |
| `docker compose down -v` | remove também os dados |

Painel do RabbitMQ: http://localhost:15672 (guest / guest).

## A seguir
Mudança de tema: o jogo passa a ser uma **corrida**, em que os adversários aparecem
na tela e cada ferramenta tem um motivo visível. O que está acima registra o que
foi aprendido com o jogo de plataforma. Veja `specs/`.
