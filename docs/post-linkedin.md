# Rascunho de post

> Anexe um vídeo curto da corrida com o painel de bastidores aberto.

Para estudar mensageria e concorrência, transformei o assunto em um jogo de corrida. 🏁

Cada carro é uma fonte de eventos:
• cada robô pilota em sua própria thread (Java)
• a telemetria vai para o Kafka, onde dois leitores usam os mesmos dados de formas diferentes
• o pit stop é uma tarefa no RabbitMQ, com vários mecânicos, nova tentativa e fila de mortas
• um painel mostra o caminho de cada mensagem enquanto a corrida acontece

O que mais me marcou: colocar uma fila na frente de um sistema lento zerou a espera de
quem enviava, mas não aumentou a capacidade. Fila absorve pico, não excesso permanente.

Stack: Java, Spring Boot, Angular, Three.js, Kafka, RabbitMQ e Docker.
Desenvolvido por especificação, com apoio de IA.

Código: https://github.com/maria-axe/java-mensageria-corrida

#java #kafka #rabbitmq #angular #estudos
