# Corrida Faísca

Projeto em Java para estudar concorrência, RabbitMQ e Kafka com um jogo de corrida.
Desenvolvimento guiado por especificação: veja `specs/`.

## Como rodar

Precisa do Java 17 ou mais novo, do Maven e do Docker.

    cd backend
    mvn test                 # roda os testes
    mvn spring-boot:run      # sobe o servidor em http://localhost:8080

Na raiz do projeto, `docker compose up -d` sobe o Kafka e o RabbitMQ (usados nas
próximas etapas). Em outro terminal, o front (abra http://localhost:4200):

    cd frontend
    npm install              # só na primeira vez
    npm start

Para ver a classificação montada a partir do Kafka (em `backend/`):

    mvn -q compile exec:java -Dexec.mainClass=faisca.classificacao.Classificacao

O Fiscal aponta irregularidades, e o Trapaceiro envia eventos falsos para testá-lo:

    mvn -q compile exec:java -Dexec.mainClass=faisca.fiscal.Fiscal
    mvn -q exec:java -Dexec.mainClass=faisca.fiscal.Trapaceiro

Os mecânicos do box (sem eles, o carro espera 10 s e sai com o pneu velho).
Argumentos: quantidade e chance de falha em %:

    mvn -q compile exec:java -Dexec.mainClass=faisca.boxes.Mecanicos -Dexec.args="3 20"

O botão **Bastidores**, no jogo, mostra o caminho dos eventos. Para aparecerem as
leituras, deixe o Fiscal ou a Classificação rodando.

Tecla B chama o box. Painel das filas: http://localhost:15672 (guest / guest).

Setas ou WASD: acelerar, virar e frear (segurando o freio, o carro dá ré).

Para entender como tudo foi feito: `docs/guia-de-estudo.md`.
