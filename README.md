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

Setas ou WASD: acelerar, virar e frear (segurando o freio, o carro dá ré).

Para entender como tudo foi feito: `docs/guia-de-estudo.md`.
