# Requisitos

Status: **rascunho, aguardando revisão**

## Objetivo
Criar do zero, em Java, um jogo de plataforma original e usá-lo para aprender
concorrência, RabbitMQ e Kafka.

## Jogo
- **J1:** a Faísca, um robozinho, anda e pula, com gravidade e colisão.
- **J2:** obstáculos: buracos, espinhos, plataformas móveis e inimigos.
- **J3:** engrenagens para coletar, 3 vidas, pontuação e portal de saída.
- **J4:** pelo menos 2 fases, descritas em arquivos de texto.

## Cenário: Campeonato Faísca
Muitos jogadores ao mesmo tempo enviam eventos para um mesmo sistema. O jogo é um
jogador de verdade; um simulador cria os outros.

- **S1 Simulador:** publica eventos de milhares de jogadores, em ritmo ajustável.
- **S2 Antes das ferramentas:** uma versão simples, que processa tudo na hora, para
  medir onde ela falha.
- **S3 Antifraude:** um segundo leitor do Kafka aponta pontuações impossíveis.

## Mensageria
- **R1:** o jogo publica engrenagem coletada, inimigo derrotado, vida perdida,
  fase concluída e fim de jogo.
- **R2 Placar (Kafka):** ranking por jogador a partir dos eventos.
- **R3 Oficina (RabbitMQ):** cada fase concluída gera um pedido de medalha,
  processado por vários trabalhadores em paralelo.
- **R4:** RabbitMQ e Kafka sobem com um único comando do Docker Compose.

## Aprender jogando
- **E1 Bastidores:** um painel no jogo mostra cada evento percorrendo o caminho:
  fila na memória, envio, servidor e resposta do consumidor.
- **E2:** cada passo tem uma explicação curta, em linguagem simples.
- **E3:** dá para pausar o painel e ler com calma.

## Critérios de aceite
- **A1:** com os servidores desligados, o jogo continua jogável e sem travar.
- **A2:** publicar um evento nunca bloqueia a thread da tela.
- **A3:** ao reiniciar o Placar, o ranking é reconstruído com os mesmos valores.
- **A4:** com 3 trabalhadores, 3 pedidos são processados ao mesmo tempo.
- **A5:** um pedido que falha é tentado mais uma vez; se falhar de novo, vai para
  a fila de mortas.

## Fora do escopo
Multiplayer, banco de dados, interface web própria e deploy.

## O que queremos estudar
| Assunto | Pergunta que o projeto responde | Onde aparece |
|---|---|---|
| Concorrência | Como fazer duas coisas ao mesmo tempo sem travar nem corromper dados? | A1, A2, A4 |
| Fila de tarefas | Como dividir trabalho e não perdê-lo quando algo falha? | R3, A5 |
| Fluxo de eventos | Como guardar um histórico e relê-lo depois? | R2, A3 |

## Regra de clareza
Quem nunca usou as ferramentas deve entender o projeto pelo README e pela spec:
todo termo novo é explicado, e cada classe tem uma responsabilidade.
