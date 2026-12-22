# Requisitos: Blackout Run

Status: **rascunho, aguardando revisão**

## Objetivo
Uma corrida original, com back em Java (Spring Boot) e front em Angular, em que cada ferramenta resolve um problema que dá
para ver na tela. O foco é estudar concorrência, RabbitMQ e Kafka.

## Corrida
- **C1:** percurso original por ruas de cidade, desenhado em código, com retas
  longas e esquinas.
- **C6:** visual melhor para carros, pista e cenário.
- **C7:** cidade à noite inspirada no Rio de Janeiro, com minimapa e tela inicial.
- **C8:** escolher entre dez carros originais, inspirados em clássicos; a diferença é só visual.
- **C2:** você dirige um carro (acelerar, frear e virar).
- **C3:** vários carros robôs correm ao mesmo tempo, em quantidade ajustável.
- **C4:** voltas e classificação; quando o primeiro chega, a corrida para e mostra
  o pódio (1º, 2º e 3º).
- **C8 Batida:** os carros não se atravessam; quem bate atrás perde velocidade.
- **C9 Pausa:** a pausa congela todos os carros no servidor; dela dá para recomeçar ou
  voltar ao menu. Sair da janela também pausa.
- **C5 Box:** o pneu gasta, e o carro precisa parar para um pit stop.

## Front e back
- **W1:** a corrida aparece no navegador, em 3D (Three.js dentro do Angular), com
  a câmera atrás do seu carro.
- **W2:** as regras, os carros e as filas ficam no Java; o navegador só envia
  comandos e desenha o que recebe.
- **W3:** front e back conversam por WebSocket.

## Eventos e mensageria
- **R1 Telemetria:** cada carro publica posição, velocidade, volta e desgaste.
- **R2 Classificação (Kafka):** um programa lê a telemetria e monta a classificação.
- **R3 Fiscal (Kafka):** outro leitor aponta atalhos e velocidades impossíveis.
- **R4 Boxes (RabbitMQ):** cada pit stop é um pedido atendido por um mecânico, que
  responde quando o carro está pronto.
- **R5:** Kafka e RabbitMQ sobem com um comando do Docker Compose.

## Simulador
- **S1:** publica a telemetria de milhares de carros, sem desenhá-los, para testar
  volume.
- **S2:** mede enviados, perdidos e tempo de espera.

## Aprender jogando
- **E1 Bastidores:** um painel mostra o caminho de um evento, da fila à resposta.
- **E2:** cada passo tem uma explicação em linguagem simples.
- **E3:** dá para pausar e ler com calma.

## Critérios de aceite
- **A1:** com os servidores desligados, dá para correr; o box libera o carro após
  um tempo limite.
- **A2:** publicar um evento nunca bloqueia a thread da tela.
- **A3:** ao reiniciar a Classificação, o resultado é reconstruído igual.
- **A4:** com 3 mecânicos, 3 carros são atendidos ao mesmo tempo.
- **A5:** um pit stop que falha é tentado mais uma vez; se falhar de novo, vai para
  a fila de mortas.
- **A6:** o Fiscal parado não atrasa a Classificação.

## Fora do escopo
Multiplayer pela rede, física em 3D, banco de dados, login e deploy.

## O que queremos estudar
| Assunto | Pergunta que o projeto responde | Onde aparece |
|---|---|---|
| Concorrência | Como vários carros andam ao mesmo tempo sem corromper dados? | C3, A2, A4 |
| Fila de tarefas | Como dividir trabalho sem perdê-lo quando algo falha? | R4, A5 |
| Fluxo de eventos | Como vários programas leem o mesmo histórico? | R2, R3, A3, A6 |

## Regra de clareza
Quem nunca usou as ferramentas deve entender o projeto pelo README e pela spec.
