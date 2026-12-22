# Corrida Faísca

Uma corrida 3D no navegador, feita para **estudar concorrência, Kafka e RabbitMQ**.
Você dirige contra 10 robôs, e o que acontece na pista vira mensagens que outros
programas leem e atendem.

![Escolha do carro](docs/img/inicio.png)
![Corrida à noite pelas ruas do Rio](docs/img/corrida.png)
![Derrapagem com freio de mão](docs/img/derrapagem.png)

## O que tem

| Parte | O que faz | Conceito |
|---|---|---|
| Corrida | ruas de uma cidade inspirada no Rio, 10 carros, 3 voltas, batidas, pódio | threads, estado imutável |
| Telemetria | cada carro avisa posição e velocidade | fila em memória, Kafka |
| Classificação | refaz o resultado lendo o histórico | replay |
| Fiscal | aponta atalhos e velocidades impossíveis | grupos e offsets |
| Box | pit stop atendido por mecânicos | RabbitMQ, ack, fila de mortas |
| Simulador | milhares de carros sem tela | carga e medição |
| Bastidores | painel com o caminho de cada evento | visualização |

```
Angular  <── WebSocket ──>  Spring Boot
                               │
              fila em memória ─┼──> Kafka ──> Classificação
                               │         └──> Fiscal
                               └──> RabbitMQ ──> Mecânicos ──> resposta
```

## O que instalar
- Java 17 ou mais novo e Maven
- Node 20.19+, 22.12+ ou 24+, com npm
- Docker com Docker Compose

## Como rodar

Use um terminal para cada passo, começando na pasta do projeto.

**1. Kafka e RabbitMQ**

    docker compose up -d --wait

**2. Back (porta 8080)**

    cd backend
    mvn spring-boot:run

**3. Front (porta 4200)**

    cd frontend
    npm install        # só na primeira vez
    npm start

**4. Mecânicos do box** (sem eles, o carro espera 10 s e sai com o pneu velho)

    cd backend
    mvn -q compile exec:java -Dexec.mainClass=faisca.boxes.Mecanicos

Abra **http://localhost:4200**.

| Tecla | Ação |
|---|---|
| ↑ ou W | acelerar |
| ↓ ou S | frear e dar ré |
| ← → ou A D | virar |
| Espaço + direção | freio de mão: derrapa e enche o nitro |
| Shift ou N | nitro (acelerando) |
| B | chamar o box (para ao completar a volta) |

## Programas opcionais

Todos rodam dentro de `backend/`, com `mvn -q compile exec:java -Dexec.mainClass=...`:

| Classe | Para quê |
|---|---|
| `faisca.classificacao.Classificacao` | classificação lida do Kafka |
| `faisca.fiscal.Fiscal` | juiz da prova |
| `faisca.fiscal.Trapaceiro` | envia eventos falsos para o Fiscal pegar |
| `faisca.simulador.Simulador` | medição de carga; `-Dexec.args=simples` ou `kafka` |

Painel do RabbitMQ: http://localhost:15672 (usuário e senha `guest`, só para uso local).

## Testes

    cd backend
    mvn test

## Missões de estudo

| Missão | Faça | Observe e responda |
|---|---|---|
| 1. Fila no box | rode os mecânicos com `-Dexec.args="1 0"` | Quantos pedidos esperam? Quantos carros desistem? Por quê? |
| 2. Fila de mortas | `-Dexec.args="3 100"` | Quantas tentativas cada pedido teve? |
| 3. Mecânico que some | feche os mecânicos durante uma troca e abra de novo | O que acontece com o pedido sem ack? |
| 4. Kafka fora | `docker compose stop kafka` durante a corrida | A corrida trava? Veja `/api/telemetria`. |
| 5. Fiscal atrasado | feche o Fiscal, corra, e abra | De onde ele continua? |
| 6. Replay | feche e abra a Classificação | Por que o resultado se repete? |
| 7. Carga | rode o Simulador sem argumento, com `simples` e com `kafka` | Onde cada versão falha? |

Depois da missão 4: `docker compose up -d --wait`.

## Para parar
Ctrl+C em cada terminal e `docker compose stop`.

## Créditos
Oito carros são desenhos próprios, feitos em código e inspirados no estilo de clássicos;
o projeto não tem ligação com nenhuma montadora. O Faísca GT e as rodas de todos vêm do
modelo "Car Concept" (Khronos Group e autores, CC BY 4.0), modificado. As texturas de chão vêm do Poly Haven (CC0). Detalhes em
[`frontend/public/CREDITOS.md`](frontend/public/CREDITOS.md).

## Mais informações
- [`docs/entrevista.md`](docs/entrevista.md): como explicar o projeto
- [`docs/guia-de-estudo.md`](docs/guia-de-estudo.md): o passo a passo, com medições
- [`specs/`](specs/): requisitos, design e tarefas
